# FatURL — Feature Analysis & Technical Architecture Report

This report describes the features and current local-development architecture implemented in **FatURL**, a microservices-based URL shortening and analytics platform.

The implementation separates public redirect handling, link management, and time-series analytics into independently built services.

---

## 1. Executive Summary & Core Design Objectives

FatURL is engineered around three primary pillars:
1. **Low-overhead Redirect Path:** Resolve links through Redis first and fall back to PostgreSQL on cache misses. No production latency objective has been verified by the repository tests.
2. **Robust Link Lifecycle Management (OLTP):** Empowering authenticated users to create, modify, secure, and delete links without altering their short code.
3. **Deep Time-Series Analytics (OLAP):** Capturing and visualizing detailed geographical, behavioral, and technological metrics on link clicks asynchronously.

To support these objectives, the system uses separate services and databases, Kafka event delivery, Redis caching, in-process Snowflake-style ID generation, and Keycloak identity management.

```
┌────────────────────────────────────────────────────────────────────────┐
│                              FATURL GATEWAY (Traefik)                  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
         ┌──────────────────────────┼──────────────────────────┐
         ▼ (Public redirects)       ▼ (Authenticated CRUD)     ▼ (Analytics REST queries)
 ┌────────────────┐         ┌────────────────┐         ┌───────────────────┐
 │redirect-service│         │  link-service  │         │ analytics-service │
 │   (Go API)     │         │ (Spring Boot)  │         │   (Spring Boot)   │
 └────────────────┘         └────────────────┘         └───────────────────┘
```

---

## 2. Product Features by Bounded Context

FatURL's business capabilities are organized into distinct service responsibilities to improve modularity and make ownership boundaries explicit.

### 2.1 — Link Management Context (OLTP)
Governs the creation, modification, organization, and deletion of shortened links. Managed entirely by the `link-service`.

*   **Shorten URL (Core):** Accepts a long URL, generates a unique, non-sequential 8-character Base62 short code, records the mapping in the OLTP database, and warms the Redis redirect cache.
*   **Per-User Link Deduplication:** If a user attempts to shorten a URL that they have already shortened, the system identifies the existing record and returns the previously generated short code, preventing duplicate database entries.
*   **Dynamic Destination Editing:** Allows the creator to change the destination long URL of an existing short code without altering the short code itself. The link service evicts and then attempts to warm the Redis cache after an update.
*   **Flexible Link Expiration Policies:**
    *   *Temporal Expiration:* Deactivates the redirect after a specific, user-defined date and time.
    *   *Click-Limit Expiration:* Deactivates the redirect after a link reaches a maximum threshold of click counts (tracked atomically in Redis).
*   **Password-Gated Link Protection:** Secures redirection behind a password challenge. The password is hashed using `bcrypt` and stored securely. Visitors must enter the correct password to trigger the redirect.
*   **Soft Deletion & Recycle Bin:** Standard deletion places links in a soft-deleted "Recycle Bin." This suspends redirects but retains the configuration, allowing users to restore the link.
*   **Asynchronous Purging:** Permanently purging a link from the bin triggers downstream background cleanup of analytics events.
*   **Categorization via Tags:** Users can assign multiple custom labels or tags to their links, facilitating dashboard-level searching, filtering, and organizational views.

### 2.2 — Redirect Context (Hot Path)
Handles public routing and visitor checks at scale. Managed by the lightweight Go `redirect-service`.

*   **Cache-First Resolution:** Looks up incoming short codes (`GET /{code}`) in Redis before using PostgreSQL. No fixed latency is guaranteed.
*   **Degraded DB Fallback with Stampede Protection:** On a cache miss, the service queries PostgreSQL. Go's `singleflight` pattern coalesces concurrent lookups for the same code within one redirect-service process.
*   **Strict Constraint Enforcement:** On resolution, the service checks link state flags:
    *   *Active Toggles:* Returns `404 Not Found` if disabled.
    *   *Time & Click Expirations:* Returns `410 Gone` if expired.
    *   *Password Gates:* Returns `302 Found` to `/app/unlock/{code}` without counting a click.
*   **Password Verification (`POST /unlock/{code}`):** Compares the submitted password with the stored bcrypt hash. Success returns JSON containing `redirect_url`; the SPA navigates to it. No temporary authorization token is issued.
*   **Link Preview API (`GET /preview/{code}`):** Returns link metadata without incrementing the click counter. It hides `destination_url` for password-protected links.
*   **Asynchronous Click Dispatch:** The redirect and successful unlock paths launch click-event emission in a goroutine. The producer uses synchronous Kafka acknowledgement inside that goroutine and falls back to a bounded in-memory buffer on publish failure; buffered events can be dropped on overflow.

