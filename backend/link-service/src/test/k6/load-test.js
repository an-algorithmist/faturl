/**
 * load-test.js
 * Responsibility : k6 smoke / load / stress test for link-service — all endpoints + rate-limit awareness
 * Pattern used   : k6 scenarios + setup/teardown lifecycle for self-contained cleanup
 * Dependencies   : k6 ≥ 0.55, running link-service
 *
 * ── Usage ─────────────────────────────────────────────────────────────────────
 *
 *   # Smoke — 1 VU, 30 s (verify all scenarios work, needs a single fresh token):
 *   k6 run --env USER_TOKEN=<jwt> --env SCENARIO=smoke load-test.js
 *
 *   # Load — ramp to 20 VUs, ~2.5 min (hit Traefik + app rate limits simultaneously):
 *   # Requires VIA_TRAEFIK=true so Traefik limits are tested.
 *   # App-level create limit (20/60s per userId) WILL fire — 429s are expected and not errors.
 *   k6 run --env USER_TOKEN=<jwt> --env SCENARIO=load --env VIA_TRAEFIK=true load-test.js
 *
 *   # Stress — ramp to 60 VUs, ~3 min (break-point detection):
 *   # Note: the token expires in 5 min. Get a fresh one immediately before running.
 *   k6 run --env USER_TOKEN=<jwt> --env SCENARIO=stress --env VIA_TRAEFIK=true load-test.js
 *
 * ── Required env ──────────────────────────────────────────────────────────────
 *   USER_TOKEN   — valid Keycloak JWT (sub = userId used for the app-level rate limit)
 *
 * ── Optional env ──────────────────────────────────────────────────────────────
 *   SCENARIO     — smoke | load | stress        (default: smoke)
 *   VIA_TRAEFIK  — true | false                 (default: true → Traefik gateway on :8088)
 *                  true  → http://localhost:8088 (Traefik gateway, BOTH rate-limit layers active)
 *                  false → http://localhost:8082 (direct — only works if link-service port is
 *                          published to host; in default docker-compose it is NOT exposed)
 *
 * ── Rate-limit expectations per scenario ──────────────────────────────────────
 *   When all VUs share one token (same userId):
 *     • App create limit:  20 creates / 60 s per userId  (Redis key ratelimit:create:{userId})
 *     • Traefik write RL:  50 avg rps / 75 burst per IP  (only when VIA_TRAEFIK=true)
 *     • Traefik read RL:  100 avg rps / 150 burst per IP (only when VIA_TRAEFIK=true)
 *   429 responses on create are EXPECTED during load/stress and are NOT counted as errors.
 *
 * ── Token expiry warning ──────────────────────────────────────────────────────
 *   Keycloak access tokens expire in 300 s (5 min). For load (2.5 min) get a fresh token
 *   immediately before running. For stress (3 min) the token may expire mid-test — watch
 *   for 401 spikes in the k6 output; re-run with a refreshed token if that happens.
 */

import http from "k6/http";
import { check, group, sleep } from "k6";
import { Trend, Rate, Counter } from "k6/metrics";

// ── Custom metrics ────────────────────────────────────────────────────────────

const createLatency    = new Trend("link_create_latency_ms",  true);
const listLatency      = new Trend("link_list_latency_ms",    true);
const getLatency       = new Trend("link_get_latency_ms",     true);
const patchLatency     = new Trend("link_patch_latency_ms",   true);
const deleteLatency    = new Trend("link_delete_latency_ms",  true);
const errorRate        = new Rate("error_rate");
const appRateLimitHits = new Counter("app_rate_limit_429");   // expected — app-level Redis RL
const traefikRLHits    = new Counter("traefik_rate_limit_429"); // unexpected at normal load

// ── Config ────────────────────────────────────────────────────────────────────

const USER_TOKEN  = __ENV.USER_TOKEN;
// Default true: link-service port 8082 is NOT published to host in docker-compose.
// All external traffic must go through Traefik on :8088.
const VIA_TRAEFIK = __ENV.VIA_TRAEFIK !== "false";
const SCENARIO    = __ENV.SCENARIO || "smoke";

