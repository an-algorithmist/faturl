# FatURL — Design Review & Bottleneck Analysis (Step 3)

> Deep analysis of the Step 2 API & Database Design.
> Identifies bottlenecks, proposes mitigations with tradeoffs, addresses all flags, and replaces the ID generation strategy with a Snowflake-based approach suitable for single-machine now and multi-machine later.

---

## Table of Contents

1. [Questions Before Assumptions](#1-questions-before-assumptions)
2. [Bottleneck Analysis — redirect-service](#2-bottleneck-analysis--redirect-service)
3. [Bottleneck Analysis — link-service](#3-bottleneck-analysis--link-service)
4. [Bottleneck Analysis — analytics-service](#4-bottleneck-analysis--analytics-service)
5. [Bottleneck Analysis — Infrastructure & Cross-Cutting](#5-bottleneck-analysis--infrastructure--cross-cutting)
6. [Flag Mitigations](#6-flag-mitigations)
7. [Snowflake ID Generation — Revised Link Creation Flow](#7-snowflake-id-generation--revised-link-creation-flow)
8. [Summary of All Findings](#8-summary-of-all-findings)

---

## 1. Questions Before Assumptions

These are genuine ambiguities in the current design that affect architectural decisions. They are not rhetorical — each needs a concrete answer before implementation.

### Q1 — Scale definition: "millions" of what?

The product analysis says "assume million." Is that:
- (a) Millions of **total stored links** over the system's lifetime?
- (b) Millions of **new links created per month**?
- (c) Millions of **redirect requests per day**?

This drives: Redis cluster vs single instance, Kafka partition count, PostgreSQL sharding timeline, and whether the single-machine Snowflake's 1,024/sec throughput is sufficient.

**Impact if (a):** Everything in the current design is fine. A single PostgreSQL, single Redis, single Kafka broker handles this trivially.
**Impact if (c):** Millions of redirects/day ≈ ~12 redirects/sec average, ~120/sec peak. Still comfortable for one Redis instance, but Kafka consumer throughput for analytics ingestion needs attention.

### Q2 — Password-protected link UX is broken as designed

When a visitor types `faturl.local/aB3xYz9k` directly in their browser and the link is password-protected, the redirect-service returns:

```
HTTP 401 Unauthorized
Content-Type: application/json
{ "error": "password_required", "challenge_url": "/unlock/aB3xYz9k" }
```

**Problem:** The browser renders raw JSON. There is no HTML page, no form, nothing interactive. The SPA is not involved in this flow — the browser navigated directly to the short URL, which routes to the redirect-service (not the frontend).

The `challenge_url: "/unlock/aB3xYz9k"` points to `POST /unlock/{code}`, but there's no corresponding `GET /unlock/{code}` route to render a form. The gateway routing table has no entry for `GET /unlock/*` going to the frontend.

**Options:**

| Option | Description | Tradeoff |
|---|---|---|
| **A — Redirect to SPA** | redirect-service returns `302 Location: /app/unlock/aB3xYz9k`. The gateway routes `/app/*` to the frontend. The SPA renders the password form and calls `POST /unlock/{code}`. | Adds an extra redirect hop. Requires the SPA to handle `/app/unlock/:code` client-side route. Cleanest separation of concerns. |
| **B — Serve HTML from redirect-service** | redirect-service returns a minimal HTML page with an inline password form that POSTs to `/unlock/{code}`. | Violates the "pure API" principle. The Go service now serves HTML. But eliminates the extra redirect hop. |
| **C — Gateway rewrite** | The gateway intercepts the 401 from redirect-service and rewrites it to a 302 to the frontend's unlock page. | Puts application logic in the gateway layer. Harder to test and debug. |

**Recommendation:** Option A. It preserves service boundaries and keeps redirect-service as a pure API.

**This is not a minor UX issue — it's a broken flow that will fail for every password-protected link.**

### Q3 — Dedup behavior after destination edit

Current dedup logic: `SELECT * FROM links WHERE user_id = :uid AND long_url_hash = :hash AND deleted_at IS NULL`.

Scenario:
1. User shortens `https://A.com` → gets code `Xyz12345`, long_url_hash = SHA-256("https://A.com")
2. User edits `Xyz12345` destination to `https://B.com` → long_url_hash updated to SHA-256("https://B.com")
3. User shortens `https://A.com` again → dedup finds nothing (old hash is gone) → **new code created**

Is this the intended behavior? The user now has two codes, one pointing to `https://B.com` (the edited one) and one pointing to `https://A.com` (the new one). The original short URL for `https://A.com` was "freed" by the edit.

If the intent is "each URL always maps to one code per user," then editing the destination should be treated as creating a new link (with the old code) rather than updating the dedup entry.

**This needs a product decision. No architectural change needed — just clarify the requirement.**

### Q4 — max_clicks mutation race

If a user sets `max_clicks = 200` via PATCH but the link already has 500 clicks, the link is immediately expired (500 > 200 → 410 on next redirect). Is this intended? Or should the PATCH validate that `max_clicks >= current_click_count` and reject if not?

**Impact:** If intended, no change needed. If not, add a validation check in the PATCH handler that reads the current click count from Redis and rejects if `new_max_clicks < current_count`.

**Tradeoff of adding validation:** Requires a Redis read during PATCH (extra round-trip). TOCTOU race is possible but the consequence is minor (link expires slightly earlier than expected).

### Q5 — Continuous aggregate real-time gap

The continuous aggregate policies have offsets:
- Hourly: `end_offset = 1 hour` → the most recent 1 hour is NOT materialized
- Daily: `end_offset = 1 day` → the most recent day is NOT materialized

When the analytics-service queries `clicks_daily` for "last 30 days," the most recent day's data is missing from the aggregate. The service must UNION the aggregate data with a real-time query on raw `click_events` for the unmaterialized window.

**Is this accounted for in the analytics-service's query layer? It's not mentioned in the design.** If omitted, dashboard charts will show a mysterious dip at the right edge.

### Q6 — Who owns click_count in the link listing?

The `GET /api/v1/links` response includes `click_count` which is read from Redis `clicks:{code}`. But `click_count` is NOT a column in any PostgreSQL table. If Redis is unavailable or the key was evicted, the link listing shows `click_count: 0` for links that may have thousands of real clicks.

Should there be a fallback? Options:
- (a) Accept 0 as fallback (document the limitation)
- (b) Periodically persist click_count to the `links` table for fallback
- (c) Query analytics-service TimescaleDB for the count as fallback

**Tradeoff:** (b) adds a periodic job and a column to links. (c) adds cross-service coupling. (a) is honest but may confuse users.

---

## 2. Bottleneck Analysis — redirect-service

### B-R1: Cache stampede on popular links

**Problem:** When a popular link's Redis cache entry expires (86400s TTL), all concurrent requests for that code simultaneously miss cache and hit PostgreSQL. If the link gets 100 req/s, that's 100 identical DB queries in the same instant.

**Severity:** High for popular links, negligible for long-tail.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Singleflight** (recommended) | Go's `sync/singleflight` package — only one goroutine fetches from DB, all others wait and share the result. | Adds ~1ms latency for waiting goroutines (they block until the fetcher returns). Minimal code change. |
| **Probabilistic Early Expiration (PER)** | Each request has a small random chance of refreshing the cache before TTL expires. The hotter the key, the more likely it auto-refreshes. | Doesn't eliminate stampede entirely; adds randomness. More complex to tune. |
| **Mutex-based refresh** | A distributed lock (Redis `SET NX EX`) ensures only one request refreshes on miss. Others serve stale data or wait. | Requires a separate lock key per code. Adds Redis round-trip. Risk of lock expiry issues. |

**Recommendation:** Singleflight. It's native to Go, proven, and requires no external coordination.

### B-R2: Redis INCR on the critical path

**Problem:** Every successful redirect does `Redis INCR clicks:{code}` synchronously before returning the 302. This is on the hot path. If Redis is slow or unavailable:
- The redirect blocks waiting for INCR
- max_clicks enforcement fails
- The 302 is delayed

**Severity:** Medium. Redis INCR is typically sub-millisecond, but under network issues or Redis memory pressure, it can spike.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Accept (current)** | INCR is fast enough. If Redis is down, the redirect fails anyway (cache lookup failed). | No change. max_clicks enforcement is tightly coupled to Redis uptime. |
| **Decouple count from hot path** | Don't INCR on redirect. Let the analytics-service maintain the authoritative count from click events. Check max_clicks against analytics periodically. | max_clicks becomes **eventually consistent** — a link could get 10–100 extra clicks beyond the limit before enforcement kicks in. |
| **INCR but don't block on check** | Fire INCR as fire-and-forget. Check max_clicks against a locally cached value (refreshed periodically). | Stale check window. Simpler code on hot path. |

**Recommendation:** Accept current design. The INCR-then-check pattern is atomic and sub-millisecond. The coupling to Redis is acceptable because the cache lookup already depends on Redis.

### B-R3: bcrypt on the redirect hot path

**Problem:** `POST /unlock/{code}` calls `bcrypt.Compare()` which is intentionally slow (~100ms with default cost factor). Under distributed brute-force attacks, even with 10 req/s per-IP rate limiting, an attacker with 100 IPs can fire 1000 bcrypt operations/sec, consuming significant CPU.

**Severity:** Medium. Localized to password-protected links. Rate limiting at the gateway helps.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Per-code rate limiting** | In addition to per-IP, limit total unlock attempts per code (e.g., 30/min across all IPs). | Legitimate users blocked if many people share the password simultaneously. |
| **Progressive delay** | After N failed attempts for a code, add artificial delay (e.g., 1s after 5 failures, 5s after 10, lockout after 20). Track in Redis: `unlock_failures:{code}`. | Adds state management. An attacker who knows the code can lock out legitimate users. |
| **Argon2id instead of bcrypt** | Argon2id is memory-hard, making GPU attacks harder. Uses ~64MB per hash operation, limiting concurrent attacks on a single server. | Higher memory usage. Less library support in some Go frameworks. |

**Recommendation:** Per-code rate limiting on top of per-IP. Simple, effective, and doesn't affect legitimate users unless the link goes viral AND is password-protected (unlikely combination).

### B-R4: Kafka producer buffer saturation

**Problem:** The redirect-service produces `link.clicked` events asynchronously. If Kafka is down or slow, the Go Kafka producer's internal buffer fills up. Once full, either:
- The producer blocks (redirect latency spikes)
- Events are silently dropped

The circuit breaker section mentions "log locally for replay" but doesn't specify the mechanism.

**Severity:** Medium. Kafka downtime is temporary; the redirect still succeeds.

**Solution:** Use a local ring buffer (bounded in-memory queue) as a fallback. When the Kafka producer rejects, push to the ring buffer. A background goroutine drains the buffer to Kafka when it recovers. If the buffer overflows (Kafka down for extended period), drop oldest events and increment a `lost_clicks` counter exposed via Prometheus.

**Tradeoff:** Events can be permanently lost if Kafka is down longer than the buffer capacity. Size the buffer for ~5 minutes of peak traffic. Accept that extended Kafka outages (> 5 min) cause analytics gaps but never affect redirects.

---

## 3. Bottleneck Analysis — link-service

### B-L1: Dedup race condition

**Problem:** Two simultaneous `POST /api/v1/links` with the same `long_url` from the same user:

1. Thread A: `SELECT ... WHERE user_id AND long_url_hash` → no match
2. Thread B: `SELECT ... WHERE user_id AND long_url_hash` → no match
3. Thread A: `INSERT INTO links ...` → succeeds
4. Thread B: `INSERT INTO links ...` → unique constraint violation on `idx_links_dedup`

Thread B gets a 500 error unless handled.

**Severity:** Low (race window is tiny) but it WILL happen at scale.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Catch and retry** (recommended) | On `UniqueConstraintViolation`, re-execute the SELECT and return the existing link (200). | Adds a retry code path. Simple and correct. |
| **INSERT ON CONFLICT** | `INSERT INTO links ... ON CONFLICT (user_id, long_url_hash) WHERE deleted_at IS NULL DO NOTHING RETURNING *`. If nothing returned, SELECT. | PostgreSQL-specific syntax. Slightly awkward with partial unique index. |
| **SELECT FOR UPDATE** | Pessimistic locking on the dedup lookup. | Locks rows, reduces concurrency. Overkill for a rare race. |

**Recommendation:** Catch and retry. The constraint was designed as a safety net — use it.

### B-L2: Wasted IDs on creation failure

**Problem (current design):** The Redis `INCRBY id_counter 1` happens BEFORE the INSERT. If the INSERT fails (dedup collision, validation error, DB outage), the ID is consumed but unused. Sequential IDs develop gaps.

**Impact:** With sequential IDs, gaps are information leaks — an attacker can estimate creation volume and failure rates. With the Snowflake approach (Section 7), gaps are natural and leak nothing.

**This bottleneck is eliminated by the Snowflake migration.**

### B-L3: Redis dependency for link creation is a hard SPOF

**Problem (current design):** Every `POST /api/v1/links` requires:
1. Redis INCRBY for ID generation
2. Redis HSET for cache warming
3. Redis SET for click counter initialization
4. Redis INCR for rate limiting

If Redis is down, NO links can be created. Steps 2–4 could be deferred, but step 1 (ID generation) is a hard block.

**Impact:** Redis downtime = complete link creation outage.

**Solution:** The Snowflake ID generator (Section 7) eliminates Redis as a dependency for ID generation. Steps 2–4 can be made best-effort with fallback:
- Cache warming: Skip on Redis failure. The redirect-service will fetch from DB and warm on first access.
- Click counter init: Skip. INCR on a non-existent key in Redis auto-creates it with value 1.
- Rate limiting: Fall back to a local in-memory rate limiter (less precise but functional).

**Tradeoff:** With Redis down, cache is cold (redirect latency increases), rate limiting is per-instance not global (attackers can rotate between instances). But link creation WORKS.

### B-L4: Tag replacement is not atomic

**Problem:** The PATCH handler for tags does:
1. `DELETE FROM link_tags WHERE link_id = :id`
2. `INSERT INTO link_tags (link_id, tag) VALUES ...` for each new tag

If the service crashes between step 1 and step 2, the link loses all tags.

**Severity:** Low (crash between two SQL statements within a transaction is rare if properly wrapped).

**Solution:** Ensure steps 1 and 2 are in the same database transaction (they probably are if Spring's `@Transactional` is used, but it's not explicitly stated).

**No tradeoff — this is just an implementation detail to verify.**

### B-L5: Cache invalidation on PATCH is not atomic with DB write

**Problem:** The PATCH flow:
1. UPDATE links SET ... (DB write)
2. Redis DEL link:{code} (cache evict)
3. Redis HSET link:{code} ... (cache warm)

If the service crashes after step 1 but before step 2, the Redis cache contains stale data until TTL expires (up to 24 hours). A visitor hitting the link may see old destination, old password, or the link may appear active when it was disabled.

**Severity:** Medium. A disabled link continuing to redirect is a security concern.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Lower cache TTL** | Reduce from 24h to 1h. Staleness window shrinks from 24h to 1h. | More cache misses, more DB load on cold path. |
| **Transactional Outbox** | Write cache-invalidation intent to an outbox table in the same DB transaction. A poller picks it up and evicts the cache. | Guaranteed delivery but adds complexity, a poller, and ~seconds of delay. |
| **Accept + TTL reduction** (recommended) | Accept the crash risk (extremely rare) and reduce TTL to 4–6 hours as a compromise. | Small increase in cache miss rate. Acceptable staleness window for a rare failure. |

**Recommendation:** Reduce TTL to 4–6 hours and accept the rare crash scenario. If the product requires instant propagation of disable/enable, add a retry mechanism for the Redis eviction.

### B-L6: No circuit breaker for Kafka produces

**Problem:** The circuit breaker section in Step 2 covers redirect-service → Kafka, but NOT link-service → Kafka. If Kafka is down when a link is created/updated/deleted, the domain events (`link.created`, `link.updated`, `link.deleted`) are lost.

**Impact:**
- Lost `link.created` → analytics-service never learns about the link → ownership missing → user gets 403 on analytics queries
- Lost `link.deleted` → analytics-service keeps stale ownership → no cleanup

**Severity:** High. Lost `link.created` events break the analytics authorization flow permanently (until Flag 8.7's bootstrap mechanism is built).

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Transactional Outbox** (recommended) | Write events to an `outbox` table in the same PostgreSQL transaction as the link CRUD. A background job polls the outbox and publishes to Kafka. Delete outbox entry after confirmed publish. | Adds a table, a polling job, and ~100ms–1s event delivery delay. Guaranteed exactly-once publish (at-least-once to Kafka, dedup on consumer). |
| **In-memory retry queue** | Buffer failed events in memory, retry with exponential backoff. | Events lost on service restart. Not durable. |
| **Log to file + replay** | Write events to a local file on Kafka failure. Replay on Kafka recovery. | Requires manual or automated replay tooling. |

**Recommendation:** Transactional Outbox. The link lifecycle events are low-volume (link CRUD, not clicks), so the polling overhead is negligible. This is a well-established pattern for exactly this problem.

---

## 4. Bottleneck Analysis — analytics-service

### B-A1: click_events schema has no event_id column

**Problem:** The Kafka `link.clicked` event has an `event_id` field for deduplication (at-least-once delivery). The consumer processing says "Deduplicate by event_id (idempotent insert)." But the `click_events` TimescaleDB table has NO `event_id` column and NO unique constraint on it.

Without an event_id column, event deduplication is impossible. Duplicate events will be inserted on Kafka redelivery, inflating analytics counts.

**Severity:** High. This is a schema bug.

**Fix:** Add `event_id UUID NOT NULL` to `click_events` and a unique index:
```sql
ALTER TABLE click_events ADD COLUMN event_id UUID NOT NULL;
CREATE UNIQUE INDEX idx_click_events_dedup ON click_events (event_id, clicked_at);
```
Note: TimescaleDB requires the partitioning column (`clicked_at`) in any unique index.

**Tradeoff of the unique index:** Every INSERT incurs an index lookup. At high click volume, this adds write latency. If dedup is rare (well-behaved Kafka), the overhead is wasted 99.9% of the time.

**Alternative:** Use `INSERT ... ON CONFLICT (event_id, clicked_at) DO NOTHING` for idempotent inserts with no application-level dedup check.

### B-A2: Dimension queries hit raw click_events

**Problem:** The continuous aggregates (`clicks_hourly`, `clicks_daily`, `clicks_monthly`) only aggregate `total_clicks`, `unique_clicks`, and `unique_countries`. They do NOT cover:
- Top referrers (summary endpoint)
- Top countries with city breakdown (locations endpoint)
- Device/browser/OS breakdown (devices endpoint)
- UTM campaign breakdown (utm endpoint)

All dimension breakdowns query the raw `click_events` hypertable directly. For a link with millions of clicks over a 30-day range, these queries scan millions of rows.

**Severity:** Medium-High at scale. Fine for thousands of clicks, slow for millions per link.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Additional continuous aggregates** | Create aggregates for `(code, referrer, bucket)`, `(code, country, city, bucket)`, `(code, device_type, browser, os, bucket)`, `(code, utm_source, utm_medium, utm_campaign, bucket)`. | 4+ extra materialized views. More storage. More materialization CPU. Schema complexity. |
| **Application-level caching** | Cache aggregated dimension results in Redis with short TTL (5–15 min). Serve from cache for repeated dashboard views. | Stale data for up to TTL duration. Extra Redis memory. Simple to implement. |
| **Accept for now, optimize later** | At the current scale (millions of links, not billions of clicks per link), raw queries with proper indexing are fast enough. | Requires monitoring. When a query exceeds 500ms, add the aggregate. |

**Recommendation:** Start with application-level caching (Redis, 10-min TTL) for the dashboard queries. Add continuous aggregates when monitoring shows query latency exceeding 500ms for any endpoint.

### B-A3: Continuous aggregate real-time gap

**Problem (expanding on Q5):** The `clicks_hourly` aggregate has `end_offset = 1 hour`, meaning the most recent hour is NOT materialized. The analytics-service queries for "last 30 days" must merge:
- Materialized data: bucket >= (now - 30d) AND bucket < (now - 1h)
- Real-time data: `SELECT ... FROM click_events WHERE clicked_at >= (now - 1h)`

If this UNION is not implemented, the dashboard shows a dip or missing data for the most recent hour.

**Severity:** Medium. Users will notice the dip and think it's a bug.

**Solution:** The analytics-service query layer must implement a "real-time stitching" pattern:
```sql
-- Materialized portion
SELECT bucket, total_clicks, unique_clicks FROM clicks_hourly
WHERE code = :code AND bucket >= :from AND bucket < (now() - interval '1 hour')
UNION ALL
-- Real-time portion for the unmaterialized window
SELECT time_bucket('1 hour', clicked_at) AS bucket,
       COUNT(*) AS total_clicks,
       COUNT(DISTINCT visitor_hash) AS unique_clicks
FROM click_events
WHERE code = :code AND clicked_at >= (now() - interval '1 hour')
GROUP BY 1
ORDER BY bucket;
```

**Tradeoff:** Every query touches both the aggregate (fast) and raw data (slower for the recent window). The recent window is small (1 hour of data), so this is acceptably fast.

### B-A4: Eventual consistency of link_owners

**Problem:** `link_owners` is populated by consuming `link.created` events from Kafka. There's a delay (milliseconds to seconds) between when link-service creates a link and when analytics-service inserts the ownership record.

If a user creates a link and immediately navigates to the analytics dashboard, the analytics-service returns 403 ("User does not own this link") because the `link_owners` entry doesn't exist yet.

**Severity:** Low. The window is tiny (< 1 second typically). But it's a jarring UX.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Accept (with frontend retry)** | The frontend retries the analytics request after a short delay if it gets 403 on a just-created link. | Slightly degraded UX. Frontend complexity. |
| **Sync fallback** | On 403, analytics-service calls link-service's `GET /api/v1/links/{code}` to verify ownership in real-time. If 200, insert into `link_owners` and proceed. | Adds sync coupling. Extra network call. But only on 403, which is rare after initial creation. |
| **Return empty analytics** | If code not in `link_owners`, check if the link exists (via link-service or a shared lookup) and return empty analytics instead of 403. | Requires ownership verification somehow. |

**Recommendation:** Sync fallback on 403. It self-heals, only fires on the rare race, and ensures the user never sees a spurious 403.

### B-A5: visitor_hash uniqueness approximation

**Problem:** `visitor_hash = SHA-256(ip + user_agent)`. Users behind the same NAT with the same browser/OS get the same hash → unique click counts are underestimated.

Corporate networks, university campuses, and mobile carriers NAT thousands of users. This could significantly undercount unique visitors for popular links shared in these environments.

**Severity:** Low-Medium. It's a known limitation of server-side analytics. Acceptable for an MVP.

**No solution that doesn't involve client-side tracking (cookies, fingerprinting), which is a separate product decision with privacy implications.**

---

## 5. Bottleneck Analysis — Infrastructure & Cross-Cutting

### B-I1: Redis is a multi-role SPOF

**Problem:** Redis serves 5 distinct roles:
1. Redirect cache (hot path performance)
2. Click counters (max_clicks enforcement)
3. ID generation (link creation) — **eliminated by Snowflake**
4. Rate limiting (brute-force protection)
5. Cache warming (link-service writes)

If Redis goes down, roles 1–4 fail simultaneously. The redirect-service falls to the DB cold path (slow), click counting stops, and rate limiting is gone.

**Solutions:**

| Solution | How | Tradeoff |
|---|---|---|
| **Redis with AOF persistence** | Survive process restart with data intact. | Doesn't help with host failure. Slight write latency (1ms with `appendfsync everysec`). |
| **Redis Sentinel** | Master-replica with automatic failover. 3 nodes minimum (1 master, 1 replica, 1 sentinel). | 3x resource usage. Adds operational complexity. Failover takes 5–30 seconds. |
| **Separate Redis instances by role** | One instance for cache (evictable), one for counters (persistent). | 2x instances. Simpler failure isolation — cache loss doesn't lose counters. |
| **Accept for local dev** | Single Redis with AOF. Plan Sentinel for production. | Risk acknowledged. |

**Recommendation:** For local dev, single Redis with AOF. For production, separate Redis instances: one for cache (volatile, `allkeys-lru`) and one for counters + rate limiting (persistent, AOF). This matches the note in Step 2 about "separate Redis logical database" but physical separation is stronger.

### B-I2: Single Kafka broker with replication factor 1

**Problem:** If the Kafka broker dies, ALL event streams are unavailable. link.clicked events queue in redirect-service's buffer (if implemented), but link lifecycle events from link-service have no buffer (see B-L6).

Even with the Transactional Outbox pattern for link-service, the events stack up in the outbox table until Kafka recovers. This is safe (events aren't lost), but analytics ingestion halts entirely.

**Severity:** Medium. Acceptable for local dev. Unacceptable for production.

**Recommendation:** For local dev, accept single broker. For production, 3-broker cluster with replication factor 2. This is a straightforward infrastructure change with no application code changes.

### B-I3: No request correlation across services

**Problem:** The monitoring section mentions "correlation ID / X-Request-Id" but it's not implemented in any API contract. No endpoint accepts or emits a correlation ID. The Kafka event payloads don't include it. Debugging a redirect that led to a click event that led to an analytics query is impossible.

**Solution:** Add `X-Request-Id` to:
1. Traefik: generate if not present, forward to backend
2. redirect-service: include in `link.clicked` Kafka event
3. link-service: include in all Kafka events
4. analytics-service: store in `click_events` table

**Tradeoff:** Extra field in every event and DB row. Negligible storage overhead. Significant debugging improvement.

### B-I4: No graceful degradation strategy

**Problem:** The circuit breakers cover individual call failures, but there's no system-level degradation strategy. What happens when:
- Redis is down AND PostgreSQL is down? The redirect-service returns 503 for everything.
- Kafka is down for > 7 days? Events expire from the outbox or buffer.
- TimescaleDB is down? Analytics queries fail, but should the dashboard show a "data temporarily unavailable" message or a hard error?

**Recommendation:** Define degradation tiers:
- **Tier 0 (healthy):** All systems operational.
- **Tier 1 (degraded analytics):** Kafka or TimescaleDB down. Redirects work, analytics dashboard shows "data delayed" banner.
- **Tier 2 (degraded redirect):** Redis down. Redirects work via DB cold path (slower). Click counts stale. Show ops alert.
- **Tier 3 (partial outage):** PostgreSQL down. Cached redirects work, uncached 503. Link CRUD offline. Dashboard shows maintenance message.
- **Tier 4 (full outage):** Everything down. Static maintenance page from Traefik.

**Tradeoff:** Defining and implementing degradation tiers adds frontend and backend complexity. But it transforms uncontrolled failures into predictable user experiences.

### B-I5: No database migration strategy

**Problem:** The PostgreSQL and TimescaleDB schemas are defined as CREATE TABLE DDL, but there's no migration tooling, versioning, or rollback strategy. When the schema changes (and it will — see B-A1 for the missing event_id column), how are migrations applied?

**Recommendation:**
- link-service: Use Flyway (standard for Spring Boot). Migrations in `src/main/resources/db/migration/`.
- analytics-service: Use Flyway with TimescaleDB-compatible migrations.
- redirect-service: No owned schema, no migration needed.

**Tradeoff:** Adds a dependency and initial setup cost. Eliminates "works on my machine" schema drift and enables safe rollbacks.

---

## 6. Flag Mitigations

### Flag 8.1 — `link.updated` topic has no consumer

**Current decision:** Produce but accept no consumer.

**Analysis:** This is fine. The topic serves as an audit log in Kafka (7-day retention). The cache invalidation via direct Redis writes from link-service is faster and simpler than event-driven invalidation.

**Mitigation:** No change needed now. When observability tooling is added, consume `link.updated` for an audit/change-log table. This gives you a history of every link modification.

**Tradeoff of adding a consumer later:** Additional TimescaleDB storage for the audit log. Marginal consumer resource usage.

### Flag 8.2 — Redis `clicks:{code}` counter durability

**Current decision:** Rely on Redis AOF for local dev. Flag for production hardening.

**Mitigation (layered approach):**

1. **Layer 1 — Redis AOF (`appendfsync everysec`):** Survives Redis process restart. Max data loss: ~1 second of clicks.
2. **Layer 2 — Periodic checkpoint to PostgreSQL:** A scheduled job in link-service (or a dedicated worker) reads the Redis click counter and writes it to a `click_checkpoint` column in the `links` table every N minutes.
3. **Layer 3 — Warm from checkpoint on Redis restart:** On startup, link-service reads all `click_checkpoint` values and writes them to Redis `clicks:{code}` keys. New keys are only set if absent (don't overwrite a counter that's already been INCR'd by redirect-service).

**Recovery sequence on Redis crash:**
```
1. Redis restarts (AOF restores most data)
2. For any clicks:{code} keys that were lost:
   - redirect-service INCR on a missing key → Redis auto-creates with value 1
   - This undercounts until link-service's checkpoint warmup runs
3. link-service warmup: for each link, SET clicks:{code} checkpoint_value NX
   - NX ensures we don't overwrite a counter that's already been incremented
   - The counter may be slightly behind (misses between last checkpoint and crash)
```

**Max inaccuracy:** `checkpoint_interval + 1 second of AOF lag` worth of clicks. With a 5-minute checkpoint, max undershoot is ~5 minutes of clicks.

**Tradeoff:** Adds a column, a scheduled job, and startup logic. Significantly improves counter durability. The 5-minute inaccuracy is acceptable for max_clicks enforcement (a link with max_clicks=1000 might get 1005 clicks instead of exactly 1000).

### Flag 8.3 — Analytics overview endpoint omitted

**Current decision:** Omitted. Frontend computes from link list.

**Analysis:** The frontend approach works but is wasteful. To compute "total clicks across all links," the frontend must:
1. Fetch ALL links (`GET /api/v1/links?size=100&status=all`) — may need multiple pages
2. Sum `click_count` client-side

For a user with 5,000 links, this is 50 API calls just to show a dashboard header metric.

**Mitigation:** Add a lightweight overview endpoint later:
```
GET /api/v1/analytics/overview
→ { total_links, total_clicks, top_links: [{code, clicks}] }
```

This queries `link_owners` (count of links) and `clicks_daily` (sum of clicks grouped by code) in a single DB query.

**Tradeoff:** One more endpoint to maintain. But eliminates 50 API calls for a single dashboard render.

### Flag 8.4 — redirect-service reads link-service's PostgreSQL directly

**Current decision:** Accept shared-DB read. Decouple later.

**Analysis:** This is the right call for local dev. The coupling is manageable because:
- redirect-service only reads the `links` table (no writes, no joins)
- The query is a single `SELECT ... WHERE code = ? AND deleted_at IS NULL`
- Schema changes to the `links` table need coordination between two teams

**Mitigation for production:**

| Approach | When to adopt | Tradeoff |
|---|---|---|
| **Read-only DB user** | Now | Create a PostgreSQL user with SELECT-only permissions on the `links` table. Prevents accidental writes. Zero code change. |
| **PostgreSQL read replica** | At scale | redirect-service reads from a replica, link-service writes to primary. Isolates read/write workloads. Adds replica lag (ms). |
| **CQRS with own store** | At Kubernetes migration | redirect-service maintains its own view (Redis or local DB) populated by consuming `link.created/updated/deleted` from Kafka. Full decoupling. Adds eventual consistency for cache-miss path. |

**Recommendation:** Add the read-only DB user immediately. It's zero-cost and prevents accidents. Plan CQRS for the Kubernetes migration.

### Flag 8.5 — UTM extraction location

**Current decision:** Extract in redirect-service.

**Analysis:** This is correct. The redirect-service already has the `long_url` in memory (fetched from cache or DB). URL parsing in Go is ~microseconds. Extracting in the analytics-service would require either:
- (a) Including `long_url` in every `link.clicked` event (adds ~200 bytes per event × millions of events = non-trivial bandwidth)
- (b) Analytics-service fetching `long_url` from link-service or its DB on every event (adds coupling and latency)

**Mitigation:** No change needed. Document the decision for future contributors.

**One nuance:** UTM params are in the DESTINATION URL, not the short URL. If the user edits the destination URL, the UTM params change. But click events capture the UTMs at the time of click, which is correct (they reflect what campaign the visitor came from at that point in time).

### Flag 8.6 — link.deleted analytics handling

**Current decision:** Retain raw events, delete ownership.

**Analysis:** Retaining raw events is the safer default. Deleting data is irreversible.

**Mitigation for future compliance (GDPR, etc.):**
1. Add a `retention_status` column to `click_events` (enum: `active`, `pending_purge`, `purged`). Default: `active`.
2. When `link.deleted` is consumed, SET `retention_status = 'pending_purge'` WHERE code = :code.
3. A scheduled job purges rows with `retention_status = 'pending_purge'` older than a configurable retention period (e.g., 90 days).
4. Query filters include `WHERE retention_status = 'active'` (or omit it for admin/audit queries).

**Tradeoff:** Extra column, query filter overhead, scheduled job. Only implement when compliance requirements are defined.

**For now:** Retain everything. Delete from `link_owners`. Ship it.

### Flag 8.7 — Analytics DB bootstrap on fresh deployment

**Current decision:** Deferred to production hardening.

**Mitigation:**

Add an internal (non-public) bootstrap endpoint to link-service:

```
GET /internal/links/owners (paginated)
Response: [{ code, user_id, created_at }, ...]
```

Analytics-service bootstrap logic:
```
1. On startup, check: SELECT COUNT(*) FROM link_owners
2. If 0 AND the Kafka consumer's committed offset for `link.created` is at end:
   - Call GET /internal/links/owners?page=1&size=1000 (paginated)
   - INSERT INTO link_owners on conflict do nothing
   - Continue until all pages consumed
3. Resume normal Kafka consumption
```

**Tradeoff:** Adds an internal endpoint (must NOT be exposed via API gateway). Adds startup delay on first bootstrap. Creates a momentary coupling between services. But it's a one-time self-healing operation.

**Security:** The `/internal/*` routes must be blocked at the Traefik gateway. Only inter-service communication (Docker network) should reach them.

---

## 7. Snowflake ID Generation — Revised Link Creation Flow

### Why Replace Redis INCRBY?

The current approach — `Redis INCRBY id_counter 1 → Base62(result)` — has these problems:

| Problem | Impact |
|---|---|
| **Redis SPOF for writes** | If Redis is down, no links can be created (B-L3). |
| **Sequential IDs are predictable** | An attacker can enumerate short codes by incrementing. All codes from `00000001` to `0000ZZZZ` are trivially guessable. |
| **No multi-machine support** | A single Redis key works for one service instance. Multiple instances contend on the same key. Redis is fast, but it becomes a serialization bottleneck at high concurrency. |
| **Counter loss on Redis failure** | If the counter is lost, newly generated IDs may collide with existing codes in PostgreSQL. AOF mitigates but doesn't eliminate. |
| **ID gaps leak information** | Missing sequential IDs reveal failed creation attempts. |

### Snowflake Design for 8-Character Base62

**Constraint:** The short code must be exactly 8 Base62 characters (a–z, A–Z, 0–9).

```
62^8 = 218,340,105,584,896 possible codes
2^47 = 140,737,488,355,328 < 62^8 < 2^48 = 281,474,976,710,656
```

We can safely use **47 bits** — every 47-bit value encodes to at most 8 Base62 characters (zero-padded).

### Bit Layout (47 bits)

```
┌──────────────────────────────────────────────────┐
│ Timestamp (32 bits) │ Machine (5 bits) │ Seq (10) │
│ seconds since epoch │   0..31          │ 0..1023  │
└──────────────────────────────────────────────────┘
  MSB                                           LSB
```

| Field | Bits | Range | Purpose |
|---|---|---|---|
| **Timestamp** | 32 | 0 – 4,294,967,295 | Seconds since custom epoch (2026-01-01T00:00:00Z). Covers **~136 years** until 2162. |
| **Machine ID** | 5 | 0 – 31 | Unique per link-service instance. Single machine now → `machine_id = 0`. Up to **32 machines** in the future. |
| **Sequence** | 10 | 0 – 1,023 | Per-second counter. Resets each second. **1,024 IDs per second per machine.** |

### Throughput

| Config | Machines | Total throughput |
|---|---|---|
| Local dev (now) | 1 | 1,024 links/sec |
| Small production | 4 | 4,096 links/sec |
| Full scale | 32 | 32,768 links/sec |

For a URL shortener creating "millions" of links, 1,024/sec on a single machine is **~88 million links/day**. This is far more than enough.

### Anti-Enumeration: Bit Shuffle

Raw Snowflake IDs are time-ordered — codes generated close in time have similar Base62 prefixes, making them guessable. To fix this, apply a **reversible bit permutation** (shuffle) before Base62 encoding.

**Method:** XOR the 47-bit Snowflake ID with a fixed 47-bit secret key, then apply a deterministic bit permutation (reorder the bits according to a fixed permutation table).

```
snowflake_id        = generate_snowflake()          // e.g., 0x1A2B3C4D5E6
shuffled_id         = permute_bits(snowflake_id ^ SECRET_KEY)
code                = base62_encode(shuffled_id, pad_to=8)
```

**Properties:**
- **Bijective (1-to-1):** No two Snowflake IDs produce the same shuffled ID. Zero collision risk.
- **Reversible:** Given a code, you can recover the original Snowflake ID (useful for debugging: extract timestamp, machine ID, sequence).
- **Non-sequential:** Adjacent Snowflake IDs produce wildly different codes. An attacker cannot enumerate.

**Tradeoff:** Adds a constant-time XOR + permutation operation (~nanoseconds). Requires the SECRET_KEY to be stored securely. If the key leaks, the codes become predictable again — but the attacker still needs the permutation table.

### Revised Link Creation Flow (replaces Step 2, Section 2, `POST /api/v1/links` internal flow)

```
1.  Validate long_url (well-formed, HTTP/HTTPS scheme)
2.  Compute long_url_hash = SHA-256(long_url)
3.  Query: SELECT * FROM links WHERE user_id = :uid AND long_url_hash = :hash AND deleted_at IS NULL
    ├─ FOUND (and long_url matches) → return existing link (200)
    └─ NOT FOUND → continue
4.  Generate Snowflake ID (in-process, no external call):
    a. current_ts = now_seconds() - CUSTOM_EPOCH_SECONDS   // 32-bit timestamp
    b. if current_ts == last_ts:
         sequence++
         if sequence > 1023: spin-wait until next second, reset sequence = 0
       else:
         sequence = 0
         last_ts = current_ts
    c. raw_id = (current_ts << 15) | (machine_id << 10) | sequence
    d. shuffled_id = permute_bits(raw_id ^ SECRET_KEY)
    e. code = base62_encode(shuffled_id, pad_to=8)
5.  Hash password with bcrypt (if provided)
6.  INSERT INTO links (id, code, long_url, long_url_hash, user_id, ...)
    ├─ SUCCESS → continue
    └─ UNIQUE VIOLATION on code → extremely unlikely (Snowflake guarantees uniqueness
       within machine_id allocation), but retry with next sequence number
    └─ UNIQUE VIOLATION on idx_links_dedup → SELECT again and return existing (200)
7.  Redis HSET link:{code} { long_url, is_active, expires_at, max_clicks, password_hash } EX 86400
    └─ On Redis failure: skip (redirect-service will warm on first access)
8.  Redis SET clicks:{code} 0
    └─ On Redis failure: skip (INCR on missing key auto-creates with value 1)
9.  Kafka produce: link.created event
    └─ On Kafka failure: write to outbox table (Transactional Outbox pattern)
10. Return 201 with link object
```

**Key changes from Step 2:**
- Step 4: Snowflake replaces `Redis INCRBY id_counter 1`. No external dependency.
- Step 6: Added handling for the dedup race condition (B-L1).
- Step 7–8: Redis writes are now **best-effort** with explicit failure handling.
- Step 9: Kafka produce uses the Transactional Outbox pattern on failure (B-L6).

### Machine ID Assignment Strategy

| Phase | Strategy | How |
|---|---|---|
| **Local dev (now)** | Hardcoded `machine_id = 0` in application config (environment variable `SNOWFLAKE_MACHINE_ID=0`). | Simplest. No coordination. |
| **Manual multi-machine** | Each instance gets a unique `machine_id` via environment variable at deployment time. | Requires operator discipline. Risk of accidental duplicate. |
| **Automated (future)** | On startup, acquire a machine ID lease from a coordination service (Redis `SET machine:{id} NX EX 60` with heartbeat, or ZooKeeper/etcd). | Self-managing. Handles instance restarts gracefully. Adds a dependency. |

**Tradeoff:** Manual assignment is simple but error-prone. Automated leasing is robust but adds infrastructure. For < 10 instances, manual is fine.

### Clock Drift Handling

**Problem:** If the system clock moves backward (NTP correction, VM migration), the Snowflake generator could produce duplicate timestamps, leading to ID collisions.

**Solution:** Track `last_timestamp` in the generator. If `current_timestamp < last_timestamp`:
- If drift is small (< 5 seconds): spin-wait until the clock catches up.
- If drift is large (>= 5 seconds): refuse to generate IDs, log an alert, return 503.

**Tradeoff:** Small drifts cause brief pauses (< 5s). Large drifts cause an outage until the clock is fixed. This is safer than generating potentially-duplicate IDs.

### Migration Path from Redis Counter

For an existing deployment with links already created via the Redis counter approach:

1. Existing codes were generated as `Base62(sequential_integer)`, starting from integer 0 or 1
2. New codes are generated as `Base62(shuffled_snowflake)`
3. The Snowflake's first value (at epoch second 0, machine 0, sequence 0) after XOR + permutation will produce a large, seemingly random number
4. The probability of collision with a legacy sequential code is effectively zero (legacy codes occupy the low end of the integer space; Snowflake codes are scattered across the full 47-bit space)
5. The `UNIQUE (code)` constraint on the `links` table guarantees safety regardless

**No data migration needed.** Old codes continue to work. New codes use Snowflake. The two populations coexist.

### Removing Redis id_counter dependency

After migrating to Snowflake:
- The `id_counter` Redis key is no longer written or read
- Remove the `id_counter` row from the Redis key patterns table
- The `ratelimit:create:{user_id}` key remains (rate limiting still uses Redis)
- link-service's Redis dependency is reduced from "required for creation" to "nice-to-have for cache warming"

---

## 8. Summary of All Findings

### Critical Issues (must fix before implementation)

| ID | Issue | Section |
|---|---|---|
| **C1** | Password-protected link UX is broken — browser gets raw JSON, no HTML form | Q2 |
| **C2** | `click_events` table missing `event_id` column — deduplication impossible | B-A1 |
| **C3** | link-service Kafka produce has no circuit breaker — events lost on Kafka failure | B-L6 |

### High-Priority Improvements

| ID | Issue | Recommendation | Section |
|---|---|---|---|
| **H1** | Redis SPOF for ID generation | Replace with Snowflake (Section 7) | B-L3, §7 |
| **H2** | Cache stampede on popular links | Singleflight pattern in redirect-service | B-R1 |
| **H3** | Dedup race condition | Catch unique violation, retry SELECT | B-L1 |
| **H4** | Continuous aggregate real-time gap | Implement UNION stitching in analytics queries | B-A3 |
| **H5** | Redis click counter durability | AOF + periodic checkpoint to PostgreSQL | Flag 8.2 |
| **H6** | Analytics bootstrap on fresh deployment | Internal /internal/links/owners endpoint | Flag 8.7 |

### Medium-Priority Improvements

| ID | Issue | Recommendation | Section |
|---|---|---|---|
| **M1** | Dimension queries on raw click_events | Application-level caching, then continuous aggregates | B-A2 |
| **M2** | Cache staleness on PATCH failure | Reduce TTL to 4–6 hours | B-L5 |
| **M3** | bcrypt brute-force amplification | Per-code rate limiting | B-R3 |
| **M4** | Kafka producer buffer saturation | Bounded ring buffer with drop-oldest | B-R4 |
| **M5** | link_owners eventual consistency | Sync fallback on 403 | B-A4 |
| **M6** | No request correlation | Add X-Request-Id to all services and events | B-I3 |

### Accepted Tradeoffs (no action needed now)

| ID | What | Why it's acceptable |
|---|---|---|
| **A1** | `link.updated` has no consumer | Cache invalidation via direct Redis writes is simpler and faster (Flag 8.1) |
| **A2** | redirect-service reads link-service's PostgreSQL | Pragmatic for local dev. Add read-only DB user. Plan CQRS for Kubernetes (Flag 8.4) |
| **A3** | UTM extraction in redirect-service | Correct location. Microsecond cost. No change needed (Flag 8.5) |
| **A4** | Deleted link analytics retained | Safe default. Add retention policy when compliance requires (Flag 8.6) |
| **A5** | visitor_hash underestimates uniques behind NAT | Known server-side limitation. Acceptable for MVP (B-A5) |
| **A6** | No analytics overview endpoint | Frontend can compute from link list for now. Add endpoint when it becomes painful (Flag 8.3) |