### 2.3 — Analytics Context (OLAP)
Ingests, enriches, and aggregates tracking events. Managed by the `analytics-service`.

*   **Click Ingestion:** Consumes click events asynchronously from the Kafka `link.clicked` topic.
*   **Data Enrichment Pipelines:**
    *   *Geographical Tracking:* Resolves the visitor's IP address to country and city names when an optional MaxMind GeoLite2 City database is available.
    *   *Device Intelligence:* Uses ordered string matching to classify common browsers, operating systems, and device types (`mobile`, `desktop`, or `tablet`).
    *   *Referrer Reporting:* Stores the incoming referrer string and groups missing values as `direct` in analytics queries; it does not classify social or search providers.
    *   *UTM Tracking:* Extracts campaign tags (`utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`) from the configured destination URL when a click event is created.
*   **Time-Series Hypertables:** Organizes raw click events inside a TimescaleDB hypertable, partitioned dynamically by time (`clicked_at`) for optimized time-range aggregations.
*   **Pre-Aggregated Dashboard Totals:** Increments total click statistics in `link_click_totals` when a new click event is inserted, supporting batch reads for the main links page.
*   **Ownership-Validated Aggregations:** Enforces JWT-based authorization, preventing users from querying analytics data for codes they do not own.

### 2.4 — Identity & Security Context
Protects user credentials through Keycloak. JWT authentication is enforced by the Kotlin services; Traefik supplies routing, CORS, and IP-based rate limits.

*   **OAuth2 / OpenID Connect (OIDC):** Authenticates users via the Keycloak Authorization Code Flow with PKCE (Proof Key for Code Exchange) on the frontend.
*   **JWT Token Propagation:** Enforces local verification of signed JSON Web Tokens (JWT) across downstream microservices via JSON Web Key Sets (JWKS) public keys, keeping authentication stateless.
*   **Layered Rate Limiting:** Traefik applies per-source-IP rate limits. The link service separately limits creates per user in Redis, and redirect-service tracks failed unlock attempts per code in Redis.

---

## 3. Technology Stack & Technical Justifications

The implementation uses different tools for public redirects, transactional link management, asynchronous events, and time-series analytics.

```
                                 ┌────────────────────────────────────────────────────────┐
                                 │                 Traefik API Gateway                    │
                                 └──────────────────────────┬─────────────────────────────┘
                                                            │
                                  ┌─────────────────────────┼─────────────────────────┐
                                  ▼ (HTTP Resolves)         ▼ (HTTP API)              ▼ (HTTP API)
                            ┌───────────┐             ┌───────────┐             ┌───────────┐
                            │  Go API   │             │Spring Boot│             │Spring Boot│
                            │(Redirect) │             │  (Link)   │             │(Analytics)│
                            └─────┬─────┘             └─────┬─────┘             └─────┬─────┘
                                  │                         │                         │
            ┌─────────────────────┼─────────────────────────┼───────────┐             │
            ▼                     ▼                         ▼           ▼             ▼
       ┌──────────┐         ┌──────────┐              ┌───────────┐ ┌──────────┐┌───────────┐
       │  Redis   │         │ Kafka    │              │PostgreSQL │ │  Redis   ││TimescaleDB│
       │(Cache &  │         │ (Events) │              │  (OLTP)   │ │(Counters)││  (OLAP)   │
       └──────────┘         └──────────┘              └───────────┘ └──────────┘└───────────┘
```

