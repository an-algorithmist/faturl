# FatURL — Local Development Guide

A URL shortener built as three microservices behind a single Traefik gateway.

```
browser → Traefik :80
            ├── /{code}               → redirect-service  :8081  (Go)
            ├── /api/v1/links/**      → link-service       :8082  (Kotlin / Spring Boot)
            ├── /api/v1/analytics/**  → analytics-service  :8083  (Kotlin / Spring Boot)
            ├── /realms/**            → Keycloak            :8080
            └── /app/**  /            → frontend            :80   (React / Vite → Nginx)
```

---

## Prerequisites

| Tool | Minimum version | Purpose |
|------|----------------|---------|
| Docker | 24+ | All services run in containers |
| Docker Compose | v2.20+ (`docker compose`) | Orchestration |
| Node.js | 20 LTS | Frontend local dev only (optional) |
| Go | 1.22+ | redirect-service local dev only (optional) |
| JDK | 21 | link/analytics-service local dev only (optional) |

---

## Project Structure

```
faturl/
├── backend/
│   ├── analytics-service/   Kotlin — click analytics, TimescaleDB
│   ├── link-service/        Kotlin — link CRUD, Redis cache, Snowflake IDs
│   └── redirect-service/    Go    — hot-path redirect, read-only DB
├── frontend/                React + Vite SPA
├── infra/
│   ├── grafana/             Grafana provisioning + dashboards (observability)
│   ├── kafka/               Topic init script (runs automatically via kafka-init container)
│   ├── keycloak/            Realm import (faturl realm, faturl-spa client)
│   ├── loki/                Loki config (observability)
│   ├── postgres/            DB + user init script (runs automatically on first PostgreSQL start)
│   ├── prometheus/          Prometheus scrape config (observability)
│   ├── promtail/            Promtail config (observability)
│   └── traefik/             Static config + dynamic routing rules
├── docs/architecture/       Design documents
├── docker-compose.yml
└── .env.example
```

---

## Step 1 — Create your `.env`

```bash
cp .env.example .env
```

Open `.env` and replace every `change_me_*` value with a real secret.
The two values that need a specific format are:

```bash
# 47-bit hex — anti-enumeration XOR key for Snowflake IDs
SNOWFLAKE_SECRET_KEY=$(python3 -c "import secrets; print(hex(secrets.randbits(47)))")

# 64-char random hex — shared secret for /internal/* calls between services
INTERNAL_SHARED_SECRET=$(python3 -c "import secrets; print(secrets.token_hex(32))")
```

You can leave `KAFKA_CLUSTER_ID` as-is; it only needs to be stable across restarts of the same cluster.

---

## Step 2 — Download the GeoIP database

The analytics-service resolves IPs to country/city using the free MaxMind GeoLite2 database.

1. Register for a free account at <https://www.maxmind.com/en/geolite2/signup>
2. Download **GeoLite2-City** in `.mmdb` format
3. Copy the file here:

```bash
cp ~/Downloads/GeoLite2-City.mmdb \
   backend/analytics-service/src/main/resources/GeoLite2-City.mmdb
```

> The analytics-service starts without the database (fail-open). Country/city fields will be `null` for all clicks until the file is present and the service is restarted.

---

## Step 3 — Start the full stack

```bash
docker compose up -d
```

This starts 10 containers. First boot takes 3–5 minutes because:
- Gradle downloads dependencies and compiles the Kotlin services
- Keycloak imports the `faturl` realm on startup
- **`kafka-init`** runs `infra/kafka/create-topics.sh` automatically after Kafka is healthy — it creates the required topics (`link.clicked`, `link.lifecycle`, `link.updated`, and their DLQs), then exits
- **PostgreSQL** runs `infra/postgres/init/01-init.sh` automatically on first start — it creates the `link_db`, `keycloak_db` databases and their users

> **Note:** You do **not** need to run the init scripts manually. They are mounted into the containers and execute automatically via Docker entrypoint hooks. `kafka-init` is a one-shot container that exits after creating topics. `01-init.sh` only runs on a fresh PostgreSQL volume (first `docker compose up`).

