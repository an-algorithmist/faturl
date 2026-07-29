# FatURL — Infrastructure & Technology Stack Reference

This document summarizes the technologies currently wired into the repository and
points to their checked-in configuration. Version descriptions reflect build files
or container tags; images tagged `latest` are intentionally identified as unpinned.

---

## 1. Application Services

### 1.1 — Go 1.22

The public redirect service is implemented in Go with Chi, go-redis, sqlx, IBM
Sarama, and Prometheus client libraries.

* **Service:** [`backend/redirect-service/`](../backend/redirect-service/)
* **Entry point:** [`backend/redirect-service/cmd/server/main.go`](../backend/redirect-service/cmd/server/main.go)
* **Core behavior:** Redis-first lookup, PostgreSQL fallback with in-process
  `singleflight`, redirect/preview/unlock handlers, click counters, and Kafka click
  events.
* **Image:** [`backend/redirect-service/Dockerfile`](../backend/redirect-service/Dockerfile)
  builds with `golang:1.22-alpine` and runs in `gcr.io/distroless/static:nonroot`.

The repository includes k6 latency thresholds for local testing, but no checked-in
benchmark result establishes production requests-per-second, startup time, or memory
usage.

### 1.2 — Kotlin 1.9, Java 21, and Spring Boot 3.2

The two Kotlin services use Spring MVC, Spring Security OAuth2 resource server,
Spring Data JPA, Flyway, and Spring Kafka.

* **Link service:** [`backend/link-service/`](../backend/link-service/) owns link
  CRUD, tags, Redis cache maintenance, Snowflake-style code generation, and the
  transactional outbox.
* **Analytics service:** [`backend/analytics-service/`](../backend/analytics-service/)
  consumes click and lifecycle events, enriches clicks, and serves analytics queries.
* **Build files:**
  [`backend/link-service/build.gradle.kts`](../backend/link-service/build.gradle.kts)
  and
  [`backend/analytics-service/build.gradle.kts`](../backend/analytics-service/build.gradle.kts).

The code uses ordinary synchronous Spring MVC and scheduled/listener components; it
does not use Kotlin coroutines.

### 1.3 — React 18 and Vite 5

The frontend is a React SPA using React Router, TanStack Query, Zustand, Keycloak JS,
Axios, and Recharts.

* **Frontend:** [`frontend/`](../frontend/)
* **Build scripts:** [`frontend/package.json`](../frontend/package.json)
* **Vite config:** [`frontend/vite.config.ts`](../frontend/vite.config.ts)
* **Container image:** [`frontend/Dockerfile`](../frontend/Dockerfile) builds static
  assets with Node 20 and serves them through Nginx.

Vite's default development port is 5173. The local guide explicitly selects port
3000 because that origin is included in Traefik's current CORS policy. The frontend
has build and type-check scripts but no checked-in automated test framework.

---

## 2. Data Stores

### 2.1 — Redis 7

Compose runs `redis:7-alpine` with append-only persistence, password authentication,
a 2 GiB `maxmemory` setting, and `volatile-lru` eviction.

Current uses include:

* `link:{code}` hashes with a four-hour TTL for redirect data.
* `clicks:{code}` integer counters without a TTL.
* `ratelimit:create:{userId}` 60-second application counters.
* `unlock_failures:{code}` counters whose 60-second expiry is refreshed after a
  failed password attempt.

Configuration is in [`docker-compose.yml`](../docker-compose.yml). Link-service Redis
access is in
[`backend/link-service/src/main/kotlin/com/faturl/linkservice/redis/RedisService.kt`](../backend/link-service/src/main/kotlin/com/faturl/linkservice/redis/RedisService.kt),
and redirect-service uses go-redis from its service layer.

### 2.2 — PostgreSQL 16

The `postgresql` Compose service hosts `link_db` and `keycloak_db`. Its host mapping
is `5434:5432`.

* **Compose service:** `postgresql` in [`docker-compose.yml`](../docker-compose.yml)
* **First-start initializer:**
  [`infra/postgres/init/01-init.sh`](../infra/postgres/init/01-init.sh)
* **Link schema migration:**
  [`backend/link-service/src/main/resources/db/migration/V001__create_schema.sql`](../backend/link-service/src/main/resources/db/migration/V001__create_schema.sql)

The link schema contains `links`, `link_tags`, and `outbox`. Keycloak owns and
migrates its own database schema. The initializer also creates `redirect_user`, but
the current Compose service connects redirect-service with `link_user`; the intended
read-only grant setup is therefore not active.

### 2.3 — TimescaleDB on PostgreSQL 16

The `timescaledb` service uses the unpinned image
`timescale/timescaledb:latest-pg16` and maps host `5433` to container `5432`.

The analytics migration enables TimescaleDB and creates:

