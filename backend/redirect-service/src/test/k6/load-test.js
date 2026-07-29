/**
 * load-test.js
 * Responsibility : k6 smoke / load / stress test for redirect-service public endpoints
 * Pattern used   : k6 scenarios + setup/teardown — seeds links via link-service, tests via redirect-service
 * Dependencies   : k6 ≥ 0.55, full stack running (Traefik :8088, link-service, redirect-service)
 *
 * ── Rate-limit architecture (two independent layers) ─────────────────────────
 *
 *   TRAEFIK (IP-based — all VUs on localhost share one bucket):
 *     GET  /{code}           → rate-100rps  (100 avg / 150 burst per second)
 *     GET  /preview/{code}   → rate-100rps  (100 avg / 150 burst per second)
 *     POST /unlock/{code}    → rate-10rps   (10  avg /  20 burst per second)  ← tightest
 *
 *   APPLICATION (per-code brute-force guard — Redis key unlock_failures:{code}):
 *     POST /unlock/{code}    → 30 wrong-password attempts per 60 s per code
 *     429s from this layer include Retry-After: 60 and a JSON too_many_requests error
 *
 *   At high VU counts (load/stress), Traefik 429s are expected and excluded from error_rate.
 *   The unlock endpoint will Traefik-limit first at just 10 rps — the test intentionally probes this.
 *
 * ── Usage ─────────────────────────────────────────────────────────────────────
 *
 *   # Smoke — 1 VU, 30 s (verify all scenarios work end-to-end):
 *   k6 run --env USER_TOKEN=<jwt> --env SCENARIO=smoke load-test.js
 *
 *   # Load — ramp to 20 VUs, ~2.5 min (normal traffic simulation):
 *   k6 run --env USER_TOKEN=<jwt> --env SCENARIO=load load-test.js
 *
 *   # Stress — ramp to 60 VUs, ~3 min (find Traefik RL trigger point):
 *   k6 run --env USER_TOKEN=<jwt> --env SCENARIO=stress load-test.js
 *
 *   # Read-only preview/health checks — requires public and protected codes, in that order:
 *   k6 run --env SCENARIO=stress --env READ_ONLY=true \
 *     --env SEED_CODES=public01,protect1 load-test.js
 *
 * ── Required env ──────────────────────────────────────────────────────────────
 *   USER_TOKEN    — Keycloak JWT (used only in setup/teardown to create/delete seed links
 *                   via link-service; redirect-service itself has no auth)
 *                   Not required for READ_ONLY runs with two valid SEED_CODES.
 *
 * ── Optional env ──────────────────────────────────────────────────────────────
 *   SCENARIO      — smoke | load | stress      (default: smoke)
 *   READ_ONLY     — true | false               (default: false; true skips redirects and unlocks)
 *   SEED_CODES    — exactly two comma-separated pre-existing codes: public,protected
 *                   e.g. --env SEED_CODES=abc12345,def67890
 *                   Useful for re-running without consuming the create rate limit.
 *   GATEWAY_URL   — defaults to http://localhost:8088 (Traefik)
 *   LINK_API_URL  — defaults to http://localhost:8088 (link-service via Traefik for setup)
 *   UNLOCK_PASS   — password for the password-protected seed link (default: k6testpass)
 */

import http from "k6/http";
import { check, group, sleep } from "k6";
import { Trend, Rate, Counter } from "k6/metrics";

// ── Custom metrics ────────────────────────────────────────────────────────────

const redirectLatency = new Trend("redirect_latency_ms", true);
const previewLatency  = new Trend("preview_latency_ms",  true);
const unlockLatency   = new Trend("unlock_latency_ms",   true);
const errorRate       = new Rate("error_rate");
const traefikRL       = new Counter("traefik_rate_limit_429");
const appRL           = new Counter("app_rate_limit_429");
const unexpectedRL    = new Counter("unexpected_rate_limit_429");
const healthErrorRate = new Rate("health_error_rate");
const cleanupErrors   = new Counter("cleanup_errors");
const redirectSuccesses = new Counter("redirect_successes");
const previewSuccesses  = new Counter("preview_successes");
const unlockSuccesses   = new Counter("unlock_successes");