Watch progress:

```bash
docker compose logs -f
```

---

## Step 4 — Verify everything is healthy

```bash
docker compose ps
```

All containers should show `healthy` or `running`. The expected startup order is:

```
postgresql / timescaledb / redis  →  kafka  →  kafka-init (exits 0)
                                             →  keycloak
                                             →  link-service
                                             →  redirect-service
                                             →  analytics-service
                                             →  frontend
                                             →  traefik
```

Quick smoke test:

```bash
# Traefik health
curl -s http://localhost/health          # redirect-service

# link-service
curl -s http://localhost:8082/actuator/health | python3 -m json.tool

# analytics-service
curl -s http://localhost:8083/actuator/health | python3 -m json.tool

# Keycloak
curl -s http://localhost:8080/realms/faturl | python3 -m json.tool
```

---

## Service Endpoints

| URL | Service | Notes |
|-----|---------|-------|
| `http://localhost:8088` | Frontend | React SPA (via Traefik) |
| `http://localhost:8088/{code}` | redirect-service | Public redirect (via Traefik) |
| `http://localhost:8088/preview/{code}` | redirect-service | Link preview (via Traefik) |
| `http://localhost:8088/api/v1/links` | link-service | Requires JWT (via Traefik) |
| `http://localhost:8088/api/v1/analytics` | analytics-service | Requires JWT (via Traefik) |
| `http://localhost:8080` | Keycloak | Admin console (direct) |
| `http://localhost:8090` | Traefik dashboard | Local dev only |
| `localhost:5434` | PostgreSQL | link_db + keycloak_db |
| `localhost:5433` | TimescaleDB | analytics_db |
| `localhost:6380` | Redis | |
| `localhost:9092` | Kafka | |

### Observability endpoints (with `--profile observability`)

| URL | Service | Notes |
|-----|---------|-------|
| `http://localhost:3000` | Grafana | Dashboards (admin/admin) |
| `http://localhost:9090` | Prometheus | Metrics query UI |
| `http://localhost:3100` | Loki | Log query API |

---

## Step 5 — Create your first user in Keycloak

1. Open <http://localhost:8088/admin> (Keycloak admin via Traefik — same origin as app to avoid redirect loops)
2. Log in with `admin` / the `KEYCLOAK_ADMIN_PASSWORD` from your `.env`
3. Switch realm to **faturl** (top-left dropdown)
4. Go to **Users → Add user**, fill in username + email, hit **Create**
5. Go to the **Credentials** tab → **Set password** (disable "Temporary")
6. Go to **Role mappings → Assign role** → select `user`

Now open the app at <http://localhost:8088/app> and log in.

---

## Local Frontend Development (hot-reload)

Run the Vite dev server against the Dockerised backend:

```bash
cd frontend
npm install        # first time only
npm run dev        # starts at http://localhost:3000
```

The Vite dev server is already allowed in the Traefik CORS policy, so API calls to `http://localhost` work without proxy config.

---

## Local Backend Development

Each service can be run standalone outside Docker. Use the `.env.example` in each service directory as a starting point.

### redirect-service (Go)

```bash
cd backend/redirect-service
cp .env.example .env   # edit as needed
go run ./cmd/server
```

### link-service (Kotlin)

```bash
cd backend/link-service
cp .env.example .env
./gradlew bootRun
```

### analytics-service (Kotlin)

```bash
cd backend/analytics-service
cp .env.example .env
./gradlew bootRun
```

> When running services locally, start the infrastructure containers first (without building the services):
> ```bash
> docker compose up -d postgresql timescaledb redis kafka kafka-init keycloak
> ```

---

## Running Tests

### redirect-service

```bash
cd backend/redirect-service
go test ./...
```

### link-service / analytics-service

```bash
cd backend/link-service       # or backend/analytics-service
./gradlew test
```

Integration tests use Testcontainers — Docker must be running.

---

## Observability (Optional)

The stack includes an optional **Prometheus + Grafana + Loki** observability suite for metrics, logs, and API request monitoring. It is **not started by default** — use Docker Compose profiles to opt in.