| Component | Technology | Primary Role | Technical Justification |
| :--- | :--- | :--- | :--- |
| **API Gateway** | **Traefik v3** | Routing, CORS, Rate Limiting, Metrics | The local stack loads static configuration from `infra/traefik/traefik.yml` and routers, services, and middlewares from `infra/traefik/dynamic/routes.yml` through the file provider. Docker labels and TLS are not configured. Internal endpoints also enforce their own shared secret. |
| **Identity Provider** | **Keycloak 24** | User Registration, Authentication (OIDC), Token Issuance | Standard-compliant, secure, and ready-to-use. Implementing robust OAuth2 flows, password hashing, encryption, and secure JWT token signing from scratch is highly error-prone; Keycloak offloads this burden completely. |
| **Frontend UI** | **React + Vite** | SPA Dashboard, Forms, Visual Analytics Charts | React provides a component-driven UI, Vite supplies the development/build tooling, and Nginx serves the compiled SPA inside the container. |
| **Redirect Service** | **Go 1.22** | Redirect Resolution, Preview, Unlock, Click Events | Go provides a static executable and straightforward HTTP concurrency. Repository load tests define local thresholds, but they do not establish production throughput or memory guarantees. |
| **Link & Analytics Services** | **Kotlin / Spring Boot 3.2** | Business Logic, CRUD API, Kafka Consumers, DB Transactions | Spring Boot is highly mature, robust, and offers best-in-class ecosystems for database management (JPA/Hibernate), security (Spring Security OAuth2), and streaming (Spring Kafka). Kotlin adds modern type safety, expressiveness, and null-safety without sacrificing the performance of the JVM. |
| **Fast Lookup Cache** | **Redis 7** | Short Code Cache, Click Counters, Rate Limits | Redis reduces PostgreSQL reads on cache hits and provides atomic counters. Actual throughput and latency depend on deployment and have not been benchmarked here. |
| **OLTP Database** | **PostgreSQL 16** | Link Mappings, Tags, Transactional Outbox | A relational database is optimal for structured link configurations and relational tables. PostgreSQL provides ACID compliance, robust indexing, and transaction guarantees required to securely track ownership, updates, and outbox event tables. |
| **OLAP Database** | **TimescaleDB (PG 16)** | Click Events, Time-Series Analytics, Aggregations | TimescaleDB extends PostgreSQL with hypertables. The migration configures `click_events` with one-week chunks and indexes for code/time and visitor queries. |
| **Message Broker** | **Apache Kafka (`apache/kafka:latest`)** | Click, Lifecycle, and Update Events | The local single-node KRaft broker decouples event publication from analytics consumption. It has replication factor 1 and should not be described as a production durability configuration. |

---

## 4. Capacity-Relevant Implementation Details

The repository contains smoke/load/stress k6 scenarios, but no checked-in benchmark
results or production sizing evidence. The following are implementation limits, not
throughput or availability guarantees.

### 4.1 — Link Code Generation

The link service constructs a 47-bit value from seconds since 2026-01-01, a 5-bit
machine ID, and a 10-bit per-second sequence. It XORs that value with a configured
secret, applies a deterministic bit permutation, and Base62-encodes it to eight
characters. The database still enforces a unique constraint on `links.code`.

Each configured machine ID has 1,024 sequence values per second before the generator
waits for the next second. Distinct running instances must use distinct machine IDs;
the local Compose file configures one link-service instance with machine ID 0. These
limits do not establish end-to-end create throughput because database, Redis, Kafka,
HTTP, and per-user rate limits also apply.

### 4.2 — Redirect Resolution

The redirect service checks Redis first and uses an in-process `singleflight.Group`
to coalesce simultaneous PostgreSQL lookups for the same code on a cache miss. This
coalescing is local to one redirect-service process. Cache entries expire after four
hours; memory use and latency depend on actual URLs, allocator overhead, Redis
configuration, and workload.

### 4.3 — Click Event Pipeline

Click emission runs in a goroutine. The Sarama producer waits for broker acknowledgement
inside that goroutine and retries according to its producer configuration. Failed sends
enter a process-local buffer whose default capacity is 30,000 events; this is only five
minutes at the configuration's assumed 100 events/second. Overflow drops events and
increments `redirect_lost_clicks_total`, and process termination loses buffered events.

Kafka runs as a single KRaft broker with replication factor 1 in Compose. TimescaleDB
stores `click_events` as a hypertable with one-week chunks. No compression or retention
policy is configured by the migration.

---

## 5. System Architecture Diagrams

### 5.1 — Core Request Flow & Infrastructure Topology
The diagram below details the operational request paths for both authenticated users managing links and anonymous visitors hitting shortened URLs.