// ── Config ────────────────────────────────────────────────────────────────────

const GATEWAY_URL  = __ENV.GATEWAY_URL  || "http://localhost:8088";
const LINK_API_URL = __ENV.LINK_API_URL || "http://localhost:8088";
const SCENARIO     = __ENV.SCENARIO     || "smoke";
const READ_ONLY    = __ENV.READ_ONLY    === "true";
const UNLOCK_PASS  = __ENV.UNLOCK_PASS  || "k6testpass";
const USER_TOKEN   = __ENV.USER_TOKEN   || "";
const SEED_CODES_ENV = __ENV.SEED_CODES || "";
const CODE_PATTERN = /^[A-Za-z0-9]{8}$/;
const SEED_CODES = SEED_CODES_ENV
  ? SEED_CODES_ENV.split(",").map((code) => code.trim())
  : [];

if (SEED_CODES.length > 0 && (SEED_CODES.length !== 2 || SEED_CODES.some((code) => !CODE_PATTERN.test(code)))) {
  throw new Error("SEED_CODES must contain exactly two valid 8-character alphanumeric codes: public,protected.");
}

if (READ_ONLY && SEED_CODES.length !== 2) {
  throw new Error("READ_ONLY=true requires exactly two SEED_CODES: public,protected.");
}

if (!READ_ONLY && SEED_CODES.length > 0) {
  throw new Error("SEED_CODES can only be used with READ_ONLY=true to avoid mutating pre-existing links.");
}

if (!USER_TOKEN && SEED_CODES.length === 0) {
  throw new Error(
    "USER_TOKEN is required for setup/teardown unless SEED_CODES is provided.\n" +
    "Pass with: --env USER_TOKEN=<jwt>"
  );
}