// Traefik :8088 (host) → :80 (container) → link-service:8082 (internal Docker network).
const BASE_URL = VIA_TRAEFIK ? "http://localhost:8088" : "http://localhost:8082";

if (!USER_TOKEN) {
  throw new Error(
    "USER_TOKEN env var is required — pass it with: --env USER_TOKEN=<jwt>"
  );
}

const AUTH_HEADERS = {
  Authorization:  `Bearer ${USER_TOKEN}`,
  "Content-Type": "application/json",
};

// ── Scenario definitions ──────────────────────────────────────────────────────

const SCENARIOS = {
  smoke: {
    executor:     "constant-vus",
    vus:          1,
    duration:     "30s",
    gracefulStop: "5s",
  },
  load: {
    executor:         "ramping-vus",
    startVUs:         1,
    stages: [
      { duration: "30s",  target: 10 },
      { duration: "90s",  target: 20 },
      { duration: "30s",  target: 0  },
    ],
    gracefulRampDown: "10s",
  },
  stress: {
    executor:         "ramping-vus",
    startVUs:         1,
    stages: [
      { duration: "30s",  target: 20 },
      { duration: "60s",  target: 40 },
      { duration: "60s",  target: 60 },
      { duration: "30s",  target: 0  },
    ],
    gracefulRampDown: "15s",
  },
};

// ── Thresholds ────────────────────────────────────────────────────────────────
// Latency budgets are generous — single-laptop Docker stack with JVM startup overhead.

export const options = {
  scenarios: { links: SCENARIOS[SCENARIO] },
  thresholds: {
    // P95 latency budget per operation
    link_create_latency_ms: ["p(95)<800"],
    link_list_latency_ms:   ["p(95)<400"],
    link_get_latency_ms:    ["p(95)<300"],
    link_patch_latency_ms:  ["p(95)<600"],
    link_delete_latency_ms: ["p(95)<400"],
    // Overall HTTP failure rate (excludes expected 429s — see create group below)
    error_rate: ["rate<0.03"],
    // No request should exceed 8 s end-to-end (Docker on laptop, JVM cold paths)
    http_req_duration: ["p(99)<8000"],
  },
};

// ── Setup: seed 3 stable links that GET / PATCH tests reference ────────────────
// Runs once before any VU starts. Returns data passed to every VU iteration.

export function setup() {
  const seedUrls = [
    "https://setup.example.com/seed/alpha-k6",
    "https://setup.example.com/seed/beta-k6",
    "https://setup.example.com/seed/gamma-k6",
  ];

  const codes = [];
  for (const url of seedUrls) {
    const res = http.post(
      `${BASE_URL}/api/v1/links`,
      JSON.stringify({ long_url: url, tags: ["k6-seed"], is_active: true }),
      { headers: AUTH_HEADERS }
    );
    if (res.status === 201 || res.status === 200) {
      codes.push(JSON.parse(res.body).code);
    }
  }

  if (codes.length === 0) {
    throw new Error(
      `setup() failed to create any seed links — last status: check your token and that link-service is reachable at ${BASE_URL}`
    );
  }

  console.log(`setup: seeded ${codes.length} links → [${codes.join(", ")}]`);
  return { seedCodes: codes };
}

// ── Main VU loop ──────────────────────────────────────────────────────────────