```mermaid
flowchart TB
    %% Client & Gateway Layer
    Visitor["Anonymous Visitor (Browser)"]
    User["Authenticated User (Dashboard SPA)"]
    Gateway["Traefik API Gateway (host :8088 / container :80)"]
    Keycloak["Keycloak Identity Provider (host :8080 / container :8080)"]

    %% Downstream Microservices
    GoRedirect["redirect-service (Go - Port :8081)"]
    KotlinLink["link-service (Kotlin - Port :8082)"]
    KotlinAnalytics["analytics-service (Kotlin - Port :8083)"]

    %% Data & Queue Components
    Redis["Redis Cache & Counters (host :6380 / container :6379)"]
    PostgresOLTP[("PostgreSQL link_db (host :5434 / container :5432)")]
    PostgresKC[("PostgreSQL keycloak_db (same instance)")]
    Kafka["Apache Kafka KRaft Broker (:9092)"]
    TimescaleOLAP[("TimescaleDB analytics_db (host :5433 / container :5432)")]

    %% Authentication Associations
    User -- 1. Authenticate (OIDC Flow) --> Keycloak
    Keycloak -- Persist identity --> PostgresKC
    User -- 2. Authenticated REST calls with JWT --> Gateway
    Visitor -- 3. Public GET /:code --> Gateway

    %% Gateway Routing
    Gateway -- Route public redirects --> GoRedirect
    Gateway -- Route Link CRUD (/api/v1/links) --> KotlinLink
    Gateway -- Route Analytics Queries (/api/v1/analytics) --> KotlinAnalytics

    %% Go Service Processing
    GoRedirect -- 3a. Read-first --> Redis
    GoRedirect -- 3b. Fallback on miss (Singleflight) --> PostgresOLTP
    GoRedirect -- 3c. Atomic Counter INCR (max_clicks) --> Redis
    GoRedirect -- 3d. Fire async click event --> Kafka
    GoRedirect -- 3e. HTTP 302 Redirect --> Visitor

    %% Kotlin Link Service Processing
    KotlinLink -- 2a. Snowflake ID & CRUD --> PostgresOLTP
    KotlinLink -- 2b. Warm cache / evict keys --> Redis
    KotlinLink -- 2c. Write transactional outbox events --> PostgresOLTP

    %% Outbox Polling
    OutboxPoller{Outbox Poller}
    PostgresOLTP -. Drains outbox .-> OutboxPoller
    OutboxPoller -. Publish lifecycle events .-> Kafka

    %% Ingestion Pipeline
    Kafka -- Consume events (link.clicked / link.lifecycle) --> KotlinAnalytics
    KotlinAnalytics -- Parse UA & GeoIP enriches --> TimescaleOLAP
    KotlinAnalytics -- Populate / purge ownership records --> TimescaleOLAP
```

---

### 5.2 — Database Schema Design & ER Diagrams

FatURL uses **three PostgreSQL databases** (on two server instances) plus **Redis** for the hot path. Application services own only `link_db` and `analytics_db`; Keycloak owns `keycloak_db` entirely.

| Database | Instance | Port (host / container) | Owner | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **`link_db`** | PostgreSQL 16 (`postgresql`) | 5434 / 5432 | `link-service`; current Compose also gives `redirect-service` the link owner credentials | OLTP — links, tags, outbox |
| **`keycloak_db`** | Same PostgreSQL instance | 5434 / 5432 | Keycloak 24 only | Identity — users, realms, clients, sessions |
| **`analytics_db`** | TimescaleDB PG 16 (`timescaledb`) | 5433 / 5432 | `analytics-service` | Analytics — click events, ownership projection |
| **Redis** | `redis` | 6380 / 6379 | `link-service`, `redirect-service` | Cache, click counters, rate limits |

Databases and users are created on first PostgreSQL start by `infra/postgres/init/01-init.sh`. Keycloak connects via `KC_DB_URL=jdbc:postgresql://postgresql:5432/keycloak_db`. The initializer creates a `redirect_user`, but it grants only database connectivity and the current Compose configuration instead connects redirect-service as `link_user`.

#### Database topology

```mermaid
flowchart LR
    subgraph PG["PostgreSQL :5432 (host :5434)"]
        link_db["link_db<br/>link-service + redirect queries"]
        keycloak_db["keycloak_db<br/>Keycloak IdP only"]
    end
    subgraph TS["TimescaleDB :5432 (host :5433)"]
        analytics_db["analytics_db<br/>analytics-service"]
    end
    Redis["Redis :6379 (host :6380)<br/>cache + counters"]
    KC["Keycloak"] --> keycloak_db
    LS["link-service"] --> link_db
    RS["redirect-service"] --> link_db
    RS --> Redis
    LS --> Redis
    AS["analytics-service"] --> analytics_db
    LS -. Kafka .-> AS
```

#### 5.2.1 — PostgreSQL `link_db` (OLTP — Link Management)

Owned by **`link-service`** (Flyway: `backend/link-service/.../V001__create_schema.sql`). Manages shortened links, tags, and the transactional outbox.

##### ER diagram (`link_db`)