### Start with observability

```bash
docker compose --profile observability up -d
```

This adds 4 containers to the default 10:

| Container | Purpose | Port |
|-----------|---------|------|
| **Prometheus** | Scrapes metrics from all backend services + Traefik | `:9090` |
| **Grafana** | Dashboards for metrics and logs | `:3000` |
| **Loki** | Log aggregation backend | `:3100` |
| **Promtail** | Ships Docker container logs to Loki | — |

### Access Grafana

Open <http://localhost:3000> and log in with `admin` / `admin` (or set `GRAFANA_ADMIN_PASSWORD` in `.env`).

A pre-built **FatURL — Overview** dashboard is provisioned automatically with:
- Service up/down status
- HTTP request rate and P95 latency (all services)
- Redirect cache hit rate and outcome breakdown
- JVM heap usage (link-service + analytics-service)
- Traefik request rate by HTTP status code
- Live log tail (all containers)

### Observability-only commands

```bash
# Stop only observability (keep app running)
docker compose --profile observability stop prometheus grafana loki promtail

# Restart observability
docker compose --profile observability up -d prometheus grafana loki promtail

# Tear down everything including observability
docker compose --profile observability down -v
```

> **Note:** Observability data (Prometheus metrics, Grafana dashboards/settings, Loki logs) is stored in named Docker volumes (`prometheus_data`, `grafana_data`, `loki_data`) and survives `stop`/`start` cycles. Only `down -v` deletes them.

### What is being collected

**Metrics** (Prometheus scrapes every 15s):
- `redirect-service` → custom Prometheus metrics at `/metrics` (request rate, cache hits, latency histograms)
- `link-service` → Spring Boot Actuator at `/actuator/prometheus` (HTTP requests, JVM, Hikari pool, Kafka producer)
- `analytics-service` → Spring Boot Actuator at `/actuator/prometheus` (HTTP requests, JVM, Kafka consumer lag)
- `Traefik` → built-in metrics at `/metrics` (request rate by service/status, latency, open connections)

**Logs** (Promtail ships all container stdout/stderr):
- All containers in the `faturl` compose project are discovered automatically
- JSON logs are parsed and the `level` field is extracted as a label
- Query in Grafana with LogQL: `{service="link-service"} |= "error"`

---

## Common Commands

```bash
# Rebuild a single service after a code change
docker compose build link-service
docker compose up -d link-service

# Tail logs for one service
docker compose logs -f analytics-service

# Open a psql shell into link_db
docker compose exec postgresql psql -U link_user -d link_db

# Open a psql shell into analytics_db (TimescaleDB)
docker compose exec timescaledb psql -U tsdb_user -d analytics_db

# List Kafka topics (Apache Kafka image — use full path)
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list

# Flush Redis
docker compose exec redis redis-cli -a <REDIS_PASSWORD> FLUSHALL

# Teardown everything (removes containers + volumes)
docker compose down -v
```

---

## Troubleshooting

**Services exit immediately on first boot**

The Kotlin services need Kafka and Keycloak to be healthy before starting. Run `docker compose ps` and check which dependency container is still starting. Re-run `docker compose up -d` once they are healthy.

**`link-service` fails with "relation does not exist"**

Flyway migrations run on startup. If PostgreSQL was not ready, the migration may have been skipped. Restart the service:
```bash
docker compose restart link-service
```

**Keycloak is stuck on "Importing realm"**

This is normal on first boot and can take 60–90 seconds. Wait and check:
```bash
docker compose logs -f keycloak
```

**GeoIP data is missing (country/city always null)**

The `.mmdb` file was not found at startup. Copy the file and restart the analytics-service:
```bash
docker compose restart analytics-service
```

**Port conflict on :80 or :8080**

Stop any local Nginx, Apache, or other Keycloak instance, then re-run `docker compose up -d`.

**`docker compose` command not found**

You are on Docker Compose v1 (`docker-compose`). Upgrade to Docker Desktop or install the Compose v2 plugin:
```bash
sudo apt-get install docker-compose-plugin
```