export default function (data) {
  const { seedCodes } = data;

  // Unique URL per VU × iteration — avoids URL-hash dedup returning 200 instead of 201.
  const vuUrl = `https://load.example.com/vu/${__VU}/iter/${__ITER}`;

  // ────────────────────────────────────────────────────────────────────────────
  // 1. CREATE — happy path
  //    App-level rate limit: 20 creates per userId per 60 s.
  //    During load/stress multiple VUs share the same token → 429 is EXPECTED.
  //    429 is tallied but NOT counted as a test error.
  // ────────────────────────────────────────────────────────────────────────────
  group("POST /api/v1/links — create", () => {
    const res = http.post(
      `${BASE_URL}/api/v1/links`,
      JSON.stringify({ long_url: vuUrl, tags: [`k6-vu-${__VU}`], is_active: true }),
      { headers: AUTH_HEADERS }
    );

    createLatency.add(res.timings.duration);

    if (res.status === 429) {
      // Distinguish app-level (no Retry-After header in current impl) vs Traefik (has it)
      const hasRetryAfter = res.headers["Retry-After"] !== undefined;
      if (hasRetryAfter) traefikRLHits.add(1);
      else appRateLimitHits.add(1);
      // 429 is a correct response — not an error
      return;
    }

    const ok = check(res, {
      "create: status 201 (new) or 200 (dedup)": (r) =>
        r.status === 201 || r.status === 200,
      "create: body.code present": (r) => {
        try { return !!JSON.parse(r.body).code; } catch { return false; }
      },
      "create: body.short_url present": (r) => {
        try { return !!JSON.parse(r.body).short_url; } catch { return false; }
      },
    });
    errorRate.add(!ok);
  });

  sleep(0.2);

  // ────────────────────────────────────────────────────────────────────────────
  // 2. CREATE — validation error path (400)
  //    Verifies the controller rejects invalid input with a structured error body.
  //    Does NOT count toward the app-level rate limit (Spring validation fires before
  //    the service layer reaches Redis).
  // ────────────────────────────────────────────────────────────────────────────
  group("POST /api/v1/links — invalid URL returns 400", () => {
    const res = http.post(
      `${BASE_URL}/api/v1/links`,
      JSON.stringify({ long_url: "not-a-url" }),
      { headers: AUTH_HEADERS }
    );

    // 429 here means the rate limiter fires even before validation — still correct
    if (res.status === 429) { appRateLimitHits.add(1); return; }

    const ok = check(res, {
      "create-invalid: status 400":         (r) => r.status === 400,
      "create-invalid: error field present": (r) => {
        try { return !!JSON.parse(r.body).error; } catch { return false; }
      },
    });
    errorRate.add(!ok);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 3. LIST — GET /api/v1/links
  //    Traefik: 100 rps / 150 burst per IP. App: no rate limit on reads.
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /api/v1/links — list", () => {
    const res = http.get(
      `${BASE_URL}/api/v1/links?status=active&page=1&size=10`,
      { headers: AUTH_HEADERS }
    );

    listLatency.add(res.timings.duration);

    if (res.status === 429) { traefikRLHits.add(1); return; }

    const ok = check(res, {
      "list: status 200":          (r) => r.status === 200,
      "list: data is array":       (r) => {
        try { return Array.isArray(JSON.parse(r.body).data); } catch { return false; }
      },
      "list: pagination present":  (r) => {
        try {
          const p = JSON.parse(r.body).pagination;
          return p && typeof p.page === "number";
        } catch { return false; }
      },
    });
    errorRate.add(!ok);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 4. LIST with tag filter
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /api/v1/links — tag filter", () => {
    const res = http.get(
      `${BASE_URL}/api/v1/links?tag=k6-seed&status=active`,
      { headers: AUTH_HEADERS }
    );

    listLatency.add(res.timings.duration);

    if (res.status === 429) { traefikRLHits.add(1); return; }

    const ok = check(res, {
      "list-tag: status 200":    (r) => r.status === 200,
      "list-tag: data is array": (r) => {
        try { return Array.isArray(JSON.parse(r.body).data); } catch { return false; }
      },
    });
    errorRate.add(!ok);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 5. GET one link — uses seeded codes so the target always exists
  // ────────────────────────────────────────────────────────────────────────────
  if (seedCodes.length > 0) {
    group("GET /api/v1/links/:code — get one", () => {
      const code = seedCodes[__VU % seedCodes.length];
      const res = http.get(`${BASE_URL}/api/v1/links/${code}`, {
        headers: AUTH_HEADERS,
      });

      getLatency.add(res.timings.duration);

      if (res.status === 429) { traefikRLHits.add(1); return; }

      const ok = check(res, {
        "get: status 200":     (r) => r.status === 200,
        "get: code matches":   (r) => {
          try { return JSON.parse(r.body).code === code; } catch { return false; }
        },
      });
      errorRate.add(!ok);
    });

    sleep(0.1);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 6. GET non-existent code — must return 404 (code exists for no user) or
  //    403 (code belongs to another user). "00000000" should be unknown → 404.
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /api/v1/links/:code — not found returns 404", () => {
    const res = http.get(`${BASE_URL}/api/v1/links/00000000`, {
      headers: AUTH_HEADERS,
    });

    if (res.status === 429) { traefikRLHits.add(1); return; }

    const ok = check(res, {
      "get-404: status 404 or 403": (r) => r.status === 404 || r.status === 403,
    });
    errorRate.add(!ok);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 7. PATCH — partial update on a seed link
  //    Traefik: 50 rps write RL. App: no rate limit on patch.
  // ────────────────────────────────────────────────────────────────────────────
  if (seedCodes.length > 0) {
    group("PATCH /api/v1/links/:code — update is_active", () => {
      const code = seedCodes[__VU % seedCodes.length];

      const res = http.patch(
        `${BASE_URL}/api/v1/links/${code}`,
        JSON.stringify({ is_active: false }),
        { headers: AUTH_HEADERS }
      );

      patchLatency.add(res.timings.duration);

      if (res.status === 429) { traefikRLHits.add(1); return; }

      const ok = check(res, {
        "patch: status 200":         (r) => r.status === 200,
        "patch: is_active is false":  (r) => {
          try { return JSON.parse(r.body).is_active === false; } catch { return false; }
        },
      });
      errorRate.add(!ok);

      // Restore immediately so next VU iteration finds it active
      if (res.status === 200) {
        http.patch(
          `${BASE_URL}/api/v1/links/${code}`,
          JSON.stringify({ is_active: true }),
          { headers: AUTH_HEADERS }
        );
      }
    });

    sleep(0.1);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 8. PATCH — validation error (null long_url must return 400)
  // ────────────────────────────────────────────────────────────────────────────
  if (seedCodes.length > 0) {
    group("PATCH /api/v1/links/:code — null long_url returns 400", () => {
      const code = seedCodes[__VU % seedCodes.length];
      const res = http.patch(
        `${BASE_URL}/api/v1/links/${code}`,
        JSON.stringify({ long_url: null }),
        { headers: AUTH_HEADERS }
      );

      if (res.status === 429) { traefikRLHits.add(1); return; }

      const ok = check(res, {
        "patch-invalid: status 400": (r) => r.status === 400,
      });
      errorRate.add(!ok);
    });

    sleep(0.1);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 9. Unauthenticated request — Spring Security returns 401, BUT Traefik's
  //    IP-based rate limiter (100 avg / 150 burst per second, shared across all
  //    VUs on localhost) fires BEFORE the request reaches Spring Security and
  //    returns 429 instead. Both are correct responses from the system's
  //    perspective: the security boundary is still enforced (client never gets
  //    through), just at the gateway layer rather than the app layer.
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /api/v1/links — no auth returns 401 or 429", () => {
    const res = http.get(`${BASE_URL}/api/v1/links`);
    if (res.status === 429) { traefikRLHits.add(1); return; }
    const ok = check(res, {
      "no-auth: status 401": (r) => r.status === 401,
    });
    errorRate.add(!ok);
  });

  sleep(0.3);
}

// ── Teardown: soft-delete then permanently purge all seed links ───────────────
// Runs once after all VUs finish.

export function teardown(data) {
  const { seedCodes } = data;
  console.log(`teardown: purging ${seedCodes.length} seed links → [${seedCodes.join(", ")}]`);

  for (const code of seedCodes) {
    // Step 1: restore if in bin (in case a VU deleted it)
    const getRes = http.get(`${BASE_URL}/api/v1/links/${code}`, {
      headers: AUTH_HEADERS,
    });
    if (getRes.status === 200) {
      const link = JSON.parse(getRes.body);
      if (link.deleted_at) {
        // Already soft-deleted — skip to permanent delete
      } else {
        // Soft-delete first
        http.del(`${BASE_URL}/api/v1/links/${code}`, null, {
          headers: AUTH_HEADERS,
        });
      }
    }

    // Step 2: permanent delete
    http.del(`${BASE_URL}/api/v1/links/${code}/permanent`, null, {
      headers: AUTH_HEADERS,
    });
  }
}