```mermaid
erDiagram
    links {
        uuid id PK "default gen_random_uuid"
        varchar_8 code UK "uq_links_code"
        text long_url
        varchar_64 long_url_hash "SHA-256 hex"
        uuid user_id "JWT sub from Keycloak, no FK"
        boolean is_active "default true"
        timestamptz expires_at "nullable"
        integer max_clicks "nullable"
        varchar_255 password_hash "nullable bcrypt"
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "nullable soft-delete"
    }
    link_tags {
        uuid id PK
        uuid link_id FK "REFERENCES links ON DELETE CASCADE"
        varchar_50 tag
        timestamptz created_at
    }
    outbox {
        uuid id PK
        varchar_50 aggregate_type
        varchar_50 aggregate_id "e.g. short code"
        varchar_100 event_type
        jsonb payload
        timestamptz created_at
        timestamptz published_at "nullable"
        integer retry_count "default 0"
        text last_error "nullable"
    }

    links ||--o{ link_tags : "has tags"
```

| Relationship | Cardinality | Enforcement |
| :--- | :--- | :--- |
| `links` → `link_tags` | 1:N | FK `link_tags.link_id` → `links.id` ON DELETE CASCADE |
| `outbox` | Standalone | No FK; `aggregate_id` ties to links in application logic |

##### Core Schema Tables (PostgreSQL)

###### Table: `links`
Contains the core URL shortening record, security policies, and soft-delete states.
*   **Indexes & Constraints:**
    *   `uq_links_code`: Unique constraint on `code` to prevent duplicates.
    *   `idx_links_dedup` (Partial Unique Index): `UNIQUE (user_id, long_url_hash) WHERE deleted_at IS NULL`. Restricts a user to one active short URL per destination while allowing restoration of deleted ones.
    *   `idx_links_user_active` (Partial Index): `(user_id, created_at DESC) WHERE deleted_at IS NULL`. Speeds up retrieval for the user’s active links dashboard.
    *   `idx_links_auto_purge` (Partial Index): `(deleted_at) WHERE deleted_at IS NOT NULL`. Speeds up the background scheduler that sweeps the Recycle Bin.

###### Table: `link_tags`
Models the many-to-one relationship of organizational tags per link.
*   **Indexes & Constraints:**
    *   `uq_link_tags`: Unique constraint `UNIQUE (link_id, tag)` prevents redundant tagging of the same link.
    *   `idx_link_tags_tag`: Index on `tag` to speed up system-wide tag searches.

###### Table: `outbox`
Stores the local transaction outbox queue, enabling robust, asynchronous domain event streaming to Kafka.
*   **Indexes & Constraints:**
    *   `idx_outbox_unpublished` (Partial Index): `(created_at) WHERE published_at IS NULL AND retry_count < 10`. Keeps the outbox poller extremely fast by avoiding scanning already-published event archives.

---

#### 5.2.2 — PostgreSQL `keycloak_db` (Identity — Keycloak)

Owned by **Keycloak 24** only. FatURL does not ship migrations for this database;
Keycloak creates and evolves its internal tables. The diagram below shows the
**logical entities FatURL depends on**, not a complete or version-stable Keycloak schema.

##### ER diagram (`keycloak_db` — simplified)

```mermaid
erDiagram
    realm {
        varchar id PK
        varchar name "faturl realm"
        boolean enabled
    }
    client {
        varchar id PK
        varchar client_id "faturl-spa"
        varchar realm_id FK
        boolean enabled
        boolean public_client
    }
    user_entity {
        varchar id PK "JWT sub claim; parsed as UUID by FatURL"
        varchar realm_id FK
        varchar username
        varchar email
        boolean enabled
        bigint created_timestamp
    }
    credential {
        varchar id PK
        varchar user_id FK
        varchar type "password"
        varchar secret_data "hashed"
        varchar credential_data
    }
    user_session {
        varchar id PK
        varchar user_id FK
        varchar realm_id FK
        int last_session_refresh
    }
    realm_role {
        varchar id PK
        varchar name "user realm role"
        varchar realm_id FK
    }
    user_role_mapping {
        varchar role_id FK
        varchar user_id FK
    }

    realm ||--o{ client : "registers"
    realm ||--o{ user_entity : "contains users"
    realm ||--o{ realm_role : "defines roles"
    user_entity ||--o{ credential : "stores secrets"
    user_entity ||--o{ user_session : "active sessions"
    user_entity ||--o{ user_role_mapping : "assigned"
    realm_role ||--o{ user_role_mapping : "granted to"
    client }o--|| realm : "belongs to"
```

