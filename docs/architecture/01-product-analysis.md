# FatURL — Product Analysis & Service Design

---

## SECTION 1 — Product Summary

FatURL is a URL shortening platform that converts long URLs into compact, unique 8-character short codes and redirects visitors to the original destination with sub-100ms latency. It targets individual users who need to manage, track, and control their shortened links through features like destination editing, expiration policies, password protection, and a real-time analytics dashboard capturing clicks, geo-location, referrer, and device data. The system separates the high-throughput redirect hot path from analytics ingestion using async event streaming, ensuring redirects are never blocked by tracking. What distinguishes FatURL is its emphasis on link lifecycle management — links can be edited, expired, password-gated, and toggled on/off without changing the short code — combined with a separated OLTP/OLAP storage strategy designed to scale reads independently from analytics workloads.

---

## SECTION 2 — User Roles & Actors

| Role / Actor | Type | Primary Goal |
|---|---|---|
| **Authenticated User** | Human | Create, manage, and monitor short links through the dashboard and API. |
| **Anonymous Visitor** | Human | Click a short link and get redirected to the destination (or see a link preview). |
| **Keycloak (IdP)** | External System | Issue and validate JWT tokens for authenticated users. |
| **Kafka / Message Broker** | Infrastructure Actor | Transport click events asynchronously from the redirect path to the analytics pipeline. |
| **Redis (Counter Service)** | Infrastructure Actor | Reserve ID ranges for distributed short-code generation and serve as the primary redirect cache. |

---

## SECTION 3 — Feature List by Bounded Context

### 3.1 — Link Management Context

| # | Feature | Description | Actor(s) | Trigger | Priority | Produces Events | Consumes Events |
|---|---------|-------------|----------|---------|----------|-----------------|-----------------|
| L1 | **Shorten URL** | Accept a long URL, generate a unique 8-char Base62 short code, store the mapping, and warm the cache. | Authenticated User | User action (API/UI) | **Core** | `link.created` | No |
| L2 | **Deduplicate URL** | If the same long URL already has a short code, return the existing code instead of creating a new one. | Authenticated User | Part of Shorten URL flow | **Core** | No | No |
| L3 | **Edit Destination URL** | Change the long URL a short code points to without altering the short code itself. | Authenticated User | User action (API/UI) | **Core** | `link.updated` | No |
| L4 | **Set Link Expiration** | Attach an expiry policy to a link — either by absolute date or by maximum click count. | Authenticated User | User action (API/UI) | **Core** | `link.updated` | No |
| L5 | **Password-Protect Link** | Require a password before the visitor is redirected to the destination. | Authenticated User | User action (API/UI) | **Core** | `link.updated` | No |
| L6 | **Enable / Disable Link** | Toggle a link's active state without deleting it. Disabled links return 404 on redirect. | Authenticated User | User action (API/UI) | **Core** | `link.updated` | No |
| L7 | **Delete Link (Soft)** | Immediately soft-delete a link (mark inactive in DB), then publish an event for downstream cleanup. | Authenticated User | User action (API/UI) | **Core** | `link.deleted` | No |
| L8 | **List / Search / Filter Links** | Retrieve the user's links with search, filtering, and tag-based organization on the dashboard. | Authenticated User | User action (UI) | **Core** | No | No |
| L9 | **Tag Links** | Assign tags to links for organizational filtering on the dashboard. | Authenticated User | User action (UI) | **Core** | No | No |
| L10 | **Custom Aliases** | Allow user-defined slugs instead of auto-generated codes. | Authenticated User | User action | **Future** | — | — |
| L11 | **Bulk CRUD** | Bulk create, update, delete links via a developer API. | Authenticated User | API call | **Future** | — | — |

### 3.2 — Redirect Context

| # | Feature | Description | Actor(s) | Trigger | Priority | Produces Events | Consumes Events |
|---|---------|-------------|----------|---------|----------|-----------------|-----------------|
| R1 | **Resolve & Redirect** | Look up a short code (cache-first, then DB), validate constraints (active, not expired, not password-gated), and issue an HTTP 302 redirect. | Anonymous Visitor | HTTP GET `/:code` | **Core** | `link.clicked` | No |
| R2 | **Enforce Expiration** | On redirect, check if the link has expired by date or click count. Return 410 Gone if expired. | Anonymous Visitor | Part of redirect flow | **Core** | No | No |
| R3 | **Enforce Password Gate** | If a link is password-protected, return 401 and require password verification before redirecting. | Anonymous Visitor | Part of redirect flow | **Core** | No | No |
| R4 | **Link Preview** | Serve a preview page showing the destination URL before the visitor commits to the redirect. | Anonymous Visitor | User action (preview URL) | **Core** | No | No |
| R5 | **Fire Click Event (Async)** | After redirect, asynchronously publish a click event containing referrer, user-agent, IP, timestamp, UTM params to the message broker. Never block the redirect. | System | Triggered by R1 | **Core** | `link.clicked` | No |
| R6 | **Cache Warming on Miss** | On a Redis cache miss, after fetching from DB, write-back to Redis with TTL. | System | Cache miss during R1 | **Core** | No | No |