* `link_owners`
* `click_events`, converted to a hypertable with one-week chunks
* `link_click_totals`
* `purge_queue`

See
[`backend/analytics-service/src/main/resources/db/migration/V001__create_schema.sql`](../backend/analytics-service/src/main/resources/db/migration/V001__create_schema.sql).
No compression or retention policy is configured in that migration.

---

## 3. Messaging, Routing, and Identity

### 3.1 — Apache Kafka in KRaft Mode

Compose uses the unpinned `apache/kafka:latest` image as one combined broker and
controller. There is no ZooKeeper service. The local broker uses plaintext networking,
replication factor 1, and disabled topic auto-creation.

[`infra/kafka/create-topics.sh`](../infra/kafka/create-topics.sh) is run by the
one-shot `kafka-init` service and creates:

* `link.clicked` and `link.clicked.dlq`
* `link.lifecycle` and `link.lifecycle.dlq`
* `link.updated`

The Go producer uses IBM Sarama in
[`backend/redirect-service/internal/events/producer/kafka.go`](../backend/redirect-service/internal/events/producer/kafka.go).
Analytics consumers are in
[`backend/analytics-service/src/main/kotlin/com/faturl/analyticsservice/kafka/`](../backend/analytics-service/src/main/kotlin/com/faturl/analyticsservice/kafka/).

Kafka and the in-process redirect buffer reduce coupling, but the local single-broker
configuration does not guarantee zero event loss. The bounded buffer drops events on
overflow and is lost when the redirect process terminates.

### 3.2 — Traefik 3

The `traefik` Compose service maps host `8088` to its container `web` entrypoint on
port 80. It uses Traefik's file provider rather than Docker service labels.

* **Static config:** [`infra/traefik/traefik.yml`](../infra/traefik/traefik.yml)
* **Routes and middlewares:**
  [`infra/traefik/dynamic/routes.yml`](../infra/traefik/dynamic/routes.yml)

The dynamic file routes link, analytics, redirect, Keycloak, and frontend paths; it
also applies CORS and per-IP rate limits. TLS and Docker-provider discovery are not
configured. `/internal/**` is routed through an IP allowlist, while link-service also
checks `X-Internal-Secret` itself.

Compose publishes host port 8090 for a custom dashboard entrypoint, but the current
static configuration does not attach an `api@internal` router to that entrypoint.
Dashboard reachability should not be assumed until that configuration is corrected.

### 3.3 — Keycloak 24

Keycloak provides the `faturl` realm and the public `faturl-spa` client. The frontend
uses Authorization Code with PKCE. Both Kotlin services validate JWT signatures
through the configured JWKS endpoint and validate the issuer.

* **Compose service:** `keycloak` in [`docker-compose.yml`](../docker-compose.yml)
* **Realm import:** [`infra/keycloak/faturl-realm.json`](../infra/keycloak/faturl-realm.json)
* **Frontend integration:**
  [`frontend/src/store/auth.store.ts`](../frontend/src/store/auth.store.ts)

The realm enables registration, disables direct access grants, defines a default `user`
realm role, and contains no pre-created application user. SMTP is empty, so reset-email
flows are not operational without additional configuration. Realm import is not a
general migration mechanism for an already-existing realm.

---

## 4. Optional Observability Profile

`docker compose --profile observability up -d` adds Prometheus, Grafana, Loki, and
Promtail. This is a local single-node setup, not a production high-availability
monitoring deployment.

### 4.1 — Prometheus

[`infra/prometheus/prometheus.yml`](../infra/prometheus/prometheus.yml) scrapes every
15 seconds:

* redirect-service `/metrics`
* link-service `/actuator/prometheus`
* analytics-service `/actuator/prometheus`
* Traefik's internal metrics entrypoint on `:8091`

Available values are determined by the Go collectors, Spring Boot Actuator/Micrometer,
and Traefik. The configuration does not add alert rules.

### 4.2 — Grafana

Grafana is exposed on host port 3000. Provisioning under
[`infra/grafana/provisioning/`](../infra/grafana/provisioning/) configures Prometheus
and Loki data sources, and
[`infra/grafana/dashboards/`](../infra/grafana/dashboards/) contains the checked-in
overview dashboard.

### 4.3 — Loki and Promtail

Loki is exposed on host port 3100. Promtail mounts the Docker socket read-only,
discovers containers carrying the `com.docker.compose.project=faturl` label, attempts
to parse JSON log lines, and ships them to Loki.

Configuration:

* [`infra/loki/loki-config.yml`](../infra/loki/loki-config.yml)
* [`infra/promtail/promtail-config.yml`](../infra/promtail/promtail-config.yml)

Redirect-service generates or propagates request IDs and stores them with click events.
The codebase does not implement full distributed tracing or guaranteed request-ID
propagation through every service and Kafka operation.