| FatURL integration | How it connects |
| :--- | :--- |
| **Login / tokens** | Frontend `keycloak-js` → Authorization Code + PKCE → access JWT |
| **`links.user_id` / `link_owners.user_id`** | Copied from JWT `sub` (= `user_entity.id`); **no SQL FK** to Keycloak |
| **API auth** | `link-service` / `analytics-service` validate JWT via Keycloak JWKS (`KEYCLOAK_JWKS_URI`, `KEYCLOAK_ISSUER_URI`) |
| **Realm import** | `infra/keycloak/faturl-realm.json` is supplied to `start-dev --import-realm`; imports do not act as migrations for an already-existing realm |

> [!NOTE]
> Table names (`user_entity`, `realm`, `client`, …) match Keycloak’s internal PostgreSQL schema. Do not query `keycloak_db` from application services — treat Keycloak as the only writer.

---

#### 5.2.3 — TimescaleDB `analytics_db` (OLAP — Analytics)

Owned by **`analytics-service`** (Flyway: `backend/analytics-service/.../V001__create_schema.sql`). Uses the TimescaleDB extension for hypertable partitioning. **No foreign keys** between tables; all relationships join on `code` in application logic.

##### ER diagram (`analytics_db`)

```mermaid
erDiagram
    link_owners {
        varchar_8 code PK
        uuid user_id "JWT sub, no FK to keycloak_db"
        timestamptz created_at
        timestamptz deleted_at "nullable recycle-bin flag"
    }
    click_events {
        uuid event_id PK "composite 1/2"
        varchar_8 code "logical ref to links.code"
        timestamptz clicked_at PK "hypertable partition key"
        varchar_64 visitor_hash "SHA-256 IP plus UA"
        varchar_45 ip_address "nullable PII"
        text user_agent "nullable"
        varchar_2048 referrer "nullable"
        varchar_2 country "nullable MaxMind"
        varchar_100 city "nullable"
        varchar_20 device_type "nullable"
        varchar_50 browser "nullable"
        varchar_50 os "nullable"
        varchar_255 utm_source "nullable"
        varchar_255 utm_medium "nullable"
        varchar_255 utm_campaign "nullable"
        varchar_255 utm_term "nullable"
        varchar_255 utm_content "nullable"
        varchar_36 request_id "nullable"
        timestamptz created_at
    }
    link_click_totals {
        varchar_8 code PK
        bigint total_clicks "default 0"
        timestamptz updated_at
    }
    purge_queue {
        varchar_8 code PK
        timestamptz queued_at
    }

    link_owners ||..o{ click_events : "logical code"
    link_owners ||..o| link_click_totals : "logical code"
```

| Relationship | Cardinality | Join key | SQL FK |
| :--- | :--- | :--- | :--- |
| `link_owners` ↔ `click_events` | Logical association | `code` | No |
| `link_owners` ↔ `link_click_totals` | Logical association | `code` | No |
| `purge_queue` ↔ analytics rows | Cleanup job identifier | `code` | No; a purge job can remain after `link_owners` is deleted |

##### Core Schema Tables (TimescaleDB)

###### Table: `click_events`
The high-frequency transactional hypertable. It captures raw visitor click details, enriched parameters, and correlation IDs. `ip_address` is stored as nullable `VARCHAR(45)` (PII); encryption at rest is a planned hardening step per the architecture spec.
*   **Hypertable Partitioning:**
    *   Configured as a hypertable via `SELECT create_hypertable('click_events', 'clicked_at', chunk_time_interval => INTERVAL '1 week');`. The database partitions this table into dynamic 1-week intervals.
*   **Indexes & Constraints:**
    *   `pk_click_events` (Composite Primary Key): `PRIMARY KEY (event_id, clicked_at)`.
    *   `idx_click_events_code_time` (Composite Index): `(code, clicked_at DESC)`. Speeds up the time-range aggregates when querying link metrics.
    *   `idx_click_events_code_visitor` (Composite Index): `(code, visitor_hash)`. Speeds up unique visitor counting.
*   **JPA Alignment Note:**
    *   `ClickEventEntity` marks only `event_id` with `@Id`, while the database primary key is `(event_id, clicked_at)`. Current ingestion uses a native `INSERT ... ON CONFLICT` query rather than repository `save`, but the mapping remains incomplete for general JPA entity operations and should not be described as universally safe.