### 3.3 — Analytics Context

| # | Feature | Description | Actor(s) | Trigger | Priority | Produces Events | Consumes Events |
|---|---------|-------------|----------|---------|----------|-----------------|-----------------|
| A1 | **Ingest Click Event** | Consume `link.clicked` events from the message broker and persist to the analytics store. | System (Consumer) | Event: `link.clicked` | **Core** | No | `link.clicked` |
| A2 | **Track Total & Unique Clicks** | Aggregate total and unique click counts per link. | System | During ingestion | **Core** | No | `link.clicked` |
| A3 | **Capture Referrer / Device / Browser / OS** | Parse user-agent and referrer from click events and store as dimensions. | System | During ingestion | **Core** | No | `link.clicked` |
| A4 | **Geo-Location Tracking** | Resolve IP address to country and city using a geo-IP database. | System | During ingestion | **Core** | No | `link.clicked` |
| A5 | **Time-Series Click Data** | Store click data bucketed by hour, day, and month for trend visualization. | System | During ingestion | **Core** | No | `link.clicked` |
| A6 | **UTM Parameter Tracking** | Extract and store UTM parameters (source, medium, campaign, etc.) from click events. | System | During ingestion | **Core** | No | `link.clicked` |
| A7 | **Query Analytics Dashboard** | Serve aggregated analytics data (clicks, geo, referrer, time-series) to the frontend dashboard. | Authenticated User | User action (UI) | **Core** | No | No |
| A8 | **Clean Up Deleted Link Analytics** | On receiving a `link.deleted` event, archive or purge analytics data for the deleted link. | System | Event: `link.deleted` | **Core** | No | `link.deleted` |

### 3.4 — Identity Context (External — Keycloak)

| # | Feature | Description | Actor(s) | Trigger | Priority | Produces Events | Consumes Events |
|---|---------|-------------|----------|---------|----------|-----------------|-----------------|
| I1 | **Authenticate User** | User logs in via Keycloak; receives a JWT access token. | Authenticated User | User action (login) | **Core** | No | No |
| I2 | **Validate JWT** | API Gateway or services validate the JWT on every authenticated request. | System | Every authenticated API call | **Core** | No | No |

### 3.5 — Frontend Context

| # | Feature | Description | Actor(s) | Trigger | Priority | Produces Events | Consumes Events |
|---|---------|-------------|----------|---------|----------|-----------------|-----------------|
| F1 | **Shorten URL Form** | UI form to submit a long URL and receive the short URL. | Authenticated User | User action | **Core** | No | No |
| F2 | **One-Click Copy** | Copy the generated short URL to clipboard with a single click. | Authenticated User | User action | **Core** | No | No |
| F3 | **Link Management Dashboard** | Dashboard to view, search, filter, and manage all user links. | Authenticated User | User action | **Core** | No | No |
| F4 | **Analytics Dashboard** | Visualize click analytics — charts, geo maps, referrer breakdowns, time-series graphs. | Authenticated User | User action | **Core** | No | No |
| F5 | **Link Preview Page** | Public page shown to visitors before redirect, displaying the destination URL. | Anonymous Visitor | Navigating to preview URL | **Core** | No | No |
| F6 | **QR Code Generation** | Generate a QR code for any short link. | Authenticated User | User action | **Future** | — | — |
| F7 | **Browser Extension** | Quick-shorten the current page URL from the browser toolbar. | Authenticated User | User action | **Future** | — | — |

---

## SECTION 4 — Service Boundary Map

> Only Core-priority features are represented. Future/Nice-to-have features are excluded.

### 4.1 — `redirect-service`

| Property | Value |
|---|---|
| **Responsibility** | The ultra-low-latency hot path. Resolves short codes to long URLs (cache-first via Redis, fallback to DB read), enforces link constraints (expiry, disabled, password), and fires async `link.clicked` events to Kafka. |
| **Owns data** | No. Reads from the link-service's database (read path only) and Redis cache. |
| **External dependencies** | Redis (cache), link-service DB (read-only fallback), Kafka (event producer). |
| **Communication style** | Request/response (HTTP GET for redirects). Event-producing (async fire-and-forget to Kafka). |
| **Scaling notes** | Stateless. Horizontally scalable. This is the service that must meet < 100ms p99. |

### 4.2 — `link-service`