const LINK_AUTH_HEADERS = {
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

if (!SCENARIOS[SCENARIO]) {
  throw new Error(`SCENARIO must be one of: ${Object.keys(SCENARIOS).join(", ")}`);
}

// ── Thresholds ────────────────────────────────────────────────────────────────
// redirect-service is Go — much tighter latency budgets than Spring Boot.

const thresholds = {
  redirect_latency_ms: ["p(95)<200"],
  preview_latency_ms:  ["p(95)<200"],
  unlock_latency_ms:   ["p(95)<1000"], // bcrypt cost-12 ~200-300ms + gateway queuing
  error_rate:          SCENARIO === "smoke" ? ["rate==0"] : ["rate<0.02"],
  health_error_rate:   ["rate==0"],
  cleanup_errors:      ["count==0"],
  preview_successes:     ["count>0"],
  http_req_duration:   ["p(99)<3000"],
};

if (!READ_ONLY) {
  thresholds.redirect_successes = ["count>0"];
  thresholds.unlock_successes = ["count>0"];
}

if (SCENARIO === "smoke") {
  thresholds.checks = ["rate==1"];
  thresholds.unexpected_rate_limit_429 = ["count==0"];
}

export const options = {
  scenarios: { redirect: SCENARIOS[SCENARIO] },
  thresholds,
};

// ── Setup ─────────────────────────────────────────────────────────────────────
// Runs once before VUs start. Creates:
//   1. A normal public link   → code used for GET /{code} and /preview/{code}
//   2. A password-protected link → code used for POST /unlock/{code}
// Returns codes to all VU iterations via the data object.

export function setup() {
  // Use pre-existing codes if provided
  if (SEED_CODES.length === 2) {
    console.log(`setup: using provided SEED_CODES → [${SEED_CODES.join(", ")}]`);
    return { publicCode: SEED_CODES[0], protectedCode: SEED_CODES[1], ownedCodes: [] };
  }

  const runId = `${Date.now()}-${Math.floor(Math.random() * 1000000000)}`;
  const ownedCodes = [];

  try {
    const publicRes = http.post(
      `${LINK_API_URL}/api/v1/links`,
      JSON.stringify({
        long_url: `https://setup.example.com/redirect-k6-public-${runId}`,
        tags:     ["k6-redirect-seed"],
        is_active: true,
      }),
      { headers: LINK_AUTH_HEADERS }
    );
    const publicCode = parseCreatedCode(publicRes, "public");
    if (publicRes.status === 201) ownedCodes.push(publicCode);

    const protectedRes = http.post(
      `${LINK_API_URL}/api/v1/links`,
      JSON.stringify({
        long_url:  `https://setup.example.com/redirect-k6-protected-${runId}`,
        tags:      ["k6-redirect-seed"],
        is_active: true,
        password:  UNLOCK_PASS,
      }),
      { headers: LINK_AUTH_HEADERS }
    );
    const protectedCode = parseCreatedCode(protectedRes, "protected");
    if (protectedRes.status === 201) ownedCodes.push(protectedCode);

    console.log(`setup: public=${publicCode}  protected=${protectedCode}`);
    return { publicCode, protectedCode, ownedCodes };
  } catch (error) {
    cleanupOwnedCodes(ownedCodes, "partial setup");
    throw error;
  }
}

function parseCreatedCode(response, label) {
  if (response.status !== 201 && response.status !== 200) {
    throw new Error(`setup: failed to create ${label} seed link — HTTP ${response.status}: ${response.body}`);
  }

  let code;
  try {
    code = JSON.parse(response.body).code;
  } catch {
    throw new Error(`setup: ${label} seed response was not valid JSON: ${response.body}`);
  }
  if (!CODE_PATTERN.test(code || "")) {
    throw new Error(`setup: ${label} seed response contained invalid code: ${code}`);
  }
  return code;
}

function recordRateLimit(response) {
  if (response.status !== 429) return false;

  let applicationLimited = false;
  try {
    applicationLimited = JSON.parse(response.body).error === "too_many_requests";
  } catch {
    applicationLimited = false;
  }

  if (applicationLimited) appRL.add(1);
  else traefikRL.add(1);

  if (SCENARIO === "smoke") {
    unexpectedRL.add(1);
    errorRate.add(true);
  }
  return true;
}

function cleanupOwnedCodes(codes, reason) {
  for (const code of codes) {
    const softDelete = http.del(`${LINK_API_URL}/api/v1/links/${code}`, null, { headers: LINK_AUTH_HEADERS });
    if (softDelete.status === 404) continue;
    if (softDelete.status !== 204) {
      cleanupErrors.add(1);
      console.error(`cleanup (${reason}): soft-delete ${code} failed with HTTP ${softDelete.status}`);
      continue;
    }

    const permanentDelete = http.del(
      `${LINK_API_URL}/api/v1/links/${code}/permanent`,
      null,
      { headers: LINK_AUTH_HEADERS }
    );
    if (permanentDelete.status !== 204 && permanentDelete.status !== 404) {
      cleanupErrors.add(1);
      console.error(`cleanup (${reason}): permanent delete ${code} failed with HTTP ${permanentDelete.status}`);
    }
  }
}

// ── Main VU loop ──────────────────────────────────────────────────────────────

export default function (data) {
  const { publicCode, protectedCode } = data;
  redirectSuccesses.add(0);
  previewSuccesses.add(0);
  unlockSuccesses.add(0);

  // ────────────────────────────────────────────────────────────────────────────
  // 1. GET /{code} — redirect (happy path)
  //    Traefik: rate-100rps. No JWT needed.
  //    302 → Location header. Redirect following is disabled for this request.
  // ────────────────────────────────────────────────────────────────────────────
  if (!READ_ONLY) {
    group("GET /{code} — redirect happy path", () => {
      const res = http.get(`${GATEWAY_URL}/${publicCode}`, {
        redirects: 0,  // don't follow the 302 — we just verify the header
      });

      if (recordRateLimit(res)) return;

      redirectLatency.add(res.timings.duration);

      const ok = check(res, {
        "redirect: status 302":                (r) => r.status === 302,
        "redirect: Location header present":   (r) => !!r.headers["Location"],
        "redirect: Cache-Control is no-store": (r) => r.headers["Cache-Control"] === "no-store",
      });
      errorRate.add(!ok);
      if (ok) redirectSuccesses.add(1);
    });

    sleep(0.1);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 2. GET /{code} — non-existent code returns 404
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /{code} — not found returns 404", () => {
    const res = http.get(`${GATEWAY_URL}/00000000`, { redirects: 0 });

    if (recordRateLimit(res)) return;

    const ok = check(res, {
      "redirect-404: status 404": (r) => r.status === 404,
      "redirect-404: error field present": (r) => {
        try { return !!JSON.parse(r.body).error; } catch { return false; }
      },
    });
    errorRate.add(!ok);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 3. GET /preview/{code} — metadata, no redirect, no click count
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /preview/{code} — preview public link", () => {
    const res = http.get(`${GATEWAY_URL}/preview/${publicCode}`);

    if (recordRateLimit(res)) return;

    previewLatency.add(res.timings.duration);

    const ok = check(res, {
      "preview: status 200":                  (r) => r.status === 200,
      "preview: code matches":                (r) => {
        try { return JSON.parse(r.body).code === publicCode; } catch { return false; }
      },
      "preview: destination_url present":     (r) => {
        try { return !!JSON.parse(r.body).destination_url; } catch { return false; }
      },
      "preview: is_password_protected false": (r) => {
        try { return JSON.parse(r.body).is_password_protected === false; } catch { return false; }
      },
      "preview: created_at is RFC3339":       (r) => {
        try { return !!Date.parse(JSON.parse(r.body).created_at); } catch { return false; }
      },
    });
    errorRate.add(!ok);
    if (ok) previewSuccesses.add(1);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 4. GET /preview/{code} — password-protected link hides destination_url
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /preview/{code} — protected link hides destination_url", () => {
    const res = http.get(`${GATEWAY_URL}/preview/${protectedCode}`);

    if (recordRateLimit(res)) return;

    const ok = check(res, {
      "preview-protected: status 200":                   (r) => r.status === 200,
      "preview-protected: is_password_protected true":   (r) => {
        try { return JSON.parse(r.body).is_password_protected === true; } catch { return false; }
      },
      "preview-protected: destination_url is null":      (r) => {
        try { return JSON.parse(r.body).destination_url === null; } catch { return false; }
      },
    });
    errorRate.add(!ok);
    if (ok) previewSuccesses.add(1);
  });

  sleep(0.1);

  // ────────────────────────────────────────────────────────────────────────────
  // 5. GET /{code} — password-protected link redirects to /app/unlock/{code}
  // ────────────────────────────────────────────────────────────────────────────
  if (!READ_ONLY) {
    group("GET /{code} — protected link redirects to unlock page", () => {
      const res = http.get(`${GATEWAY_URL}/${protectedCode}`, { redirects: 0 });

      if (recordRateLimit(res)) return;

      const ok = check(res, {
        "redirect-protected: status 302":          (r) => r.status === 302,
        "redirect-protected: Location is /app/unlock": (r) =>
          (r.headers["Location"] || "").includes("/app/unlock/"),
      });
      errorRate.add(!ok);
      if (ok) redirectSuccesses.add(1);
    });

    sleep(0.1);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 6. POST /unlock/{code} — unlock tests (skipped in READ_ONLY mode)
  //    Traefik: rate-10rps (tightest limit in the system).
  //    App: 30 wrong-password attempts per 60 s per code.
  //    At ≥ 10 VUs the Traefik limit WILL fire — 429s are expected.
  // ────────────────────────────────────────────────────────────────────────────
  if (!READ_ONLY) {
    // 6a. Correct password — should return 200 with redirect_url
    group("POST /unlock/{code} — correct password returns 200", () => {
      const res = http.post(
        `${GATEWAY_URL}/unlock/${protectedCode}`,
        JSON.stringify({ password: UNLOCK_PASS }),
        { headers: { "Content-Type": "application/json" } }
      );

      if (recordRateLimit(res)) return;

      unlockLatency.add(res.timings.duration);

      const ok = check(res, {
        "unlock-ok: status 200":                (r) => r.status === 200,
        "unlock-ok: redirect_url present":      (r) => {
          try { return !!JSON.parse(r.body).redirect_url; } catch { return false; }
        },
        "unlock-ok: redirect_url is valid URL": (r) => {
          try {
            const u = JSON.parse(r.body).redirect_url;
            return u && u.startsWith("http");
          } catch { return false; }
        },
      });
      errorRate.add(!ok);
      if (ok) unlockSuccesses.add(1);
    });

    sleep(0.2);

    // 6b. Wrong password — should return 403
    group("POST /unlock/{code} — wrong password returns 403", () => {
      const res = http.post(
        `${GATEWAY_URL}/unlock/${protectedCode}`,
        JSON.stringify({ password: "wrong-password-k6" }),
        { headers: { "Content-Type": "application/json" } }
      );

      if (recordRateLimit(res)) return;

      const ok = check(res, {
        "unlock-wrong: status 403": (r) => r.status === 403,
        "unlock-wrong: error is invalid_password": (r) => {
          try { return JSON.parse(r.body).error === "invalid_password"; } catch { return false; }
        },
      });
      errorRate.add(!ok);
    });

    sleep(0.2);

    // 6c. Missing password — should return 400
    group("POST /unlock/{code} — missing password returns 400", () => {
      const res = http.post(
        `${GATEWAY_URL}/unlock/${protectedCode}`,
        JSON.stringify({}),
        { headers: { "Content-Type": "application/json" } }
      );

      if (recordRateLimit(res)) return;

      const ok = check(res, {
        "unlock-nopass: status 400":              (r) => r.status === 400,
        "unlock-nopass: error is validation_failed": (r) => {
          try { return JSON.parse(r.body).error === "validation_failed"; } catch { return false; }
        },
      });
      errorRate.add(!ok);
    });

    sleep(0.2);

    // 6d. POST /unlock/{code} on a non-password-protected link → 400
    //     error = "This link is not password-protected." (service-level 400, distinct from validation_failed)
    group("POST /unlock/{code} — public link returns 400 not-password-protected", () => {
      const res = http.post(
        `${GATEWAY_URL}/unlock/${publicCode}`,
        JSON.stringify({ password: "anypassword" }),
        { headers: { "Content-Type": "application/json" } }
      );

      if (recordRateLimit(res)) return;

      const ok = check(res, {
        "unlock-notprotected: status 400": (r) => r.status === 400,
        "unlock-notprotected: error message correct": (r) => {
          try {
            const body = JSON.parse(r.body);
            return body.error === "This link is not password-protected.";
          } catch { return false; }
        },
      });
      errorRate.add(!ok);
    });

    sleep(0.2);
  }

  // ────────────────────────────────────────────────────────────────────────────
  // 7. GET /health — redirect-service health check
  //    Routed via Traefik rule: Method(`GET`) && Path(`/health`) → redirect-service-svc
  //    at priority 95 (overrides frontend catch-all at priority 10).
  //    A routing misconfiguration here can return 200 HTML from the frontend (nginx),
  //    which is caught by the JSON parse guard and fails health_error_rate.
  // ────────────────────────────────────────────────────────────────────────────
  group("GET /health — health check", () => {
    const res = http.get(`${GATEWAY_URL}/health`);
    recordRateLimit(res);

    const ok = check(res, {
      "health: status 200":              (r) => r.status === 200,
      "health: status field is ok":      (r) => {
        try { return JSON.parse(r.body).status === "ok"; } catch { return false; }
      },
      "health: db is connected":         (r) => {
        try { return JSON.parse(r.body).db === "connected"; } catch { return false; }
      },
      "health: uptime is positive int":  (r) => {
        try { return JSON.parse(r.body).uptime > 0; } catch { return false; }
      },
    });
    errorRate.add(!ok);
    healthErrorRate.add(!ok);
  });

  sleep(0.3);
}

// ── Teardown ──────────────────────────────────────────────────────────────────
// Runs once after all VUs finish. Soft-deletes then permanently purges seed links.

export function teardown(data) {
  if (!data.ownedCodes || data.ownedCodes.length === 0) {
    console.log("teardown: skipped — no links were created by this run");
    return;
  }

  console.log(`teardown: purging ${data.ownedCodes.length} seed links → [${data.ownedCodes.join(", ")}]`);
  cleanupOwnedCodes(data.ownedCodes, "teardown");
}