###### Table: `link_owners`
Maintains synchronized records of link ownership and recycle bin states. It is populated by consuming the `link.lifecycle` Kafka topic, allowing the analytics service to authenticate reads locally.
*   **Indexes & Constraints:**
    *   `pk_link_owners` (Primary Key): `PRIMARY KEY (code)`.
    *   `idx_link_owners_user_id` (Index): Index on `user_id` for fast owner listings.

###### Table: `link_click_totals`
A pre-aggregated table containing running click totals per code. It supports batch click-count reads for the main links listing without aggregating the raw hypertable for each request. No fixed response-time guarantee is established.
*   **Indexes & Constraints:**
    *   `pk_link_click_totals` (Primary Key): `PRIMARY KEY (code)`.

###### Table: `purge_queue`
Acts as an in-database queue for background deletion. When a user permanently purges a link from their bin, the `link.lifecycle` consumer schedules the code here. A background job processes it in batches of 5,000 rows, limiting each delete transaction's batch size.
*   **Indexes & Constraints:**
    *   `pk_purge_queue` (Primary Key): `PRIMARY KEY (code)`.

---

#### 5.2.4 — Cross-database logical relationships

Application data is split across databases with **no cross-database foreign keys**. Identity and link ownership are correlated by UUID and short code only.

```mermaid
flowchart TB
    subgraph KCDB["keycloak_db"]
        UE[user_entity.id]
    end
    subgraph OLTP["link_db"]
        L[links]
        O[outbox]
    end
    subgraph OLAP["analytics_db"]
        LO[link_owners]
        CE[click_events]
        LCT[link_click_totals]
        PQ[purge_queue]
    end
    K[Kafka]

    UE -. "JWT sub" .-> L
    UE -. "JWT sub via lifecycle events" .-> LO
    L --> O
    O -->|"link.lifecycle"| K
    K --> LO
    RS["redirect-service"] -->|"link.clicked"| K
    K --> CE
    CE --> LCT
    K -->|"purged lifecycle event"| PQ
    PQ -->|"batch DELETE"| CE
    L -. "same code, no FK" .-> LO
    L -. "same code, no FK" .-> CE
```

| Sync path | Producer | Consumer / effect |
| :--- | :--- | :--- |
| User identity | Keycloak JWT | `links.user_id`, `link_owners.user_id` (= `sub`) |
| Ownership projection | `link-service` → outbox → Kafka `link.lifecycle` | `analytics-service` upserts `link_owners` |
| Click ingestion | `redirect-service` → Kafka `link.clicked` | `click_events` INSERT + `link_click_totals` UPSERT |
| Purge cleanup | `link.lifecycle` (`purged`) | `purge_queue` → background worker deletes `click_events` in 5000-row batches |

---

#### 5.2.5 — Redis Key-Value Store Schema
Redis operates as a volatile, in-memory cache and atomic counter engine. It is utilized by both the Go and Kotlin services.

```
┌──────────────────────────────────────────────────────────────────────┐
│                            REDIS KEY SPACE                           │
├──────────────────────────────────────────────────────────────────────┤
│ 🔑 link:{code}                    👉 Hash (Redirect Cache Record)     │
│ 🔑 clicks:{code}                  👉 String (Atomic Click Counter)   │
│ 🔑 ratelimit:create:{user_id}     👉 String (Create Counter)         │
│ 🔑 unlock_failures:{code}         👉 String (Failed Unlock Counter)  │
└──────────────────────────────────────────────────────────────────────┘
```

##### Key Schemas & Structural Details

| Key Pattern | Data Type | Fields / Structure | TTL Policy | Primary Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **`link:{code}`** | **Hash** | `long_url`, `is_active`, `created_at`, and optional `expires_at`, `max_clicks`, `password_hash` | `14400s` (4 Hours) | Caches redirect targets and validation states for the Go redirect service, avoiding PostgreSQL reads on cache hits. |
| **`clicks:{code}`** | **String (Int)** | Numeric redirect/unlock click counter. | No TTL | Incremented with Redis `INCR`; a request whose increment exceeds `max_clicks` receives `410` after the counter is incremented. |
| **`ratelimit:create:{user_id}`** | **String (Int)** | Numeric counter tracking link creation requests. | `60s` from the first increment | Application-level fixed-window counter allowing up to 20 creates per user; this is separate from Traefik's IP rate limit. |
| **`unlock_failures:{code}`** | **String (Int)** | Numeric counter of failed password checks. | Refreshed to `60s` after each failed attempt | Redirect-service rejects attempts once the stored count reaches 30. |

