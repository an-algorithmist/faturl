# FatURL — API & Database Design (Step 2 — Revised)

> Revised after design reviews (Steps 3, 4 & 4-final). Incorporates Snowflake ID
> generation, link bin with grace-period deletion, decoupled click_count ownership,
> password UX fix, max_clicks mutation guard, and all critical/high-priority fixes.
> Step 4 additions: unified `link.lifecycle` Kafka topic, async `purge_queue`,
> `link_click_totals` pre-aggregation, `FOR UPDATE SKIP LOCKED` concurrency,
> outbox retry cap, query performance guardrails, and defense-in-depth hardening.
> Step 4-final: PATCH dedup conflict guard, connection pool sizing, rate limit flow,
> DLQ/retry policy, and accepted edge case documentation.
>
> Only Core-priority features are designed. Future/Nice-to-have features are excluded.

---

## Table of Contents

1. [redirect-service (Go)](#1-redirect-service-go)
2. [link-service (Java / Spring Boot)](#2-link-service-java--spring-boot)
3. [analytics-service (Java / Spring Boot)](#3-analytics-service-java--spring-boot)
4. [Event Contracts (Kafka Topics)](#4-event-contracts-kafka-topics)
5. [Inter-Service Communication](#5-inter-service-communication)
6. [API Gateway Routing & Policies](#6-api-gateway-routing--policies)
7. [Infrastructure Recommendation](#7-infrastructure-recommendation)
8. [Design Review Verification](#8-design-review-verification)

---

## 1. redirect-service (Go)

### API Protocol Decision

| Property | Value |
|---|---|
| **Protocol** | REST (HTTP) + Kafka producer (async) |
| **Reason** | The redirect path is a simple `GET /:code → 302` — REST is the natural fit. Kafka producer for async click event emission. |
| **Core features served** | R1 (Resolve & Redirect), R2 (Enforce Expiration), R3 (Enforce Password Gate), R4 (Link Preview), R5 (Fire Click Event), R6 (Cache Warming on Miss) |

### API Contract

---

#### `GET /{code}`

| Property | Value |
|---|---|
| **Maps to Core feature** | R1, R2, R3, R5, R6 |
| **Description** | Resolve a short code to the original long URL. Cache-first via Redis with singleflight DB fallback. Enforce constraints (active, expired, password gate). For password-protected links, issue a 302 redirect to the SPA's unlock page. For all other valid links, issue 302 to the destination and asynchronously fire a click event. |
| **Auth** | None (public) |
| **Rate limited** | Yes — per-IP at the API gateway (100 req/s) |
| **Idempotent** | Yes |

**Request:**
```
GET /aB3xYz9k HTTP/1.1
Host: faturl.local
```

**Response — Success (non-password-protected):**
```
HTTP/1.1 302 Found
Location: https://example.com/very/long/path
Cache-Control: no-store
X-Request-Id: <correlation-id>
```

**Response — Password-protected link:**
```
HTTP/1.1 302 Found
Location: /app/unlock/aB3xYz9k
Cache-Control: no-store
```
The gateway routes `/app/*` to the frontend SPA. The SPA renders a password form
at the client-side route `/app/unlock/:code` and calls `POST /unlock/{code}` to verify.

**Response — Link disabled, soft-deleted, or not found:**
```json
// HTTP 404 Not Found
{
  "error": "not_found",
  "message": "This short link does not exist or has been disabled."
}
```

**Response — Link expired (by date or click count):**
```json
// HTTP 410 Gone
{
  "error": "expired",
  "message": "This short link has expired."
}
```

**Status codes:**

| Code | Meaning |
|---|---|
| 302 | Redirect to long URL (or to SPA unlock page if password-protected) |
| 404 | Code not found, link disabled, or soft-deleted |
| 410 | Link expired (by date or max clicks exceeded) |
| 429 | Rate limited |

**Internal flow:**
```
1. Redis HGETALL link:{code}
   ├─ HIT  → parse link data
   └─ MISS → singleflight: PostgreSQL SELECT ... WHERE code = ? AND deleted_at IS NULL
             ├─ FOUND → write-back to Redis (HSET link:{code} ... EX 14400) [R6]
             └─ NOT FOUND → 404
             (singleflight collapses concurrent DB fetches for the same code
              into a single query — prevents cache stampede)
2. Check is_active = false → 404
3. Check expires_at < now() → 410
4. Check password_hash != null → 302 Location: /app/unlock/{code}  (no click counted)
5. Redis INCR clicks:{code}
   └─ If max_clicks set AND new count > max_clicks → 410
6. HTTP 302 Location: long_url
7. Async (non-blocking): produce link.clicked event to Kafka
   └─ On Kafka failure: push to bounded in-memory ring buffer (5-min capacity).
      Background goroutine drains buffer to Kafka on recovery.
      On buffer overflow: drop oldest, increment lost_clicks Prometheus counter.
```

---

#### `GET /preview/{code}`

| Property | Value |
|---|---|
| **Maps to Core feature** | R4 (Link Preview) |
| **Description** | Return metadata about the destination without redirecting. If the link is password-protected, the destination URL is hidden. Does not count as a click. |
| **Auth** | None (public) |
| **Rate limited** | Yes — per-IP (100 req/s) |
| **Idempotent** | Yes |

**Response — Non-password-protected:**
```json
// HTTP 200 OK
{
  "code": "aB3xYz9k",
  "destination_url": "https://example.com/very/long/path",
  "is_password_protected": false,
  "created_at": "2026-03-01T12:00:00Z"
}
```

**Response — Password-protected:**
```json
// HTTP 200 OK
{
  "code": "aB3xYz9k",
  "destination_url": null,
  "is_password_protected": true,
  "created_at": "2026-03-01T12:00:00Z"
}
```

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Preview data returned |
| 404 | Code not found, disabled, or deleted |
| 410 | Link expired |
| 429 | Rate limited |

---

#### `POST /unlock/{code}`

| Property | Value |
|---|---|
| **Maps to Core feature** | R3 (Enforce Password Gate), R5 (Fire Click Event) |
| **Description** | Verify the password for a password-protected short link. Called by the SPA after the user enters the password. On success, return the destination URL (SPA performs `window.location.href`). Increment click counter and fire click event on successful unlock. |
| **Auth** | None (public — password is the auth mechanism) |
| **Rate limited** | Yes — per-IP (10 req/s at gateway) AND per-code (30 attempts/min via Redis) |
| **Idempotent** | No (each successful unlock increments click count) |

**Request:**
```json
{
  "password": "user-supplied-password"
}
```

**Response — Success:**
```json
// HTTP 200 OK
{
  "redirect_url": "https://example.com/very/long/path"
}
```

**Response — Wrong password:**
```json
// HTTP 403 Forbidden
{
  "error": "invalid_password",
  "message": "The password is incorrect."
}
```

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Password correct — redirect_url returned |
| 400 | Missing or malformed password field |
| 403 | Wrong password |
| 404 | Code not found, disabled, or deleted |
| 410 | Link expired |
| 429 | Rate limited (per-IP or per-code brute-force threshold) |

**Internal flow:**
```
1. Check Redis unlock_failures:{code} — if >= 30 in last 60s → 429
2. Look up link data (Redis → singleflight DB fallback)
3. Check is_active, expires_at → 404 / 410
4. Check password_hash is null → 400 (link is not password-protected)
5. bcrypt.Compare(password, password_hash)
   ├─ MATCH → continue
   └─ NO MATCH → Redis INCR unlock_failures:{code} EX 60 → 403
6. Redis INCR clicks:{code}
   └─ If max_clicks set AND new count > max_clicks → 410
7. Return 200 { redirect_url: long_url }
8. Async: produce link.clicked event to Kafka (with ring buffer fallback)
```

---

### Database Decision

| Property | Value |
|---|---|
| **Primary DB** | None owned |
| **Reads from** | Redis (cache + click counter), link-service's PostgreSQL (read-only, singleflight cache-miss fallback) |
| **Reason** | Stateless read-only hot path. Redis serves 99%+ of reads; PostgreSQL is the cold-path fallback guarded by singleflight to prevent stampede. Uses a read-only PostgreSQL user with SELECT-only permissions on the `links` table. |

**PostgreSQL connection pool (Go `database/sql`):**
```
MaxOpenConns:    50    # bounds concurrent DB queries under Redis-down Tier 2 degradation
MaxIdleConns:    10    # keeps warm connections for sporadic cache misses
ConnMaxLifetime: 5m    # recycle connections
```
With singleflight, 50 connections handles ~50 concurrent distinct cache misses. Beyond that, requests queue. If queue depth is excessive, return `503 Service Unavailable` with `Retry-After: 1`.

### Redis Key Patterns (used by redirect-service)

| Key Pattern | Type | Read/Write | TTL | Purpose |
|---|---|---|---|---|
| `link:{code}` | Hash | Read (write on cache miss) | 14400s (4h) | Fields: `long_url`, `is_active`, `expires_at`, `max_clicks`, `password_hash`. Reduced TTL from 24h to 4h to limit staleness window after PATCH failures. |
| `clicks:{code}` | String (int) | Read + INCR | None | Enforcement-only click counter for max_clicks check. NOT used for display. |
| `unlock_failures:{code}` | String (int) | INCR | 60s | Per-code brute-force counter. Rejects unlock attempts if >= 30/min. |

---

## 2. link-service (Java / Spring Boot)

### API Protocol Decision

| Property | Value |
|---|---|
| **Protocol** | REST (HTTP/JSON) + Kafka producer via Transactional Outbox |
| **Reason** | Standard CRUD with a single client (React SPA). REST is sufficient. Kafka events are produced via the Transactional Outbox pattern — events are written to an `outbox` table in the same DB transaction as the link mutation, then published to Kafka by a background poller. This guarantees no events are lost on Kafka failure. |
| **Core features served** | L1 (Shorten URL), L2 (Deduplicate URL), L3 (Edit Destination), L4 (Set Expiration), L5 (Password-Protect), L6 (Enable/Disable), L7 (Delete), L8 (List/Search/Filter), L9 (Tag Links) |

### Snowflake ID Generation

Replaces the previous Redis `INCRBY id_counter` approach. Each link-service instance generates globally unique IDs independently — no external coordination required.

**Bit layout (47 bits → 8-char Base62):**
```
┌──────────────────────────────────────────────────────┐
│  Timestamp (32 bits)  │  Machine (5 bits)  │ Seq (10) │
│  seconds since epoch  │    0..31           │ 0..1023  │
└──────────────────────────────────────────────────────┘
  MSB                                              LSB
```

| Field | Bits | Range | Purpose |
|---|---|---|---|
| Timestamp | 32 | 0 – 4,294,967,295 | Seconds since custom epoch (2026-01-01T00:00:00Z). ~136 years. |
| Machine ID | 5 | 0 – 31 | Unique per instance. Env var `SNOWFLAKE_MACHINE_ID`. Default: 0. |
| Sequence | 10 | 0 – 1,023 | Per-second counter. 1,024 IDs/sec/machine. |

**Throughput:** 1 machine = 1,024 IDs/sec (~88M/day). 32 machines = 32,768 IDs/sec.

**Anti-enumeration:** Before Base62 encoding, XOR the 47-bit ID with a fixed secret key, then apply a deterministic bit permutation. This is bijective (no collisions), reversible (for debugging), and makes adjacent IDs produce wildly different codes.

```
raw_id      = (timestamp << 15) | (machine_id << 10) | sequence
shuffled_id = permute_bits(raw_id ^ SNOWFLAKE_SECRET_KEY)
code        = base62_encode(shuffled_id, pad_to=8)
```

**Clock drift handling:** If `current_timestamp < last_timestamp`: drift < 5s → spin-wait; drift >= 5s → refuse, log alert, return 503.

**Configuration:**
```
SNOWFLAKE_MACHINE_ID=0           # unique per instance
SNOWFLAKE_SECRET_KEY=<47-bit-hex> # shared across all instances
```

### API Contract

All endpoints require `Authorization: Bearer <JWT>` issued by Keycloak.
The `user_id` is extracted from the JWT `sub` claim. Users can only access their own links.

**JSON serialization:** Jackson is configured with `PropertyNamingStrategies.SNAKE_CASE` and `JsonInclude.NON_NULL`. All response field names use snake_case. **Null fields are omitted** from responses rather than sent as `null`.

**`auto_purge_at` field:** All link responses include an `auto_purge_at` field computed as `deleted_at + 7 days`. For non-binned links this field is omitted (null → absent due to NON_NULL). For binned links it indicates when the auto-purge scheduler will permanently delete the link.

---

#### `POST /api/v1/links`

| Property | Value |
|---|---|
| **Maps to Core feature** | L1 (Shorten URL), L2 (Deduplicate URL) |
| **Description** | Submit a long URL to create a short link. Per-user dedup: if the same user already has an active code for this exact URL, return the existing link. Otherwise, generate a Snowflake-based 8-char Base62 code, persist, warm cache, and produce `link.created` event via Transactional Outbox. |
| **Auth** | JWT (Keycloak) |
| **Rate limited** | Yes — per-user via Redis counter |
| **Idempotent** | Yes (same user + same URL = same result) |

**Request:**
```json
{
  "long_url": "https://example.com/very/long/path?q=param",
  "expires_at": "2026-12-31T23:59:59Z",
  "max_clicks": 1000,
  "password": "optional-plaintext-password",
  "tags": ["marketing", "q1-campaign"],
  "is_active": true
}
```

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `long_url` | string (valid URL) | Yes | — | Must be well-formed HTTP(S) |
| `expires_at` | ISO 8601 datetime | No | null | Must be in the future |
| `max_clicks` | integer (> 0) | No | null | Link expires after N clicks |
| `password` | string | No | null | Stored as bcrypt hash |
| `tags` | string[] | No | [] | Max 10 tags, each max 50 chars |
| `is_active` | boolean | No | true | |

**Response — New link created (201):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "code": "aB3xYz9k",
  "short_url": "http://localhost:8080/aB3xYz9k",
  "long_url": "https://example.com/very/long/path?q=param",
  "is_active": true,
  "expires_at": "2026-12-31T23:59:59Z",
  "max_clicks": 1000,
  "is_password_protected": true,
  "tags": ["marketing", "q1-campaign"],
  "created_at": "2026-03-08T10:00:00Z",
  "updated_at": "2026-03-08T10:00:00Z"
}
```

**Response — Existing link returned (dedup, 200):**
Same body shape as above with existing link's data.

**Status codes:**

| Code | Meaning |
|---|---|
| 201 | New short link created |
| 200 | Existing link returned (dedup hit) |
| 400 | Validation error |
| 401 | Missing or invalid JWT |
| 429 | Rate limited |

**Internal flow:**
```
0.  Redis INCR ratelimit:create:{user_id}
    ├─ If > threshold (e.g., 20/min) → 429 Too Many Requests
    └─ On Redis failure → proceed without rate limiting (best-effort)
1.  Validate long_url (well-formed, HTTP/HTTPS)
2.  Compute long_url_hash = SHA-256(long_url)
3.  SELECT * FROM links WHERE user_id = :uid AND long_url_hash = :hash AND deleted_at IS NULL
    ├─ FOUND (and long_url matches) → return existing link (200)
    └─ NOT FOUND → continue
4.  Generate Snowflake ID → Base62 encode → 8-char code  (in-process, no external call)
5.  Hash password with bcrypt (if provided)
6.  BEGIN TRANSACTION:
      INSERT INTO links (id, code, long_url, long_url_hash, user_id, ...)
      INSERT INTO outbox (event_type='link.lifecycle', payload={event_type:'created', ...})
    COMMIT
    ├─ SUCCESS → continue
    └─ UNIQUE VIOLATION on idx_links_dedup → retry SELECT, return existing (200)
    └─ UNIQUE VIOLATION on code → retry with next sequence number (extremely unlikely)
7.  Redis HSET link:{code} { long_url, is_active, expires_at, max_clicks, password_hash } EX 14400
    └─ On Redis failure: skip (redirect-service warms on first access)
8.  Redis SET clicks:{code} 0  (NX — only if key doesn't exist)
    └─ On Redis failure: skip (INCR on missing key auto-creates with value 1)
9.  Return 201 with link object
```

**Dedup behavior after destination edit (confirmed):** If a user shortens URL A → gets code X, then edits X to point to URL B, and shortens URL A again — a NEW code Y is created. Editing a destination "frees" the old URL for new dedup. This is intended behavior with per-user dedup.

---

#### `GET /api/v1/links`

| Property | Value |
|---|---|
| **Maps to Core feature** | L8 (List / Search / Filter Links) |
| **Description** | List the authenticated user's links. Supports search, tag filtering, status filtering (including `deleted` for the link bin), and pagination. Does NOT include `click_count` — the frontend fetches click counts from the analytics-service's batch endpoint in parallel. |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes |

**Query parameters:**

| Param | Type | Default | Description |
|---|---|---|---|
| `q` | string | — | Search by long_url or code (ILIKE). **Ignored when `tag` is provided.** |
| `tag` | string | — | Filter by tag (exact match, repeatable for OR). **When provided, `status` and `q` are ignored — returns all user links matching any tag regardless of status.** |
| `status` | enum | `active` | `active`, `disabled`, `expired`, `deleted`, `all`. **Ignored when `tag` is provided.** |
| `page` | integer | 1 | 1-based page number |
| `size` | integer | 20 | Items per page (max 100) |
| `sort` | string | `created_at` | `created_at` or `updated_at` |
| `order` | enum | `desc` | `asc` or `desc` |

**Response:**
```json
// HTTP 200 OK
{
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "code": "aB3xYz9k",
      "short_url": "http://localhost:8080/aB3xYz9k",
      "long_url": "https://example.com/very/long/path?q=param",
      "is_active": true,
      "expires_at": "2026-12-31T23:59:59Z",
      "max_clicks": 1000,
      "is_password_protected": true,
      "tags": ["marketing", "q1-campaign"],
      "created_at": "2026-03-08T10:00:00Z",
      "updated_at": "2026-03-08T10:00:00Z",
      "deleted_at": null
    }
  ],
  "pagination": {
    "page": 1,
    "size": 20,
    "total_items": 83,
    "total_pages": 5
  }
}
```

For `status=deleted` (link bin view), `deleted_at` is non-null and the response includes a computed `auto_purge_at`:
```json
{
  "code": "aB3xYz9k",
  "deleted_at": "2026-03-01T12:00:00Z",
  "auto_purge_at": "2026-03-08T12:00:00Z",
  ...
}
```

**Status filter mapping:**
- `active` → `WHERE is_active = true AND deleted_at IS NULL`
- `disabled` → `WHERE is_active = false AND deleted_at IS NULL`
- `expired` → `WHERE (expires_at < now()) AND deleted_at IS NULL`
- `deleted` → `WHERE deleted_at IS NOT NULL`
- `all` → no status filter (includes everything except hard-deleted)

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Success |
| 400 | Invalid query parameter |
| 401 | Missing or invalid JWT |

---

#### `GET /api/v1/links/{code}`

| Property | Value |
|---|---|
| **Maps to Core feature** | L8 (viewing link details) |
| **Description** | Retrieve full details for a single link owned by the authenticated user. Works for both active and binned links (so the bin UI can show details). |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes |

**Response:**
```json
// HTTP 200 OK
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "code": "aB3xYz9k",
  "short_url": "http://localhost:8080/aB3xYz9k",
  "long_url": "https://example.com/very/long/path?q=param",
  "is_active": true,
  "expires_at": "2026-12-31T23:59:59Z",
  "max_clicks": 1000,
  "is_password_protected": true,
  "tags": ["marketing", "q1-campaign"],
  "created_at": "2026-03-08T10:00:00Z",
  "updated_at": "2026-03-08T10:00:00Z",
  "deleted_at": null
}
```

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Success |
| 401 | Missing or invalid JWT |
| 403 | User does not own this link |
| 404 | Link not found (never existed or permanently purged) |

---

#### `PATCH /api/v1/links/{code}`

| Property | Value |
|---|---|
| **Maps to Core feature** | L3 (Edit Destination), L4 (Set Expiration), L5 (Password-Protect), L6 (Enable/Disable), L9 (Tag Links) |
| **Description** | Partial update of a link. Only provided fields are modified. Cannot PATCH a binned (soft-deleted) link — restore it first. Includes max_clicks guard: rejects if new max_clicks < current click count. |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes |

**Request (all fields optional):**
```json
{
  "long_url": "https://new-destination.com/page",
  "expires_at": "2027-06-30T23:59:59Z",
  "max_clicks": 5000,
  "password": "new-password",
  "is_active": false,
  "tags": ["updated-tag", "another-tag"]
}
```

| Field | Type | Notes |
|---|---|---|
| `long_url` | string | New destination. Updates `long_url_hash`. |
| `expires_at` | ISO 8601 / null | `null` removes expiry. |
| `max_clicks` | integer / null | `null` removes limit. Must be >= current click count if set. |
| `password` | string / null | `null` removes password protection. |
| `is_active` | boolean | Enable or disable. |
| `tags` | string[] | Replaces all existing tags. |

**Response — Success (200):** Full link object with updated fields.

**Response — max_clicks guard violation (409):**
```json
{
  "error": "conflict",
  "message": "max_clicks (200) cannot be less than current click count (500). Disable the link instead.",
  "current_click_count": 500
}
```

**Response — destination URL duplicates another active link (409):**
```json
{
  "error": "conflict",
  "message": "You already have an active link pointing to this URL.",
  "existing_code": "aaa"
}
```

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Updated successfully |
| 400 | Validation error |
| 401 | Missing or invalid JWT |
| 403 | User does not own this link |
| 404 | Link not found or permanently purged |
| 409 | Conflict: max_clicks < current click count, OR new destination URL duplicates another active link |
| 422 | Link is in the bin — restore it before editing |
| 503 | Redis unavailable — cannot validate max_clicks constraint. Retry later. |

**Side effects:**
```
1. If max_clicks is being set:
   a. Read Redis clicks:{code} → current_count
      └─ Redis unavailable → return 503 (cannot validate)
   b. If new max_clicks < current_count → 409 Conflict
2. BEGIN TRANSACTION:
     UPDATE links SET ... WHERE code = :code AND user_id = :uid AND deleted_at IS NULL
     If long_url changed → recompute long_url_hash
     If tags changed → DELETE FROM link_tags WHERE link_id = :id; INSERT new tags
     INSERT INTO outbox (event_type='link.updated', payload={event_type:'updated', code, changed_fields, updated_at})
   COMMIT
   └─ UNIQUE VIOLATION on idx_links_dedup (long_url changed to a URL the user
      already has an active link for) → 409 Conflict with existing_code
3. Redis DEL link:{code} then HSET link:{code} { ...updated fields } EX 14400
4. Return updated link
```

---

#### `DELETE /api/v1/links/{code}`

| Property | Value |
|---|---|
| **Maps to Core feature** | L7 (Delete Link — Soft) |
| **Description** | Soft-delete a link: set `deleted_at`, disable it, evict from cache. The link moves to the "bin." It can be restored within 7 days. After 7 days, auto-purged. |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes (deleting an already-binned link is a no-op 204) |

**Response:** `HTTP 204 No Content`

**Status codes:**

| Code | Meaning |
|---|---|
| 204 | Soft-deleted (or already in bin) |
| 401 | Missing or invalid JWT |
| 403 | User does not own this link |
| 404 | Code never existed or already permanently purged |

**Side effects:**
```
1. BEGIN TRANSACTION:
     UPDATE links SET deleted_at = now(), is_active = false, updated_at = now()
       WHERE code = :code AND user_id = :uid AND deleted_at IS NULL
     INSERT INTO outbox (event_type='link.lifecycle', payload={event_type:'binned', code, user_id, deleted_at})
   COMMIT
2. Redis DEL link:{code}
   (clicks:{code} is NOT deleted — preserved for potential restore)
```

---

#### `POST /api/v1/links/{code}/restore`

| Property | Value |
|---|---|
| **Maps to Core feature** | L7 (Delete Link — extended with bin/restore lifecycle) |
| **Description** | Restore a soft-deleted link from the bin. Clears `deleted_at`, re-activates, re-warms cache. Analytics become visible again. |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes |

**Response — Success (200):** Full link object with `deleted_at: null`, `is_active: true`.

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Restored successfully |
| 401 | Missing or invalid JWT |
| 403 | User does not own this link |
| 404 | Link not found or already permanently purged |
| 422 | Link is not in the bin (already active) |

**Side effects:**
```
1. BEGIN TRANSACTION:
     UPDATE links SET deleted_at = NULL, is_active = true, updated_at = now()
       WHERE code = :code AND user_id = :uid AND deleted_at IS NOT NULL
     INSERT INTO outbox (event_type='link.lifecycle', payload={event_type:'restored', code, user_id, restored_at})
   COMMIT
2. Redis HSET link:{code} { long_url, is_active=true, expires_at, max_clicks, password_hash } EX 14400
```

---

#### `DELETE /api/v1/links/{code}/permanent`

| Property | Value |
|---|---|
| **Maps to Core feature** | L7 (Delete Link — permanent purge from bin) |
| **Description** | Permanently delete a single link that is currently in the bin. Hard-deletes the row from PostgreSQL. Triggers analytics purge via `link.purged` event. Irreversible. |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes |

**Response:** `HTTP 204 No Content`

**Status codes:**

| Code | Meaning |
|---|---|
| 204 | Permanently deleted |
| 401 | Missing or invalid JWT |
| 403 | User does not own this link |
| 404 | Link not found or already purged |
| 422 | Link is not in the bin — soft-delete it first |

**Side effects:**
```
1. Verify link exists AND deleted_at IS NOT NULL (must be in bin)
2. BEGIN TRANSACTION:
     DELETE FROM link_tags WHERE link_id = :id
     DELETE FROM links WHERE id = :id
     INSERT INTO outbox (event_type='link.lifecycle', payload={event_type:'purged', code, user_id, purged_at})
   COMMIT
3. Redis DEL link:{code}
4. Redis DEL clicks:{code}
```

---

#### `DELETE /api/v1/links/bin`

| Property | Value |
|---|---|
| **Maps to Core feature** | L7 (Delete Link — empty entire bin) |
| **Description** | Permanently delete links from the bin in bounded batches. Hard-deletes rows and triggers analytics purge for each. Irreversible. Frontend calls repeatedly until `remaining_count = 0`. |
| **Auth** | JWT (Keycloak) |
| **Idempotent** | Yes |

**Query parameters:**

| Param | Type | Default | Description |
|---|---|---|---|
| `limit` | integer | 100 | Max links to purge per call (max 500) |

**Response:**
```json
// HTTP 200 OK
{
  "purged_count": 100,
  "remaining_count": 312
}
```

**Status codes:**

| Code | Meaning |
|---|---|
| 200 | Batch purged (purged_count may be 0 if bin was already empty) |
| 401 | Missing or invalid JWT |

**Side effects:**
```
1. SELECT id, code FROM links
   WHERE user_id = :uid AND deleted_at IS NOT NULL
   LIMIT :limit
   FOR UPDATE SKIP LOCKED
2. For each link:
     BEGIN TRANSACTION:
       DELETE FROM link_tags WHERE link_id = :id
       DELETE FROM links WHERE id = :id
       INSERT INTO outbox (event_type='link.lifecycle', payload={event_type:'purged', code, user_id, purged_at})
     COMMIT
     Redis DEL link:{code}
     Redis DEL clicks:{code}
3. remaining = SELECT COUNT(*) FROM links WHERE user_id = :uid AND deleted_at IS NOT NULL
4. Return { purged_count: N, remaining_count: remaining }
```

Frontend empties the bin by calling this endpoint in a loop:
```
while (remaining > 0) {
  res = DELETE /api/v1/links/bin?limit=100
  remaining = res.remaining_count
  updateProgressBar(res.purged_count, remaining)
}
```

**Accepted edge case — duplicate events on concurrent calls:** The `FOR UPDATE SKIP LOCKED` locks release when the SELECT's implicit transaction commits (before per-link DELETEs start). A concurrent request (e.g., user double-clicks "Empty Bin") could select the same rows. The second request's per-link DELETE hits 0 rows (already gone), but creates duplicate `link.purged` outbox events. All downstream consumers handle duplicates safely (`purge_queue` ON CONFLICT DO NOTHING, `link_owners` DELETE is idempotent). Frontend should debounce the button.

---

#### `GET /internal/links/owners` (Internal only — blocked at gateway)

| Property | Value |
|---|---|
| **Maps to Core feature** | Supports analytics-service bootstrap (Flag 8.7 mitigation) |
| **Description** | Paginated list of all active link owners. Used by analytics-service on first startup to populate `link_owners` if Kafka events have expired. |
| **Auth** | Shared secret via `X-Internal-Secret` header (env var `INTERNAL_SHARED_SECRET`, same value on link-service and analytics-service). Blocked at Traefik gateway as defense-in-depth. |

**Query parameters:** `page` (default 1), `size` (default 1000)

**Response:**
```json
{
  "data": [
    { "code": "aB3xYz9k", "user_id": "550e8400-...", "created_at": "2026-03-08T10:00:00Z" }
  ],
  "pagination": { "page": 1, "size": 1000, "total_items": 5000, "total_pages": 5 }
}
```

---

### Scheduled Jobs

#### Auto-Purge Expired Bin Links

Runs every hour via Spring `@Scheduled`. Finds links that have been in the bin longer than 7 days and permanently deletes them. Uses `FOR UPDATE SKIP LOCKED` so multiple link-service instances process different batches without duplicate work.

```
1. SELECT id, code, user_id FROM links
   WHERE deleted_at IS NOT NULL AND deleted_at < now() - INTERVAL '7 days'
   LIMIT 100
   FOR UPDATE SKIP LOCKED
2. For each link:
     BEGIN TRANSACTION:
       DELETE FROM link_tags WHERE link_id = :id
       DELETE FROM links WHERE id = :id
       INSERT INTO outbox (event_type='link.lifecycle', payload={event_type:'purged', code, user_id, purged_at})
     COMMIT
     Redis DEL link:{code}
     Redis DEL clicks:{code}
3. Repeat until batch returns 0 rows
```

#### Outbox Poller

Runs every 500ms via Spring `@Scheduled`. Reads unpublished events from the `outbox` table and publishes them to Kafka. Uses `FOR UPDATE SKIP LOCKED` so multiple link-service instances process different batches. Caps retries at 10 to prevent infinite retry loops on permanently-failing events.

```
1. SELECT * FROM outbox
   WHERE published_at IS NULL AND retry_count < 10
   ORDER BY created_at LIMIT 50
   FOR UPDATE SKIP LOCKED
2. For each event:
     Publish to Kafka topic (derived from event_type)
     ├─ SUCCESS → UPDATE outbox SET published_at = now() WHERE id = :id
     └─ FAILURE → UPDATE outbox SET retry_count = retry_count + 1,
                                    last_error = :error_message WHERE id = :id
3. Periodically: DELETE FROM outbox WHERE published_at IS NOT NULL
                 AND published_at < now() - INTERVAL '1 day'
4. Alert on: SELECT COUNT(*) FROM outbox WHERE retry_count >= 10
             (permanently-failed events needing manual review)
```

---

### Database Decision

| Property | Value |
|---|---|
| **Primary DB** | PostgreSQL 16 |
| **Secondary** | Redis 7 (cache + enforcement counters + rate limiting) |
| **Reason** | Structured relational data with ACID needs. Snowflake ID generation is in-process — Redis is no longer required for ID generation. Redis role is reduced to cache warming (best-effort) and click counter enforcement. |

### PostgreSQL Schema

```sql
-- ============================================================
-- links
-- ============================================================
CREATE TABLE links (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    code            VARCHAR(8)      NOT NULL,
    long_url        TEXT            NOT NULL,
    long_url_hash   CHAR(64)        NOT NULL,
    user_id         UUID            NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT true,
    expires_at      TIMESTAMPTZ,
    max_clicks      INTEGER,
    password_hash   VARCHAR(255),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    deleted_at      TIMESTAMPTZ,

    CONSTRAINT uq_links_code UNIQUE (code)
);

CREATE UNIQUE INDEX idx_links_dedup
    ON links (user_id, long_url_hash)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_links_user_active
    ON links (user_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_links_auto_purge
    ON links (deleted_at)
    WHERE deleted_at IS NOT NULL;

-- ============================================================
-- link_tags
-- ============================================================
CREATE TABLE link_tags (
    id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id     UUID            NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    tag         VARCHAR(50)     NOT NULL,
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT now(),

    CONSTRAINT uq_link_tags UNIQUE (link_id, tag)
);

CREATE INDEX idx_link_tags_tag ON link_tags (tag);
CREATE INDEX idx_link_tags_link_id ON link_tags (link_id);

-- ============================================================
-- outbox (Transactional Outbox pattern)
-- ============================================================
CREATE TABLE outbox (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type  VARCHAR(50)     NOT NULL,
    aggregate_id    VARCHAR(50)     NOT NULL,
    event_type      VARCHAR(100)    NOT NULL,
    payload         JSONB           NOT NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now(),
    published_at    TIMESTAMPTZ,
    retry_count     INTEGER         NOT NULL DEFAULT 0,
    last_error      TEXT
);

CREATE INDEX idx_outbox_unpublished
    ON outbox (created_at)
    WHERE published_at IS NULL AND retry_count < 10;
```

**ER Diagram:**
```
┌──────────────────────────────────┐
│              links               │
├──────────────────────────────────┤
│ id            UUID       PK     │
│ code          VARCHAR(8) UNIQUE │
│ long_url      TEXT              │
│ long_url_hash CHAR(64)          │
│ user_id       UUID              │
│ is_active     BOOLEAN           │
│ expires_at    TIMESTAMPTZ       │
│ max_clicks    INTEGER           │
│ password_hash VARCHAR(255)      │
│ created_at    TIMESTAMPTZ       │
│ updated_at    TIMESTAMPTZ       │
│ deleted_at    TIMESTAMPTZ       │
└────────────┬─────────────────────┘
             │ 1:N
┌────────────┴─────────────────────┐
│           link_tags              │
├──────────────────────────────────┤
│ id         UUID         PK      │
│ link_id    UUID         FK→links│
│ tag        VARCHAR(50)          │
│ created_at TIMESTAMPTZ          │
│ UNIQUE(link_id, tag)            │
└──────────────────────────────────┘

┌──────────────────────────────────┐
│             outbox               │
├──────────────────────────────────┤
│ id             UUID      PK     │
│ aggregate_type VARCHAR(50)      │
│ aggregate_id   VARCHAR(50)      │
│ event_type     VARCHAR(100)     │
│ payload        JSONB            │
│ created_at     TIMESTAMPTZ      │
│ published_at   TIMESTAMPTZ      │
│ retry_count    INTEGER (def 0)  │
│ last_error     TEXT              │
└──────────────────────────────────┘
```

### Redis Key Patterns (link-service)

| Key Pattern | Type | Purpose | TTL | Notes |
|---|---|---|---|---|
| `link:{code}` | Hash | Cache for redirect hot path | 14400s (4h) | Written on create/update. Evicted on delete. |
| `clicks:{code}` | String (int) | Enforcement counter for max_clicks | None | Init to 0 on create. INCR'd by redirect-service. Preserved on soft-delete, deleted on purge. Read by PATCH for max_clicks guard. |
| `ratelimit:create:{user_id}` | String (int) | Per-user creation rate limit | 60s | |

**Eviction policy:** `volatile-lru` — only keys with TTL set are eligible for eviction. Counters (`clicks:*`) persist without TTL and are not evicted.

**Memory planning:** Each `clicks:{code}` key consumes ~108 bytes. At 1M links: ~103 MB; at 10M links: ~1 GB. Set `maxmemory` to 2–4 GB. Monitor `used_memory` via Prometheus (`redis_memory_used_bytes`) and alert at 75% utilization. Purged links already clean up their counters (`Redis DEL clicks:{code}`).

---

## 3. analytics-service (Java / Spring Boot)

### API Protocol Decision

| Property | Value |
|---|---|
| **Protocol** | REST (HTTP/JSON) for dashboard queries + Kafka consumer for event ingestion |
| **Reason** | Dashboard queries are request/response from the React SPA. Event ingestion is async from Kafka. No continuous aggregates — detail queries hit raw `click_events` with `time_bucket()`. Listing-page click counts served from a pre-aggregated `link_click_totals` table maintained by the Kafka consumer. |
| **Core features served** | A1–A8 |

### Query Performance Guardrails

All analytics REST queries run with a **PostgreSQL statement timeout of 5 seconds**. If a query exceeds this, the service returns `504 Gateway Timeout` with `"Analytics data is temporarily unavailable for this link."` This prevents slow queries from holding connection pool slots.

**Instrumentation:** Every analytics query is timed and exported as a Prometheus histogram: `analytics_query_duration_seconds{endpoint, code}`. A Grafana alert fires at p95 > 500ms — this is the trigger to re-introduce continuous aggregates for the affected query pattern.

### API Contract — REST (Dashboard Queries)

All endpoints require `Authorization: Bearer <JWT>`. The analytics-service verifies ownership via `link_owners` table. If `link_owners.deleted_at IS NOT NULL` (link is in the bin), analytics endpoints return 403 with a specific message.

**Authorization flow on every request:**
```
1. Extract user_id from JWT sub claim
2. SELECT * FROM link_owners WHERE code = :code
   ├─ NOT FOUND → sync fallback: call link-service GET /api/v1/links/{code}
   │   ├─ 200 → INSERT INTO link_owners, proceed
   │   └─ 404/403 → return 404
   ├─ FOUND, user_id mismatch → 403
   ├─ FOUND, deleted_at IS NOT NULL → 403 "Link is in the recycle bin. Restore it to view analytics."
   └─ FOUND, user_id matches, deleted_at IS NULL → proceed
```

---

#### `GET /api/v1/analytics/links/{code}/summary`

| Property | Value |
|---|---|
| **Maps to Core feature** | A2, A7 |
| **Description** | Aggregate summary: total/unique clicks, top referrers, top countries, top devices. |
| **Auth** | JWT |
| **Idempotent** | Yes |

**Query parameters:**

| Param | Type | Default |
|---|---|---|
| `from` | ISO 8601 date | 30 days ago |
| `to` | ISO 8601 date | now |

**Response (200):**
```json
{
  "code": "aB3xYz9k",
  "period": {
    "from": "2026-02-06T00:00:00Z",
    "to": "2026-03-08T23:59:59Z"
  },
  "total_clicks": 1234,
  "unique_clicks": 987,
  "top_referrers": [
    { "referrer": "twitter.com", "clicks": 456 },
    { "referrer": "facebook.com", "clicks": 234 },
    { "referrer": "direct", "clicks": 189 }
  ],
  "top_countries": [
    { "country": "US", "clicks": 678 },
    { "country": "IN", "clicks": 345 }
  ],
  "top_devices": [
    { "device_type": "mobile", "clicks": 789 },
    { "device_type": "desktop", "clicks": 445 }
  ]
}
```

**SQL (simplified):**
```sql
SELECT COUNT(*) AS total_clicks,
       COUNT(DISTINCT visitor_hash) AS unique_clicks
FROM click_events
WHERE code = :code AND clicked_at BETWEEN :from AND :to;
```

---

#### `GET /api/v1/analytics/links/{code}/timeseries`

| Property | Value |
|---|---|
| **Maps to Core feature** | A5, A7 |
| **Auth** | JWT |

**Query parameters:** `from`, `to`, `granularity` (enum: `hourly`, `daily`, `monthly`, default: `daily`)

**Response (200):**
```json
{
  "code": "aB3xYz9k",
  "granularity": "daily",
  "data": [
    { "bucket": "2026-03-01T00:00:00Z", "total_clicks": 45, "unique_clicks": 38 },
    { "bucket": "2026-03-02T00:00:00Z", "total_clicks": 52, "unique_clicks": 41 }
  ]
}
```

**SQL:**
```sql
SELECT time_bucket(:interval, clicked_at) AS bucket,
       COUNT(*) AS total_clicks,
       COUNT(DISTINCT visitor_hash) AS unique_clicks
FROM click_events
WHERE code = :code AND clicked_at BETWEEN :from AND :to
GROUP BY bucket ORDER BY bucket;
```

---

#### `GET /api/v1/analytics/links/{code}/referrers`

| Property | Value |
|---|---|
| **Maps to Core feature** | A3, A7 |
| **Auth** | JWT |

**Query parameters:** `from`, `to`

**Response (200):**
```json
{
  "code": "aB3xYz9k",
  "referrers": [
    { "referrer": "twitter.com", "total_clicks": 456, "unique_clicks": 389 },
    { "referrer": "facebook.com", "total_clicks": 234, "unique_clicks": 198 },
    { "referrer": "direct", "total_clicks": 189, "unique_clicks": 150 }
  ]
}
```

---

#### `GET /api/v1/analytics/links/{code}/locations`

| Property | Value |
|---|---|
| **Maps to Core feature** | A4, A7 |
| **Auth** | JWT |

**Query parameters:** `from`, `to`

**Response (200):**
```json
{
  "code": "aB3xYz9k",
  "countries": [
    {
      "country": "US",
      "total_clicks": 678,
      "cities": [
        { "city": "New York", "clicks": 234 },
        { "city": "San Francisco", "clicks": 189 }
      ]
    }
  ]
}
```

---

#### `GET /api/v1/analytics/links/{code}/devices`

| Property | Value |
|---|---|
| **Maps to Core feature** | A3, A7 |
| **Auth** | JWT |

**Query parameters:** `from`, `to`

**Response (200):**
```json
{
  "code": "aB3xYz9k",
  "device_types": [
    { "device_type": "mobile", "clicks": 789 },
    { "device_type": "desktop", "clicks": 445 }
  ],
  "browsers": [
    { "browser": "Chrome", "clicks": 634 },
    { "browser": "Safari", "clicks": 312 }
  ],
  "operating_systems": [
    { "os": "Android", "clicks": 489 },
    { "os": "iOS", "clicks": 300 }
  ]
}
```

---

#### `GET /api/v1/analytics/links/{code}/utm`

| Property | Value |
|---|---|
| **Maps to Core feature** | A6, A7 |
| **Auth** | JWT |

**Query parameters:** `from`, `to`

**Response (200):**
```json
{
  "code": "aB3xYz9k",
  "campaigns": [
    {
      "utm_source": "twitter",
      "utm_medium": "social",
      "utm_campaign": "spring-launch",
      "total_clicks": 456,
      "unique_clicks": 389
    }
  ]
}
```

---

#### `GET /api/v1/analytics/batch/clicks`

| Property | Value |
|---|---|
| **Maps to Core feature** | A2, A7 (supports link listing dashboard) |
| **Description** | Batch click counts for multiple codes. Called by the frontend in parallel with `GET /api/v1/links` to display click counts in the link listing. Only returns counts for links owned by the requesting user that are not in the bin. Reads from the pre-aggregated `link_click_totals` table (sub-millisecond, no raw event scanning). |
| **Auth** | JWT |
| **Idempotent** | Yes |

**Query parameters:**

| Param | Type | Notes |
|---|---|---|
| `codes` | comma-separated string | Max 100 codes per request |

**Response (200):**
```json
{
  "click_counts": {
    "aB3xYz9k": { "total": 1234 },
    "cD4wEf2j": { "total": 567 }
  }
}
```

Codes the user doesn't own or that are in the bin are silently omitted. Only `total` clicks are returned from the listing endpoint; `unique` clicks are available on the per-link detail endpoints (where the single-code raw query is fast enough).

**SQL:**
```sql
SELECT t.code, t.total_clicks
FROM link_click_totals t
JOIN link_owners lo ON lo.code = t.code
WHERE t.code IN (:codes)
  AND lo.user_id = :user_id
  AND lo.deleted_at IS NULL;
```

**Status codes:** Same pattern as other analytics endpoints (200, 401).

---

### Database Decision

| Property | Value |
|---|---|
| **Primary DB** | TimescaleDB (PostgreSQL 16 + TimescaleDB extension) |
| **Reason** | Click events are time-stamped, append-heavy, queried as time ranges with GROUP BY on dimensions. TimescaleDB provides hypertable partitioning with automatic chunk pruning. No continuous aggregates — queries hit raw data directly, which is performant at low scale. Raw events kept indefinitely. |

### TimescaleDB Schema

```sql
-- ============================================================
-- link_owners: authorization + bin state tracking
-- Populated by consuming link.lifecycle events (created, binned, restored, purged).
-- ============================================================
CREATE TABLE link_owners (
    code        VARCHAR(8)      PRIMARY KEY,
    user_id     UUID            NOT NULL,
    created_at  TIMESTAMPTZ     NOT NULL,
    deleted_at  TIMESTAMPTZ
);

CREATE INDEX idx_link_owners_user ON link_owners (user_id);

-- ============================================================
-- click_events: raw click event storage (hypertable)
-- ============================================================
CREATE TABLE click_events (
    event_id        UUID            NOT NULL,
    code            VARCHAR(8)      NOT NULL,
    clicked_at      TIMESTAMPTZ     NOT NULL,
    visitor_hash    CHAR(64)        NOT NULL,
    ip_address      VARCHAR(45),
    user_agent      TEXT,
    referrer        VARCHAR(2048),
    country         CHAR(2),
    city            VARCHAR(100),
    device_type     VARCHAR(20),
    browser         VARCHAR(50),
    os              VARCHAR(50),
    utm_source      VARCHAR(255),
    utm_medium      VARCHAR(255),
    utm_campaign    VARCHAR(255),
    utm_term        VARCHAR(255),
    utm_content     VARCHAR(255),
    request_id      VARCHAR(36),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

SELECT create_hypertable('click_events', by_range('clicked_at'));

CREATE UNIQUE INDEX idx_click_events_dedup
    ON click_events (event_id, clicked_at);

CREATE INDEX idx_click_events_code_time
    ON click_events (code, clicked_at DESC);

-- ============================================================
-- link_click_totals: pre-aggregated counts for fast batch queries
-- Updated atomically by the Kafka consumer after each click_events INSERT.
-- ============================================================
CREATE TABLE link_click_totals (
    code            VARCHAR(8)      PRIMARY KEY,
    total_clicks    BIGINT          NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

-- ============================================================
-- purge_queue: async click_events deletion
-- Populated by link.lifecycle (purged) consumer. Processed by
-- a background worker that deletes click_events in small batches.
-- ============================================================
CREATE TABLE purge_queue (
    code            VARCHAR(8)      PRIMARY KEY,
    queued_at       TIMESTAMPTZ     NOT NULL DEFAULT now()
);
```

**No continuous aggregates.** Detail analytics queries use `time_bucket()` on raw `click_events`. Listing-page click counts use `link_click_totals` (sub-millisecond). At low scale, raw queries are performant with the `(code, clicked_at)` index and TimescaleDB chunk pruning. When the `analytics_query_duration_seconds` p95 > 500ms alert fires, add continuous aggregates as an optimization.

**Data retention:** Raw events kept indefinitely. No automatic deletion. Retention policies can be added later.

**Sensitive fields:** `ip_address` — PII, encrypt at rest. `visitor_hash` — pseudonymous.

**Event deduplication:** `INSERT INTO click_events ... ON CONFLICT (event_id, clicked_at) DO NOTHING` — idempotent insert handles Kafka at-least-once redelivery.

---

### Kafka Consumer Processing

**Consumer group:** `analytics-consumer-group`

**Error handling & DLQ policy:**
```
1. Deserialization failure    → DLQ immediately (permanent, no retry)
2. Database error (transient) → retry 3x with exponential backoff (1s, 5s, 25s)
3. After 3 retries exhausted  → DLQ
4. DLQ monitoring             → alert on DLQ consumer lag > 0
```
DLQ topics: `link.clicked.dlq`, `link.lifecycle.dlq`. Events in DLQ retain full original payload for manual inspection and replay.

**`link.clicked` events:**
```
1. Deserialize event
2. Geo-IP lookup: ip_address → country, city (MaxMind GeoLite2, bundled DB file)
3. User-agent parsing: user_agent → device_type, browser, os (ua-parser library)
4. INSERT INTO click_events (...) ON CONFLICT (event_id, clicked_at) DO NOTHING
5. If INSERT succeeded (not a duplicate):
     INSERT INTO link_click_totals (code, total_clicks, updated_at)
     VALUES (:code, 1, now())
     ON CONFLICT (code) DO UPDATE SET
       total_clicks = link_click_totals.total_clicks + 1,
       updated_at = now();
```

**`link.lifecycle` events** (dispatched by `event_type` field):

| event_type | Handler |
|---|---|
| `created` | `INSERT INTO link_owners (code, user_id, created_at) ON CONFLICT (code) DO NOTHING` |
| `binned` | `UPDATE link_owners SET deleted_at = :deleted_at WHERE code = :code` |
| `restored` | `UPDATE link_owners SET deleted_at = NULL WHERE code = :code` |
| `purged` | `INSERT INTO purge_queue (code) ON CONFLICT DO NOTHING; DELETE FROM link_owners WHERE code = :code;` |

Events for the same `code` are guaranteed to arrive in order (single topic, partitioned by `code`). The consumer processes them in sequence — no out-of-order race between `created` and `binned`.

**Purge queue background worker** (runs every 10 seconds):
```
1. SELECT code FROM purge_queue LIMIT 1 FOR UPDATE SKIP LOCKED
2. DELETE FROM click_events
   WHERE ctid IN (SELECT ctid FROM click_events WHERE code = :code LIMIT 5000)
3. If rows deleted < 5000 → code is fully purged:
     DELETE FROM purge_queue WHERE code = :code
     DELETE FROM link_click_totals WHERE code = :code
4. Else → loop back to step 2
5. Sleep 100ms between batches to limit I/O pressure
```

The purge worker never blocks the Kafka consumer. A popular link with 2M events is cleaned up in ~400 batches over ~40 seconds in the background, while the consumer continues ingesting new events uninterrupted.

**Accepted edge case — orphaned rows from late click events:** If a late-arriving `link.clicked` event (Kafka redelivery) is consumed after the purge worker finishes cleaning a code, the consumer INSERTs a new `click_events` row and UPSERTs `link_click_totals`. These are orphaned (no `link_owners` entry). They are invisible to users because analytics queries check `link_owners` first. Volume is tiny. If storage becomes a concern, a periodic sweep (`code NOT IN (SELECT code FROM link_owners)`) can clean them up.

**Bootstrap on fresh deployment (analytics-service startup):**
```
1. SELECT COUNT(*) FROM link_owners
2. If 0:
   a. Call GET http://link-service:8082/internal/links/owners?page=1&size=1000
      (with X-Internal-Secret header)
   b. INSERT INTO link_owners ON CONFLICT DO NOTHING
   c. Paginate until all pages consumed
3. Resume normal Kafka consumption
```

---

## 4. Event Contracts (Kafka Topics)

### Topic: `link.clicked`

| Property | Value |
|---|---|
| **Producer** | redirect-service |
| **Consumer(s)** | analytics-service |
| **Delivery guarantee** | At-least-once (dedup via event_id on consumer) |
| **Retention** | 7 days |
| **Partition key** | `code` |
| **Dead letter queue** | Yes — `link.clicked.dlq` |

**Payload:**
```json
{
  "event_id": "uuid-v4",
  "request_id": "X-Request-Id-value",
  "code": "aB3xYz9k",
  "clicked_at": "2026-03-08T10:22:33.456Z",
  "visitor_hash": "sha256-hex-64-chars",
  "ip_address": "203.0.113.42",
  "user_agent": "Mozilla/5.0 ...",
  "referrer": "https://twitter.com/...",
  "utm_source": "twitter",
  "utm_medium": "social",
  "utm_campaign": "spring-launch",
  "utm_term": null,
  "utm_content": null
}
```

---

### Topic: `link.lifecycle`

| Property | Value |
|---|---|
| **Producer** | link-service (via Transactional Outbox) |
| **Consumer(s)** | analytics-service (manages link_owners + purge_queue) |
| **Delivery guarantee** | At-least-once (outbox guarantees no loss) |
| **Retention** | 7 days |
| **Partition key** | `code` |
| **Partitions** | 3 |
| **Dead letter queue** | Yes — `link.lifecycle.dlq` |

All lifecycle events for the same `code` land on the same partition (keyed by `code`), guaranteeing strict in-order processing. This eliminates the cross-topic ordering problem that separate `link.created/binned/restored/purged` topics would have.

**Payload — `created`:**
```json
{
  "event_id": "uuid-v4",
  "event_type": "created",
  "code": "aB3xYz9k",
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "long_url": "https://example.com/path",
  "created_at": "2026-03-08T10:00:00Z"
}
```

**Payload — `binned`:**
```json
{
  "event_id": "uuid-v4",
  "event_type": "binned",
  "code": "aB3xYz9k",
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "deleted_at": "2026-03-08T15:30:00Z"
}
```

**Payload — `restored`:**
```json
{
  "event_id": "uuid-v4",
  "event_type": "restored",
  "code": "aB3xYz9k",
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "restored_at": "2026-03-09T08:00:00Z"
}
```

**Payload — `purged`:**
```json
{
  "event_id": "uuid-v4",
  "event_type": "purged",
  "code": "aB3xYz9k",
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "purged_at": "2026-03-15T15:30:00Z"
}
```

---

### Topic: `link.updated`

| Property | Value |
|---|---|
| **Producer** | link-service (via Transactional Outbox) |
| **Consumer(s)** | None currently (audit/observability only) |
| **Delivery guarantee** | At-least-once |
| **Retention** | 7 days |
| **Partition key** | `code` |

**Payload:**
```json
{
  "event_id": "uuid-v4",
  "code": "aB3xYz9k",
  "changed_fields": ["long_url", "expires_at"],
  "updated_at": "2026-03-08T12:00:00Z"
}
```

---

## 5. Inter-Service Communication

### Communication Matrix

| From | To | Protocol | Operation / Event | Sync/Async | Notes |
|---|---|---|---|---|---|
| Frontend | API Gateway | HTTPS / REST | All user-facing calls | Sync | Keycloak OIDC login |
| API Gateway | redirect-service | HTTP / REST | `GET /:code`, `GET /preview/:code`, `POST /unlock/:code` | Sync | Public, no JWT |
| API Gateway | link-service | HTTP / REST | `/api/v1/links/**` | Sync | JWT required |
| API Gateway | analytics-service | HTTP / REST | `/api/v1/analytics/**` | Sync | JWT required |
| API Gateway | frontend | HTTP | `/app/*`, `/*` (static) | Sync | SPA routes + assets |
| redirect-service | Redis | Redis | HGETALL, INCR, GET | Sync | Hot path |
| redirect-service | PostgreSQL (link DB) | SQL | SELECT (singleflight, cache-miss) | Sync | Read-only user |
| redirect-service | Kafka | Kafka | Produce `link.clicked` | Async | Ring buffer fallback |
| link-service | PostgreSQL (link DB) | JDBC | CRUD + outbox writes | Sync | Primary owner |
| link-service | Redis | Redis | Cache writes, counter reads, rate limits | Sync | Best-effort |
| link-service | Kafka | via Outbox | `link.lifecycle` (created/binned/restored/purged), `link.updated` | Async | Transactional Outbox |
| analytics-service | Kafka | Kafka | Consume `link.clicked` + `link.lifecycle` | Async | Consumer group |
| analytics-service | TimescaleDB | JDBC | Write events, read aggregates | Sync | OLAP owner |
| analytics-service | link-service | HTTP (internal) | `GET /internal/links/owners` (bootstrap), `GET /api/v1/links/{code}` (403 fallback) | Sync | Rare: startup + 403 race |
| Frontend | Keycloak | HTTPS / OIDC | Login, token refresh | Sync | Auth Code + PKCE |

### Auth Token Propagation

```
1. User logs into Keycloak via OIDC Authorization Code flow (PKCE)
2. Frontend stores JWT access token + refresh token
3. Frontend includes JWT: Authorization: Bearer <token>
4. API Gateway forwards header unchanged + generates X-Request-Id
5. link-service / analytics-service validate JWT locally via Keycloak JWKS
   Both services MUST share the same Keycloak audience (`aud`) configuration,
   because analytics-service forwards the user's JWT to link-service on 403 fallback.
6. redirect-service public endpoints do NOT validate JWT
7. X-Request-Id propagated to all Kafka events for correlation
8. If link-service returns 401 during the analytics-service sync fallback
   (e.g., token expired mid-call), analytics-service propagates 401 to frontend
   (not 403) so the frontend can refresh the token and retry.
```

### Circuit Breaker Candidates

| Call | Fallback |
|---|---|
| redirect-service → PostgreSQL | Redis HIT: proceed. Redis MISS + DB down: 503 with Retry-After. |
| redirect-service → Kafka | Ring buffer (5-min capacity). Redirect always succeeds (302). |
| redirect-service → Redis | If Redis down entirely: DB cold-path for every request (latency spike). max_clicks not enforced. Serve 302 anyway. |
| link-service → Kafka | Transactional Outbox absorbs Kafka downtime. Events queue in PostgreSQL. |
| analytics-service → TimescaleDB | Pause Kafka consumer. Events stay in Kafka (7-day retention). Dashboard returns 503. |
| analytics-service → link-service (403 fallback) | On link-service unavailable: return 403 as-is. User retries later. |

---

## 6. API Gateway Routing & Policies

### Technology: Traefik v3

Container-native, Docker Compose labels for auto-discovery, path-based routing, built-in rate limiting middleware.

### Routing Rules

| External Route | Target Service | Auth | Rate Limit |
|---|---|---|---|
| `GET /{code}` (8-char alphanumeric) | redirect-service:8081 | No | 100/s per IP |
| `GET /preview/{code}` | redirect-service:8081 | No | 100/s per IP |
| `POST /unlock/{code}` | redirect-service:8081 | No | 10/s per IP |
| `/api/v1/links/**` | link-service:8082 | JWT | 50/s per IP (writes), 100/s (reads) |
| `/api/v1/analytics/**` | analytics-service:8083 | JWT | 100/s per IP |
| `/app/*` | frontend:80 | No | None |
| `/internal/*` | **BLOCKED** (404) | — | — |
| `/*` (fallback) | frontend:80 | No | None |

### CORS Policy

```
Access-Control-Allow-Origin: http://localhost:3000 (dev)
Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type, X-Request-Id
Access-Control-Max-Age: 86400
```

### X-Request-Id

Traefik generates a `X-Request-Id` UUID if not present in the incoming request. Forwarded to all backend services. Services include it in Kafka event payloads and structured log entries.

---

## 7. Infrastructure Recommendation

### Container Strategy

| Service | Base Image | Port |
|---|---|---|
| `traefik` | `traefik:v3.0` | 80, 443 |
| `frontend` | `node:20-alpine` (build) → `nginx:alpine` (serve) | 80 |
| `redirect-service` | `golang:1.22-alpine` (build) → `alpine` (run) | 8081 |
| `link-service` | `eclipse-temurin:21-jre-alpine` | 8082 |
| `analytics-service` | `eclipse-temurin:21-jre-alpine` | 8083 |
| `postgresql` | `postgres:16-alpine` | 5432 |
| `timescaledb` | `timescale/timescaledb:latest-pg16` | 5433 |
| `redis` | `redis:7-alpine` (AOF enabled) | 6379 |
| `kafka` | `bitnami/kafka:3.7` (KRaft) | 9092 |
| `keycloak` | `quay.io/keycloak/keycloak:24.0` | 8080 |

**Total: 10 containers.**

### Orchestration

**Docker Compose** for local development. Kubernetes-ready architecture for future EKS migration (stateless services, env-var config, health endpoints).

### Kafka Topics (local dev)

| Topic | Partitions | Replication | Retention |
|---|---|---|---|
| `link.clicked` | 3 | 1 | 7 days |
| `link.lifecycle` | 3 | 1 | 7 days |
| `link.updated` | 1 | 1 | 7 days |
| `link.clicked.dlq` | 1 | 1 | 30 days |
| `link.lifecycle.dlq` | 1 | 1 | 30 days |

### Secret Management

**Local:** `.env` file + Docker secrets.
**Production:** AWS Secrets Manager or Vault.

Secrets: PostgreSQL creds, TimescaleDB creds, Redis password, Keycloak admin/client creds, MaxMind license key, `SNOWFLAKE_SECRET_KEY`, `INTERNAL_SHARED_SECRET`.

### Monitoring

| Concern | Tool |
|---|---|
| Metrics | Prometheus + Grafana (Actuator + Go runtime). Key custom metrics: `analytics_query_duration_seconds` (p95 > 500ms alert), `lost_clicks` (redirect-service ring buffer overflow), `redis_memory_used_bytes` (alert at 75% of maxmemory). |
| Logging | Structured JSON → stdout (Docker captures) |
| Tracing | X-Request-Id correlation (full Jaeger deferred to production) |
| Health | `/health` per service (Docker healthcheck + future K8s probes) |

### Database Migration Tooling

| Service | Tool |
|---|---|
| link-service | Flyway (`src/main/resources/db/migration/`) |
| analytics-service | Flyway (TimescaleDB-compatible SQL) |
| redirect-service | None (no owned schema) |

---

## 8. Design Review Verification

Cross-reference of every finding from `03-design-review.md` against this revised design.

### Critical Issues

| ID | Finding | Resolution |
|---|---|---|
| **C1** | Password UX broken — browser gets raw JSON | **Fixed.** `GET /{code}` now returns `302 Location: /app/unlock/{code}` for password-protected links. Gateway routes `/app/*` to the SPA. SPA renders password form and calls `POST /unlock/{code}`. |
| **C2** | `click_events` missing `event_id` — dedup impossible | **Fixed.** Added `event_id UUID NOT NULL` to `click_events`. Added `UNIQUE INDEX (event_id, clicked_at)`. Consumer uses `INSERT ... ON CONFLICT DO NOTHING`. |
| **C3** | link-service Kafka produce has no circuit breaker | **Fixed.** All link-service Kafka events use the Transactional Outbox pattern. Events are written to the `outbox` table in the same DB transaction. Background poller publishes to Kafka. Zero event loss on Kafka failure. |

### High-Priority Improvements

| ID | Finding | Resolution |
|---|---|---|
| **H1** | Redis SPOF for ID generation | **Fixed.** Replaced with in-process Snowflake ID generator (47-bit, 32s timestamp + 5 machine + 10 sequence). No external dependency for ID generation. Redis key `id_counter` removed. |
| **H2** | Cache stampede on popular links | **Fixed.** redirect-service uses Go `sync/singleflight` — concurrent cache-miss requests for the same code collapse into a single DB query. |
| **H3** | Dedup race condition | **Fixed.** On `UniqueConstraintViolation` for `idx_links_dedup`, retry the SELECT and return the existing link (200). Documented in `POST /api/v1/links` internal flow step 6. |
| **H4** | Continuous aggregate real-time gap | **Eliminated.** All continuous aggregates removed. Queries hit raw `click_events` with `time_bucket()`. No materialization gap. |
| **H5** | Redis click counter durability | **Mitigated.** Redis runs with AOF persistence (`appendfsync everysec`). `clicks:{code}` counter is enforcement-only — display click_count comes from TimescaleDB (durable). Counter loss on Redis restart: enforcement temporarily resets to 0, links get extra clicks until counter catches up. **Ops runbook:** on fresh Redis (disaster recovery), run a one-time counter sync script that reads TimescaleDB `link_click_totals` and seeds `clicks:{code}` keys. Production hardening: warm counter from TimescaleDB on demand when `INCR` returns 1 on a key that shouldn't be new. |
| **H6** | Analytics bootstrap on fresh deployment | **Fixed.** `GET /internal/links/owners` endpoint on link-service. analytics-service calls it on startup if `link_owners` table is empty. Route blocked at Traefik gateway. |

### Medium-Priority Improvements

| ID | Finding | Resolution |
|---|---|---|
| **M1** | Dimension queries hit raw click_events | **Accepted.** No continuous aggregates. TimescaleDB chunk pruning + `(code, clicked_at)` index is performant at low scale. Monitor and add aggregates if queries exceed 500ms. |
| **M2** | Cache staleness on PATCH failure | **Mitigated.** Redis cache TTL reduced from 24h to 4h. Staleness window reduced from 24h to 4h. |
| **M3** | bcrypt brute-force amplification | **Fixed.** Per-code rate limiting added: `unlock_failures:{code}` Redis counter, max 30 attempts/min. On top of per-IP gateway limiting (10/s). |
| **M4** | Kafka producer buffer saturation | **Fixed.** redirect-service uses bounded in-memory ring buffer (5-min capacity). On buffer overflow: drop oldest, increment `lost_clicks` Prometheus counter. Redirect always succeeds. |
| **M5** | link_owners eventual consistency (403 on just-created link) | **Fixed.** On 403 from link_owners miss, analytics-service calls link-service `GET /api/v1/links/{code}` as sync fallback. If 200 → insert into link_owners and proceed. Self-healing. |
| **M6** | No request correlation | **Fixed.** Traefik generates `X-Request-Id`. Propagated to all services. Included in `link.clicked` Kafka events as `request_id`. Stored in `click_events.request_id` column. |

### Accepted Tradeoffs

| ID | Finding | Status |
|---|---|---|
| **A1** | `link.updated` has no consumer | **Unchanged.** Produced for audit/observability. Cache invalidation via direct Redis writes. |
| **A2** | redirect-service reads link-service's PostgreSQL | **Hardened.** Read-only PostgreSQL user with SELECT-only on `links` table. Decoupling via CQRS planned for Kubernetes migration. |
| **A3** | UTM extraction in redirect-service | **Unchanged.** Correct location. Negligible cost. |
| **A4** | Deleted link analytics handling | **Redesigned.** Full link bin lifecycle: soft-delete → bin (analytics hidden but preserved) → restore (analytics visible again) → purge (analytics permanently deleted via async `purge_queue`). All lifecycle events (`created`, `binned`, `restored`, `purged`) on a single `link.lifecycle` topic for strict per-code ordering. |
| **A5** | visitor_hash underestimates behind NAT | **Unchanged.** Server-side limitation. Acceptable for MVP. |
| **A6** | No analytics overview endpoint | **Unchanged.** Batch clicks endpoint added for link listing. Overview endpoint can be added later. |

### Questions Resolved

| ID | Question | Decision |
|---|---|---|
| **Q1** | Scale: "millions" of what? | Low scale for now. Architecture designed for easy horizontal scaling (Snowflake supports 32 machines, Kafka partitions, stateless services). |
| **Q2** | Password UX broken | 302 redirect to SPA unlock page. SPA handles password form. |
| **Q3** | Dedup after destination edit | Confirmed: editing destination breaks dedup for old URL. New shortening of the old URL creates a new code. Intended behavior. |
| **Q4** | max_clicks mutation race | Backend guard: PATCH rejects `max_clicks < current_click_count` (409 Conflict). Frontend also prevents it. User can disable the link instead. |
| **Q5** | Continuous aggregate gap + analytics retention | All continuous aggregates removed. Raw events stored indefinitely. Direct `time_bucket()` queries. Link bin with 7-day grace period: soft-delete → restore or auto-purge. |
| **Q6** | click_count ownership | Display click_count moved to analytics-service (TimescaleDB). New batch endpoint `GET /api/v1/analytics/batch/clicks`. Redis counter retained for hot-path max_clicks enforcement only. Removed from link-service responses. |

### Review-Recommended Additions

| Finding | Resolution |
|---|---|
| B-L4: Tag replacement not atomic | All tag operations wrapped in the same `@Transactional` as the link UPDATE. DELETE + INSERT in one transaction. |
| B-L5: Cache invalidation not atomic with DB | TTL reduced to 4h. Rare crash scenario (stale cache up to 4h) accepted. |
| B-I2: Single Kafka broker | Accepted for local dev. Production: 3-broker cluster, replication factor 2. No code changes needed. |
| B-I4: No graceful degradation | Degradation tiers defined in circuit breaker section. redirect-service always attempts 302. |
| B-I5: No DB migration strategy | Flyway added for link-service and analytics-service. |
| B-A5: visitor_hash NAT limitation | Accepted for MVP. |

### Round 2 Review Verification (04-design-review-2.md)

#### Partially Addressed Items

| ID | Finding | Resolution |
|---|---|---|
| **2.1** | H4: No aggregates = raw query perf risk | **Accepted with monitoring.** Added query performance guardrails: 5s PostgreSQL statement timeout, `analytics_query_duration_seconds` Prometheus histogram, Grafana alert at p95 > 500ms. Re-introduction path: add `clicks_daily` continuous aggregate when alert fires. |
| **2.2** | H5: Enforcement counter recovery after Redis loss | **Accepted with documentation.** Added ops runbook note: run one-time counter sync script from `link_click_totals` on fresh Redis. Production hardening path: warm from TimescaleDB on demand when `INCR` returns 1 on a key that shouldn't be new. |

#### New Bottlenecks

| ID | Priority | Finding | Resolution |
|---|---|---|---|
| **N1** | Medium | Outbox poller concurrent instance problem | **Fixed.** `SELECT ... FOR UPDATE SKIP LOCKED` in outbox poller. Each instance grabs a different batch. |
| **N2** | High | `link.purged` DELETE blocks Kafka consumer | **Fixed.** Consumer inserts to `purge_queue` table (fast). Background worker deletes `click_events` in batches of 5,000 with 100ms sleep between batches. Consumer never blocked. |
| **N3** | Medium | Batch clicks endpoint scans ALL events | **Fixed.** Added `link_click_totals` table maintained atomically by Kafka consumer on each `click_events` INSERT. Batch endpoint queries this table (sub-millisecond). Only `total_clicks` on listing; `unique_clicks` on detail views via raw query. |
| **N4** | High | Lifecycle event ordering across topics | **Fixed.** Merged `link.created`, `link.binned`, `link.restored`, `link.purged` into single `link.lifecycle` topic (3 partitions, keyed by `code`). Consumer dispatches by `event_type` field. Strict per-code ordering guaranteed. |
| **N5** | Medium | Empty bin — no limit, no progress | **Fixed.** Added `limit` query parameter (default 100, max 500) and `remaining_count` in response. Frontend loops until `remaining_count = 0`. Each request is bounded and idempotent. |
| **N6** | Medium | Auto-purge job duplicate processing | **Fixed.** `SELECT ... FOR UPDATE SKIP LOCKED` in auto-purge query. Each instance processes a different batch. |
| **N7** | Low | PATCH 503 on Redis down — undocumented | **Fixed.** Added 503 to PATCH status code table: "Redis unavailable — cannot validate max_clicks constraint. Retry later." |
| **N8** | Low | Internal bootstrap endpoint no auth | **Fixed.** `X-Internal-Secret` header required. Shared secret via env var `INTERNAL_SHARED_SECRET`. Traefik blocks `/internal/*` as defense-in-depth. |
| **N9** | Low | Redis counter key accumulation | **Documented.** Added memory planning note: ~108 bytes/key, set `maxmemory` to 2–4 GB, monitor `redis_memory_used_bytes`, alert at 75%. Purged links already clean up counters. |
| **N10** | Low | JWT forwarding edge cases in sync fallback | **Fixed.** Documented: both services must share Keycloak audience config. analytics-service propagates 401 (not 403) when link-service returns 401 during fallback. |
| **N11** | Low | Outbox has no max-retry / dead-letter | **Fixed.** Added `retry_count INTEGER DEFAULT 0` and `last_error TEXT` to outbox table. Poller filters `retry_count < 10`. On publish failure: increment + record error. Alert on permanently-failed events (`retry_count >= 10`). |

### Round 3 Review Verification (04-design-review-3.md / final)

| ID | Priority | Finding | Type | Resolution |
|---|---|---|---|---|
| **E1** | Medium | PATCH long_url to existing URL → unhandled `UniqueConstraintViolation` → 500 | Bug | **Fixed.** PATCH side effects step 2 now catches `UniqueConstraintViolation` on `idx_links_dedup` and returns 409 with `existing_code`. 409 status code description expanded to cover both max_clicks and dedup conflicts. |
| **E2** | Low | Purge queue worker no `FOR UPDATE SKIP LOCKED` | Efficiency | **Fixed.** Added `FOR UPDATE SKIP LOCKED` to purge queue SELECT, consistent with outbox poller and auto-purge job. |
| **E3** | Low-Med | redirect-service PostgreSQL connection pool sizing undocumented | Doc gap | **Fixed.** Documented `MaxOpenConns=50`, `MaxIdleConns=10`, `ConnMaxLifetime=5m`. 503 on pool exhaustion under Tier 2 degradation. |
| **E4** | Low | Rate limit check missing from POST internal flow | Doc gap | **Fixed.** Added step 0: `Redis INCR ratelimit:create:{user_id}`, threshold 20/min, best-effort on Redis failure. |
| **E5** | Low | Late click events for purged codes create orphaned rows | Accepted edge case | **Accepted.** Documented. Orphaned rows are invisible (analytics checks `link_owners` first). Periodic sweep available if storage is a concern. |
| **E6** | Low | Kafka consumer DLQ trigger conditions not specified | Doc gap | **Fixed.** Documented DLQ/retry policy: deserialization failure → DLQ immediately; database error → retry 3x exponential backoff (1s, 5s, 25s); after 3 retries → DLQ; alert on DLQ lag > 0. |
| **E7** | Low | Empty bin SELECT lock release → duplicate events | Accepted edge case | **Accepted.** Documented. All downstream consumers are idempotent. Frontend should debounce. |