| Property | Value |
|---|---|
| **Responsibility** | Owns the link lifecycle: create (shorten), read, update (edit destination, set expiry, set password, toggle enabled), and soft-delete links. Manages deduplication logic. Maintains Redis cache consistency (invalidate/update on writes). Handles distributed ID generation via Redis counter ranges + Base62 encoding. |
| **Owns data** | Yes. Primary OLTP database for the `links` table (code, long_url, user_id, created_at, expires_at, max_clicks, password_hash, is_active, is_deleted, tags). |
| **External dependencies** | Redis (cache writes + ID range reservation), Kafka (produces `link.created`, `link.updated`, `link.deleted`). |
| **Communication style** | Request/response (REST API for CRUD). Event-producing (domain events to Kafka). |

### 4.3 — `analytics-service`

| Property | Value |
|---|---|
| **Responsibility** | Consumes `link.clicked` events from Kafka, enriches them (geo-IP lookup, user-agent parsing, UTM extraction), stores in an OLAP-optimized store, and serves aggregated analytics queries to the dashboard. Also consumes `link.deleted` for data cleanup. |
| **Owns data** | Yes. Separate OLAP database/store for click events and aggregations (distinct from the link-service OLTP store). |
| **External dependencies** | Kafka (event consumer), Geo-IP database (MaxMind or similar, bundled). |
| **Communication style** | Event-driven (Kafka consumer). Request/response (REST API for dashboard queries). |

### 4.4 — `api-gateway`