> [!TIP]
> **Eviction Behavior:** Compose configures `volatile-lru`, so eviction candidates are keys with a TTL, including link cache and rate-limit keys. Click counters have no TTL and are not eviction candidates under that policy, but they still depend on Redis persistence and operational availability.

---

## 6. Architectural Patterns for Robustness & Resiliency

FatURL implements several patterns for separating writes, event publication, and analytics work.

### 6.1 — Transactional Outbox Pattern
A common failure in microservices is the "dual-write" problem: updating a database and publishing an event to a message broker in a single action. If the database update succeeds but the broker is down, the system enters an inconsistent state.

FatURL implements the **Transactional Outbox Pattern** in the `link-service`:

```
┌────────────────────────────────────────────────────────┐
│                      DATABASE TRANSACTION              │
│  1. INSERT/UPDATE links table                          │
│  2. INSERT outbox event payload into outbox table      │
└──────────────────────────┬─────────────────────────────┘
                           │ (Atomic Commit)
                           ▼
                 [PostgreSQL links_db]
                           │
                           ▼ (Asynchronous Poll)
             ┌──────────────────────────┐
             │    Outbox Poller Job     │
             └─────────────┬────────────┘
                           │
                           ▼ (At-Least-Once Delivery)
                   [Apache Kafka]
```

*   **How it works:** Link mutations write an outbox row whose `event_type` routes to `link.lifecycle` or `link.updated`; lifecycle action names such as `created`, `binned`, `restored`, and `purged` are fields inside the payload.
*   **The Poller:** A background scheduler polls the `outbox` table for unpublished events, sends them to Kafka, and marks them as published after broker acknowledgment. Failed attempts increment `retry_count`; rows reaching ten failures remain for manual review rather than being retried automatically.

### 6.2 — Decoupled OLTP and OLAP Databases
The system avoids sharing a single database for transactional operations and heavy analytical computations:
*   **PostgreSQL (OLTP):** Stores link configuration, tags, password hashes, and outbox records with database constraints and transactions.
*   **TimescaleDB (analytics):** Stores click events and projections separately, preventing analytics queries from running against `link_db`. This isolation does not by itself guarantee latency or availability.

### 6.3 — Graceful Degradation Tiers
Several operations fail open or buffer work, but degradation is dependency-specific and is not an availability guarantee:

*   **Kafka:** The running redirect service buffers failed click publishes in memory, but it cannot start if its Kafka producer cannot be created. Link mutations can commit outbox rows for later retries. Analytics becomes stale, and the UI has no dedicated global "tracking delayed" state.
*   **TimescaleDB:** Analytics ingestion and queries fail, while link management and redirect dependencies remain separate.
*   **Redis:** Redirect-service falls back to PostgreSQL for link lookup and permits redirects if click-counter increments fail, so `max_clicks` cannot be enforced during that failure. Link-service cache and rate-limit calls are best-effort.
*   **PostgreSQL:** Link creation and cache-miss redirects fail. Existing cached links may still resolve, subject to Redis availability and cache TTL.

---

## 7. Optional Local Observability Suite

The Compose `observability` profile adds Prometheus, Grafana, Loki, and Promtail for local inspection. It consumes resources and is not, by itself, a production monitoring deployment or an SLA system.

```
                  PROMETHEUS METRICS SCRAPE (15s intervals)
  ┌─────────────────────────────────────────────────────────────────────────┐
  │                                                                         │
  ▼                                  ▼                                      ▼
[redirect-service]             [link-service]                     [analytics-service]
 (:8081/metrics)            (:8082/actuator/prometheus)       (:8083/actuator/prometheus)
  - Redirect outcomes        - JVM/runtime metrics             - JVM/runtime metrics
  - Cache hits/misses        - HTTP and Hikari metrics          - HTTP and Hikari metrics
  - Request latency          - Kafka client metrics             - Kafka client metrics
  - Lost buffered events
```

*   **Prometheus Metrics Collection:** Scrapes the Go metrics endpoint, Spring Boot Actuator Prometheus endpoints, and Traefik's metrics entrypoint every 15 seconds.
*   **Grafana Visualization:** Provisions Prometheus and Loki data sources plus the checked-in FatURL overview dashboard. Dashboard panels are only useful when their queried metrics are actually emitted.
*   **Loki & Promtail Logging:** Promtail discovers containers in the `faturl` Compose project and attempts to parse JSON logs before shipping them to Loki. Redirect-service generates or propagates a request ID and includes it in click events; the repository does not implement complete distributed tracing across every service.