| Property | Value |
|---|---|
| **Responsibility** | Single entry point for all external traffic. Routes requests to the appropriate service, enforces rate limiting per user/IP, validates JWT tokens (delegating to Keycloak's public keys), applies CORS policies. Routes `GET /:code` to redirect-service; all other API calls to link-service or analytics-service. |
| **Owns data** | No. Stateless routing and policy enforcement. |
| **External dependencies** | Keycloak (JWKS endpoint for token validation), all backend services. |
| **Communication style** | Request/response (reverse proxy). |

### 4.5 — `frontend` (Web Application)

| Property | Value |
|---|---|
| **Responsibility** | Single-page application providing the URL shortening form, link management dashboard, analytics dashboard, link preview page, and one-click copy. Authenticates via Keycloak (OIDC/OAuth2 flow). |
| **Owns data** | No. All data comes from link-service and analytics-service APIs. |
| **External dependencies** | api-gateway (all API calls), Keycloak (OIDC login flow). |
| **Communication style** | Request/response (HTTP to API gateway). |

### 4.6 — Keycloak (External Identity Provider)

| Property | Value |
|---|---|
| **Responsibility** | Manages user registration, login, and JWT issuance. Provides JWKS endpoint for token verification. |
| **Owns data** | Yes. User credentials and identity data. |
| **External dependencies** | None within this system. |
| **Communication style** | Request/response (OIDC/OAuth2 protocol). |

### Service Interaction Overview

```
                         ┌─────────────┐
                         │  Keycloak   │
                         │   (IdP)     │
                         └──────┬──────┘
                                │ JWKS / OIDC
                                │
┌──────────┐            ┌───────┴────────┐
│ Frontend │───────────▶│  API Gateway   │
│  (SPA)   │   HTTPS    │  - JWT verify  │
└──────────┘            │  - Rate limit  │
                        │  - CORS        │
                        │  - Routing     │
                        └┬──────┬───────┬┘
                         │      │       │
              ┌──────────┘      │       └──────────┐
              ▼                 ▼                   ▼
     ┌────────────────┐ ┌──────────────┐  ┌────────────────┐
     │redirect-service│ │ link-service │  │analytics-service│
     │  GET /:code    │ │ CRUD links   │  │ Query analytics │
     │  (< 100ms)     │ │ ID generation│  │ Ingest clicks   │
     └───────┬────────┘ └──────┬───────┘  └────────┬───────┘
             │                 │                    │
             │ produce         │ produce            │ consume
             ▼                 ▼                    ▼
          ┌─────────────────────────────────────────────┐
          │                  Kafka                       │
          │  Topics: link.clicked, link.created,         │
          │          link.updated, link.deleted           │
          └─────────────────────────────────────────────┘
             │                 │
             ▼                 ▼
        ┌─────────┐    ┌──────────────┐
        │  Redis   │    │  PostgreSQL  │
        │ (Cache + │    │  (OLTP -     │
        │  ID gen) │    │   links DB)  │
        └─────────┘    └──────────────┘
                                        ┌──────────────┐
                                        │ClickHouse /  │
                                        │ TimescaleDB   │
                                        │ (OLAP -       │
                                        │  analytics)   │
                                        └──────────────┘
```

---

## SECTION 5 — Cross-Cutting Concerns

| Concern | Decision | Justification |
|---|---|---|
| **API Gateway** | **Yes** | Required for routing `GET /:code` to redirect-service vs authenticated API calls to link-service/analytics-service. Also the enforcement point for rate limiting (L1, R1) and CORS (explicitly required). Candidates: Kong, Traefik, or a lightweight custom gateway. |
| **Authentication / Authorization** | **Yes — JWT via Keycloak (OIDC/OAuth2)** | Explicitly required. Keycloak issues JWTs; the API gateway validates them on every authenticated request. The redirect path (`GET /:code`) is unauthenticated and bypasses auth. |
| **Message Broker / Event Bus** | **Yes — Kafka** | Explicitly required for async click tracking (R5, A1). The redirect path must never block on analytics. Also carries `link.created`, `link.updated`, `link.deleted` events for cache invalidation and analytics cleanup. Kafka chosen for its durability ("no data loss on redirects") and throughput characteristics at the stated read-heavy scale. |
| **Service Discovery** | **No (for now)** | With an API gateway fronting a small number of services (3 backend + Keycloak), static configuration or Docker Compose / Kubernetes DNS is sufficient. Not justified until the service count grows. |
| **Distributed Tracing / Observability** | **Yes (lightweight)** | Justified by the need to debug < 100ms p99 redirect latency across redirect-service → Redis → DB. A correlation ID propagated through the gateway is the minimum. Full tracing (Jaeger/Zipkin) is recommended but not blocking for launch. |
| **Rate Limiting / Throttling** | **Yes** | Explicitly marked "Very Important." Rate limit URL creation per user and per IP. Enforced at the API gateway layer. |
| **File / Object Storage** | **No** | No features require file uploads or object storage. |
| **Email / SMS / Push Notifications** | **No** | Not mentioned in any Core feature. |
| **Search Engine** | **No** | Dashboard search/filter (L8) can be served by PostgreSQL full-text search or indexed queries at the stated scale (millions of links). A dedicated search engine is not justified. |
| **Cache Layer** | **Yes — Redis** | Explicitly required. Redis serves dual duty: (1) hot-path cache for `code → long_url` lookups on the redirect path, and (2) distributed counter ranges for ID generation. Critical for meeting < 100ms p99 redirect latency. |
| **CDN** | **No (Future)** | Explicitly deferred. The user plans local deployment first. CDN for static frontend assets can be added when moving to cloud. |

---

## SECTION 6 — Event Catalog

| Event Name | Producer | Consumer(s) | Payload (key fields) | Purpose |
|---|---|---|---|---|
| `link.created` | link-service | (analytics-service for future aggregations) | `code`, `long_url`, `user_id`, `created_at` | Downstream awareness of new links. |
| `link.updated` | link-service | redirect-service (cache invalidation) | `code`, `changed_fields`, `updated_at` | Invalidate/refresh Redis cache when a link's destination, expiry, password, or active state changes. |
| `link.deleted` | link-service | redirect-service (cache eviction), analytics-service (data cleanup) | `code`, `user_id`, `deleted_at` | Remove from cache, archive/purge analytics. |
| `link.clicked` | redirect-service | analytics-service | `code`, `timestamp`, `ip`, `user_agent`, `referrer`, `utm_params`, `country`, `city` | Async click tracking — the core analytics pipeline input. |

---

## CLARIFYING QUESTIONS

**1. Duplicate URL scope and edit conflict:**
You stated "same long URL → same short code" (deduplication). You also stated "edit destination URL without changing the short code." These two rules conflict: if User A shortens `https://example.com` and gets code `aB3xYz`, then edits the destination to `https://other.com`, what happens when User B shortens `https://example.com`? Should deduplication be **per-user** (each user gets their own code for the same URL) or **global** (shared across all users)? Per-user dedup avoids this conflict entirely.

**2. Scale clarification — "assume million":**
Is that millions of **total stored links**, or millions of **new links per month**? And what is the expected click volume — millions of redirects per day? This affects whether Kafka needs partitioning strategy, whether Redis needs clustering, and whether a single PostgreSQL instance suffices for OLTP.

**3. Password-protected link UX:**
When a visitor hits a password-protected short link, what is the expected flow? Should the redirect-service return a JSON 401 that the **frontend** renders as a password prompt page? Or should the redirect-service itself serve an HTML password form? This determines whether the redirect-service stays as a pure API or needs to serve HTML.

**4. Analytics data retention and granularity:**
How long should raw click data be retained? Should hourly granularity roll up to daily after 30 days and monthly after a year? Or is raw-event-level retention required indefinitely? This drives the choice of OLAP store (TimescaleDB with automatic retention policies vs. ClickHouse vs. a simpler partitioned PostgreSQL setup).

**5. Tech stack preferences:**
Do you have preferences for backend language/framework (Go, Java/Spring, Node.js, Python/FastAPI, Rust)? And for the frontend (React, Vue, Svelte, Next.js)? This affects service template choices, Kafka client libraries, and Keycloak integration patterns. Also — will this run in Docker Compose locally, or Kubernetes from day one?
