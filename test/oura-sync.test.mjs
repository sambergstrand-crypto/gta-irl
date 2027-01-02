// Direct Oura sync: derivation, cache, token rotation, bot-only auth, weight, pre-cutover fallback.
// Run: node --test test/oura-sync.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import L from "../lib.js";

const dir = await mkdtemp(path.join(tmpdir(), "lh-oura-"));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL_ENV;
process.env.BOT_SECRET = "bot-secret-0123456789abcdef";
process.env.SESSION_SECRET = "test-session-value-123";
process.env.OURA_CLIENT_ID = "oura-client-id";
process.env.OURA_CLIENT_SECRET = "oura-client-secret";
process.env.OURA_TOKEN_KEY = "oura-token-key-0123456789abcdef";
process.env.OURA_SYNC_TIMEOUT_MS = "250";
process.env.OURA_CACHE_MS = "720000";

const { signValue } = await import("../api/_lib/core.mjs");
const { getJSON, putJSON } = await import("../api/_lib/store.mjs");
const { default: health } = await import("../api/health.mjs");
const {
  deriveHudDays,
  isOvernightSleep,
  isoBoise,
  pyRound,
  applyGymRecoveryNote,
  lowReadiness
} = await import("../api/_lib/oura.mjs");
const { default: missions } = await import("../api/missions.mjs");

const SECRET = process.env.BOT_SECRET;
const TZ = "America/Boise";
const today = L.hZone(Date.now(), TZ).day;
const TOKEN_URL = "https://moi.ouraring.com/oauth/v2/ext/oauth-token";
const API_BASE = "https://api.ouraring.com/v2/usercollection";

function res() {
  return { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.raw = s; this.json = JSON.parse(s); } };
}
async function call(req) {
  const r = res();
  await health(req, r);
  return r;
}
const cookie = () => `lh_session=${signValue(process.env.SESSION_SECRET, 864e5)}`;
const auth = () => ({ authorization: `Bearer ${SECRET}` });
const owner = () => ({ cookie: cookie() });

const seedTokens = (extra = {}) => ({
  token_type: "bearer",
  access_token: "access-old",
  refresh_token: "refresh-old",
  scope: "daily",
  claims: { sub: "oura-user" },
  expires_in: 86400,
  obtained_at: Math.floor(Date.now() / 1000) - 60,
  expires_at: Math.floor(Date.now() / 1000) + 86000,
  ...extra
});

const snapshot = (extra = {}) => ({
  updated: "2026-12-26T07:05:00-07:00",
  days: [{
    day: "2026-12-26",
    readiness: 84,
    sleep: 81,
    bedtimeStart: "2026-12-25T22:18:00-07:00",
    bedtimeEnd: "2026-12-26T06:32:00-07:00",
    steps: 8420
  }],
  weight: { latestLb: 184.8, delta7dLb: -0.6, asOf: "2026-12-26" },
  ...extra
});

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body)
  };
}

function installFetch(handler) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const href = String(url);
    calls.push({ href, opts });
    return handler(href, opts, calls);
  };
  return {
    calls,
    restore() { globalThis.fetch = orig; }
  };
}

function ouraApiHandler({ sleepScore = 81, readiness = 84, steps = 9100, bedtimeStart, bedtimeEnd, type = "long_sleep", total = 28800, day = today } = {}) {
  const start = bedtimeStart || `${L.hAdd(day, -1)}T22:18:00-07:00`;
  const end = bedtimeEnd || `${day}T06:32:00-07:00`;
  return async (href) => {
    if (href.startsWith(TOKEN_URL)) {
      return jsonResponse(200, {
        token_type: "bearer",
        access_token: "access-new",
        refresh_token: "refresh-new",
        expires_in: 86400,
        scope: "daily"
      });
    }
    if (href.includes("/daily_sleep")) return jsonResponse(200, { data: [{ day, score: sleepScore }], next_token: null });
    if (href.includes("/daily_readiness")) return jsonResponse(200, { data: [{ day, score: readiness }], next_token: null });
    if (href.includes("/daily_activity")) return jsonResponse(200, { data: [{ day, steps }], next_token: null });
    if (href.includes("/sleep?" ) || href.endsWith("/sleep") || href.includes("/sleep&") || /\/sleep\?/.test(href)) {
      return jsonResponse(200, {
        data: [{ day, type, bedtime_start: start, bedtime_end: end, total_sleep_duration: total }],
        next_token: null
      });
    }
    throw new Error("unexpected fetch " + href);
  };
}

async function resetStore() {
  await putJSON("health.json", L.hNew(today));
  await putJSON("oura-tokens.json", null);
  await putJSON("oura-sync.json", null);
}

test("derivation matches the bot overnight rules, Boise timestamps, and 14-day window", () => {
  assert.equal(isoBoise("2026-12-26T05:18:00Z"), "2026-12-25T22:18:00-07:00");
  assert.equal(isoBoise("2026-07-04T12:00:00Z"), "2026-07-04T06:00:00-06:00");
  assert.equal(isoBoise("not-a-time"), null);
  assert.equal(pyRound(84.5), 84);
  assert.equal(pyRound(85.5), 86);
  assert.equal(pyRound(84.4), 84);

  assert.equal(isOvernightSleep({ sleep_score: 0 }), true);
  assert.equal(isOvernightSleep({ sleep_type: "long_sleep" }), true);
  assert.equal(isOvernightSleep({ total_sleep_sec: 10800, bedtime_start: "2026-12-26T02:00:00Z" }), true);
  assert.equal(isOvernightSleep({ total_sleep_sec: 10800, bedtime_start: "2026-12-26T20:00:00Z" }), false);
  assert.equal(isOvernightSleep({ sleep_type: "sleep", total_sleep_sec: 3600, bedtime_start: "2026-12-26T21:00:00Z" }), false);

  const day = "2026-12-27";
  const storeDays = {
    "2026-12-13": { sleep_score: 70, readiness_score: 70, steps: 1000, sleep_type: "long_sleep", bedtime_start: "2026-12-12T22:00:00-07:00", bedtime_end: "2026-12-13T06:00:00-07:00", total_sleep_sec: 28000 },
    "2026-12-14": { sleep_score: 80.5, readiness_score: 81.5, steps: 8420.9, sleep_type: "long_sleep", bedtime_start: "2026-12-14T05:18:00Z", bedtime_end: "2026-12-14T13:32:00Z", total_sleep_sec: 28800 },
    "2026-12-20": { sleep_type: "sleep", total_sleep_sec: 2400, bedtime_start: "2026-12-20T21:00:00Z", bedtime_end: "2026-12-20T21:40:00Z", steps: 5000, readiness_score: 90 },
    "2026-12-27": { readiness_score: 77, steps: 1200 }
  };
  const days = deriveHudDays(storeDays, day);
  assert.deepEqual(days.map((d) => d.day), ["2026-12-14", "2026-12-20", "2026-12-27"]);
  assert.deepEqual(days[0], {
    day: "2026-12-14",
    readiness: 82,
    sleep: 80,
    bedtimeStart: "2026-12-13T22:18:00-07:00",
    bedtimeEnd: "2026-12-14T06:32:00-07:00",
    steps: 8420
  });
  assert.deepEqual(days[1], {
    day: "2026-12-20",
    readiness: null,
    sleep: null,
    bedtimeStart: null,
    bedtimeEnd: null,
    steps: 5000
  });
  assert.deepEqual(days[2], {
    day: "2026-12-27",
    readiness: null,
    sleep: null,
    bedtimeStart: null,
    bedtimeEnd: null,
    steps: 1200
  });
});

test("pre-cutover owner GET leaves the bot snapshot alone and never calls Oura", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot() });
  const mock = installFetch(async (href) => { throw new Error("oura should not be called: " + href); });
  try {
    const ownerGet = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(ownerGet.statusCode, 200);
    assert.equal(ownerGet.json.oura.days[0].steps, 8420);
    assert.equal(ownerGet.json.oura.weight.latestLb, 184.8);
    assert.equal(mock.calls.length, 0);

    const botPost = await call({ method: "POST", headers: auth(), body: { oura: snapshot({ days: [{ ...snapshot().days[0], steps: 1111, readiness: 60 }] }) } });
    assert.equal(botPost.statusCode, 200);
    assert.equal((await getJSON("health.json")).oura.days[0].steps, 1111);
    assert.equal((await getJSON("health.json")).oura.days[0].readiness, 60);
  } finally {
    mock.restore();
  }
});

test("bot-only oura routes reject the browser session and a wrong bearer", async () => {
  await resetStore();
  const session = await call({ method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  assert.equal(session.statusCode, 401);
  const locked = await call({ method: "GET", headers: owner(), url: "/api/health?route=oura", query: { route: "oura" } });
  assert.equal(locked.statusCode, 401);
  const wrong = await call({ method: "GET", headers: { authorization: "Bearer not-the-secret" }, url: "/api/health?route=oura", query: { route: "oura" } });
  assert.equal(wrong.statusCode, 401);
  const accessSession = await call({ method: "GET", headers: owner(), url: "/api/health?route=oura-access", query: { route: "oura-access" } });
  assert.equal(accessSession.statusCode, 401);
  assert.equal(await getJSON("oura-tokens.json"), null);
});

test("bot can seed tokens once, read status without secrets, and fetch a short-lived access token", async () => {
  await resetStore();
  const seeded = await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  assert.equal(seeded.statusCode, 200);
  assert.equal(seeded.json.ok, true);
  assert.equal(seeded.json.configured, true);
  assert.equal("refresh_token" in seeded.json, false);
  assert.equal("access_token" in seeded.json, false);
  const disk = await readFile(path.join(dir, "oura-tokens.json"), "utf8");
  assert.equal(disk.includes("refresh-old"), false);
  assert.equal(disk.includes("access-old"), false);

  const again = await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens({ refresh_token: "refresh-other" }) });
  assert.equal(again.statusCode, 409);

  const status = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" } });
  assert.equal(status.statusCode, 200);
  assert.equal(status.json.configured, true);
  assert.equal(status.json.clientId, true);
  assert.equal(status.json.clientSecret, true);
  assert.equal(typeof status.json.expires_at, "number");
  assert.equal("refresh_token" in status.json, false);
  assert.equal("access_token" in status.json, false);
  assert.equal(JSON.stringify(status.json).includes("refresh-old"), false);

  const access = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } });
  assert.equal(access.statusCode, 200);
  assert.equal(access.json.access_token, "access-old");
  assert.equal(access.json.expires_at, seedTokens().expires_at);
  assert.equal("refresh_token" in access.json, false);
});

test("refresh rotates the single-use token, persists it immediately, and never returns the refresh token", async () => {
  await resetStore();
  const expired = seedTokens({ expires_at: Math.floor(Date.now() / 1000) - 10, obtained_at: Math.floor(Date.now() / 1000) - 90000 });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: expired });
  let refreshCalls = 0;
  const mock = installFetch(async (href, opts) => {
    if (!href.startsWith(TOKEN_URL)) throw new Error("unexpected " + href);
    refreshCalls += 1;
    const body = String(opts.body || "");
    assert.match(body, /refresh_token=refresh-old/);
    assert.match(body, /client_id=oura-client-id/);
    return jsonResponse(200, { token_type: "bearer", access_token: "access-new", refresh_token: "refresh-new", expires_in: 3600, scope: "daily" });
  });
  try {
    const access = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } });
    assert.equal(access.statusCode, 200);
    assert.equal(access.json.access_token, "access-new");
    assert.equal("refresh_token" in access.json, false);
    assert.equal(refreshCalls, 1);
    const disk = await readFile(path.join(dir, "oura-tokens.json"), "utf8");
    assert.equal(disk.includes("refresh-old"), false);
    assert.equal(disk.includes("refresh-new"), false);
    assert.equal(disk.includes("access-new"), false);

    const again = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } });
    assert.equal(again.json.access_token, "access-new");
    assert.equal(refreshCalls, 1);
  } finally {
    mock.restore();
  }
});

test("concurrent refreshes spend the refresh token only once", async () => {
  await resetStore();
  const expired = seedTokens({ expires_at: Math.floor(Date.now() / 1000) - 10 });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: expired });
  let refreshCalls = 0;
  const seen = new Set();
  const mock = installFetch(async (href, opts) => {
    if (!href.startsWith(TOKEN_URL)) throw new Error("unexpected " + href);
    const body = String(opts.body || "");
    const token = /refresh_token=([^&]+)/.exec(body)?.[1];
    if (seen.has(token)) return jsonResponse(400, { error: "invalid_grant" });
    seen.add(token);
    refreshCalls += 1;
    await new Promise((r) => setTimeout(r, 40));
    return jsonResponse(200, { token_type: "bearer", access_token: "access-concurrent", refresh_token: "refresh-concurrent", expires_in: 3600 });
  });
  try {
    const [a, b] = await Promise.all([
      call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } }),
      call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } })
    ]);
    assert.equal(a.statusCode, 200);
    assert.equal(b.statusCode, 200);
    assert.equal(a.json.access_token, "access-concurrent");
    assert.equal(b.json.access_token, "access-concurrent");
    assert.equal(refreshCalls, 1);
  } finally {
    mock.restore();
  }
});

test("owner GET fills oura.days from mocked Oura data, caches, and preserves bot weight", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot({ days: [{ ...snapshot().days[0], day: today, steps: 10 }] }) });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  const mock = installFetch(ouraApiHandler({ day: today, steps: 9100, readiness: 84, sleepScore: 81 }));
  try {
    const first = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(first.statusCode, 200);
    const row = first.json.oura.days.find((d) => d.day === today);
    assert.equal(row.steps, 9100);
    assert.equal(row.readiness, 84);
    assert.equal(row.sleep, 81);
    assert.equal(row.bedtimeStart, `${L.hAdd(today, -1)}T22:18:00-07:00`);
    assert.equal(row.bedtimeEnd, `${today}T06:32:00-07:00`);
    assert.equal(first.json.oura.weight.latestLb, 184.8);
    const fetches = mock.calls.filter((c) => c.href.startsWith(API_BASE)).length;
    assert.ok(fetches >= 4);

    const second = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(second.json.oura.days.find((d) => d.day === today).steps, 9100);
    assert.equal(mock.calls.filter((c) => c.href.startsWith(API_BASE)).length, fetches);

    const status = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" } });
    assert.equal(status.json.lastSync.ok, true);
    assert.equal(typeof status.json.lastSync.at, "string");
  } finally {
    mock.restore();
  }
});

test("Oura failure or slowness returns the last stored snapshot without breaking GET", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot() });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });

  const fail = installFetch(async () => jsonResponse(503, { error: "down" }));
  try {
    const got = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(got.statusCode, 200);
    assert.equal(got.json.oura.days[0].steps, 8420);
    const status = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" } });
    assert.equal(status.json.lastSync.ok, false);
  } finally {
    fail.restore();
  }

  await putJSON("oura-sync.json", null);
  const hang = installFetch(() => new Promise(() => {}));
  try {
    const started = Date.now();
    const got = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(got.statusCode, 200);
    assert.equal(got.json.oura.days[0].steps, 8420);
    assert.ok(Date.now() - started < 2000);
  } finally {
    hang.restore();
  }
});

test("after cutover a later older bot oura POST updates weight and keeps fresher direct days", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot({ updated: "2026-12-26T07:05:00-07:00" }) });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  const mock = installFetch(ouraApiHandler({ day: today, steps: 9100 }));
  try {
    const synced = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(synced.json.oura.days.find((d) => d.day === today).steps, 9100);
    const freshUpdated = synced.json.oura.updated;

    const older = await call({
      method: "POST",
      headers: auth(),
      body: { oura: snapshot({ updated: "2026-12-26T07:05:00-07:00", days: [{ ...snapshot().days[0], steps: 12 }], weight: { latestLb: 183.2, delta7dLb: -1.1, asOf: today } }) }
    });
    assert.equal(older.statusCode, 200);
    const saved = await getJSON("health.json");
    assert.equal(saved.oura.days.find((d) => d.day === today).steps, 9100);
    assert.equal(saved.oura.updated, freshUpdated);
    assert.equal(saved.oura.weight.latestLb, 183.2);
    assert.equal(saved.oura.weight.delta7dLb, -1.1);
  } finally {
    mock.restore();
  }
});

test("sleep endpoint prefers long_sleep over a longer nap when deriving bedtimes", async () => {
  await resetStore();
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  const mock = installFetch(async (href) => {
    if (href.includes("/daily_sleep")) return jsonResponse(200, { data: [{ day: today, score: 81 }] });
    if (href.includes("/daily_readiness")) return jsonResponse(200, { data: [{ day: today, score: 84 }] });
    if (href.includes("/daily_activity")) return jsonResponse(200, { data: [{ day: today, steps: 100 }] });
    if (href.includes("/sleep")) {
      return jsonResponse(200, { data: [
        { day: today, type: "sleep", bedtime_start: `${today}T20:00:00Z`, bedtime_end: `${today}T22:00:00Z`, total_sleep_duration: 40000 },
        { day: today, type: "long_sleep", bedtime_start: `${L.hAdd(today, -1)}T22:18:00-07:00`, bedtime_end: `${today}T06:32:00-07:00`, total_sleep_duration: 28800 }
      ] });
    }
    throw new Error(href);
  });
  try {
    const got = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    const row = got.json.oura.days.find((d) => d.day === today);
    assert.equal(row.bedtimeStart, `${L.hAdd(today, -1)}T22:18:00-07:00`);
    assert.equal(row.sleep, 81);
  } finally {
    mock.restore();
  }
});

test("preview deployments skip token operations and direct sync", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot() });
  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "preview";
  const mock = installFetch(async (href) => { throw new Error("preview must not call Oura: " + href); });
  try {
    const seeded = await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
    assert.equal(seeded.statusCode, 403);
    const ownerGet = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(ownerGet.statusCode, 200);
    assert.equal(ownerGet.json.oura.days[0].steps, 8420);
    assert.equal(mock.calls.length, 0);
  } finally {
    mock.restore();
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
  }
});

test("bot can replace a stored token set and trigger a sync now", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot({ days: [{ ...snapshot().days[0], day: today, steps: 10 }] }) });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  const replaced = await call({
    method: "POST",
    headers: auth(),
    url: "/api/health?route=oura&replace=1",
    query: { route: "oura", replace: "1" },
    body: seedTokens({ access_token: "access-replaced", refresh_token: "refresh-replaced" })
  });
  assert.equal(replaced.statusCode, 200);
  assert.equal(replaced.json.replaced, true);
  const access = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } });
  assert.equal(access.json.access_token, "access-replaced");

  const mock = installFetch(ouraApiHandler({ day: today, steps: 7777 }));
  try {
    const sync = await call({ method: "POST", headers: auth(), url: "/api/health?route=oura-sync", query: { route: "oura-sync" } });
    assert.equal(sync.statusCode, 200);
    assert.equal(sync.json.ok, true);
    assert.equal((await getJSON("health.json")).oura.days.find((d) => d.day === today).steps, 7777);
    const session = await call({ method: "POST", headers: owner(), url: "/api/health?route=oura-sync", query: { route: "oura-sync" } });
    assert.equal(session.statusCode, 401);
  } finally {
    mock.restore();
  }
});

test("an empty Oura day list does not wipe the stored snapshot, and a failed sync retries sooner than 12 minutes", async () => {
  await resetStore();
  await putJSON("health.json", { ...L.hNew(today), oura: snapshot() });
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  process.env.OURA_FAIL_CACHE_MS = "30";
  const empty = installFetch(async (href) => {
    if (href.includes("/daily_sleep") || href.includes("/daily_readiness") || href.includes("/daily_activity") || href.includes("/sleep")) {
      return jsonResponse(200, { data: [] });
    }
    throw new Error(href);
  });
  try {
    const got = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(got.json.oura.days[0].steps, 8420);
    assert.equal((await getJSON("oura-sync.json")).ok, false);
  } finally {
    empty.restore();
  }
  await new Promise((r) => setTimeout(r, 40));
  const mock = installFetch(ouraApiHandler({ day: today, steps: 6400 }));
  try {
    const again = await call({ method: "GET", headers: owner(), url: `/?day=${today}` });
    assert.equal(again.json.oura.days.find((d) => d.day === today).steps, 6400);
  } finally {
    mock.restore();
    delete process.env.OURA_FAIL_CACHE_MS;
  }
});

test("a 401 refreshes only when the failed access token is still the stored one", async () => {
  await resetStore();
  await call({ method: "POST", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" }, body: seedTokens() });
  let refreshCalls = 0, apiCalls = 0;
  const mock = installFetch(async (href, opts) => {
    if (href.startsWith(TOKEN_URL)) {
      refreshCalls += 1;
      return jsonResponse(200, { token_type: "bearer", access_token: "access-after-401", refresh_token: "refresh-after-401", expires_in: 3600 });
    }
    apiCalls += 1;
    const authz = opts.headers?.Authorization || opts.headers?.authorization || "";
    if (authz.includes("access-old") && apiCalls <= 4) return jsonResponse(401, { error: "expired" });
    if (href.includes("/daily_sleep")) return jsonResponse(200, { data: [{ day: today, score: 81 }] });
    if (href.includes("/daily_readiness")) return jsonResponse(200, { data: [{ day: today, score: 84 }] });
    if (href.includes("/daily_activity")) return jsonResponse(200, { data: [{ day: today, steps: 5000 }] });
    if (href.includes("/sleep")) return jsonResponse(200, { data: [{ day: today, type: "long_sleep", bedtime_start: `${L.hAdd(today, -1)}T22:18:00-07:00`, bedtime_end: `${today}T06:32:00-07:00`, total_sleep_duration: 28800 }] });
    throw new Error(href);
  });
  try {
    const sync = await call({ method: "POST", headers: auth(), url: "/api/health?route=oura-sync", query: { route: "oura-sync" } });
    assert.equal(sync.statusCode, 200);
    assert.equal(refreshCalls, 1);
    assert.equal((await getJSON("health.json")).oura.days.find((d) => d.day === today).steps, 5000);
  } finally {
    mock.restore();
  }
});

test("low readiness adds a recovery note to today's open Gym workout mission only", async () => {
  const mon = "2026-12-28";
  const days = [];
  for (let k = 0; k < 14; k++) days.push({ day: L.hAdd(mon, -k), readiness: k === 0 ? 62 : 84, sleep: 80, bedtimeStart: null, bedtimeEnd: null, steps: 8000 });
  assert.equal(lowReadiness({ days }, mon), 62);
  const list = {
    updated: "2026-12-28T13:00:00.000Z",
    missions: [
      { title: "Workout A", cat: "health", pin: "Gym", note: "Lower body.", done: false },
      { title: "Zone 2", cat: "health", pin: "Gym", note: "Easy cardio.", done: false },
      { title: "Workout B", cat: "health", pin: "Gym", note: "Done already.", done: true }
    ]
  };
  const noted = applyGymRecoveryNote(list, { oura: { days } }, mon);
  assert.equal(noted.missions[0].note, "Oura readiness is low today (62). Drop lifting load 10–15% or swap to an easy Zone 2 walk.");
  assert.equal(noted.missions[1].note, "Easy cardio.");
  assert.equal(noted.missions[2].note, "Done already.");
  assert.equal(applyGymRecoveryNote({ ...list, updated: "2026-12-27T13:00:00.000Z" }, { oura: { days } }, mon).missions[0].note, "Lower body.");
  assert.equal(applyGymRecoveryNote(list, { oura: { days } }, "2026-12-29").missions[0].note, "Lower body.");
  assert.equal(applyGymRecoveryNote({ ...list, updated: "not-a-date" }, { oura: { days } }, mon).missions[0].note, "Lower body.");
  assert.equal(applyGymRecoveryNote({ missions: list.missions }, { oura: { days } }, mon).missions[0].note, "Lower body.");

  const fourteen = [];
  for (let k = 0; k < 14; k++) fourteen.push({ day: L.hAdd(mon, -k), readiness: k === 0 ? 74 : 86, sleep: 80, bedtimeStart: null, bedtimeEnd: null, steps: 1 });
  assert.equal(lowReadiness({ days: fourteen }, mon), 74);
  const few = fourteen.slice(0, 5);
  assert.equal(lowReadiness({ days: few }, mon), null);

  await putJSON("health.json", { ...L.hNew(today), oura: { updated: isoBoise(new Date().toISOString()), days: [{ day: today, readiness: 60, sleep: 80, bedtimeStart: null, bedtimeEnd: null, steps: 1 }] } });
  await putJSON("missions.json", {
    updated: new Date().toISOString(),
    overdueTasks: 0,
    missions: [{ title: "Workout", cat: "health", pin: "Gym", note: "Push day.", done: false, hl: "", due: "", overdue: false }]
  });
  const stored = await getJSON("missions.json");
  const gotRes = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.json = JSON.parse(s); } };
  await missions({ method: "GET", headers: { cookie: cookie() }, url: "/api/missions" }, gotRes);
  const got = gotRes;
  const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  if ([0, 2, 4].includes(dow)) assert.equal(got.json.missions[0].note, "Oura readiness is low today (60). Drop lifting load 10–15% or swap to an easy Zone 2 walk.");
  else assert.equal(got.json.missions[0].note, "Push day.");
  assert.equal((await getJSON("missions.json")).missions[0].note, stored.missions[0].note);
});

test("PWA resume refetches /api/health and the service worker cache is bumped", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(app, /loadHealth\(\)\.then\(applyGymRecoveryNote\)/);
  assert.equal(app.includes("await loadHealth();loadCar()"), false);
  assert.match(app, /applyGymRecoveryNote\(\)\}catch/);
  assert.match(app, /pageshow[\s\S]*loadHealth\(\)/);
  assert.equal(/visibilitychange[\s\S]{0,220}loadHealth\(\);if\(Date\.now\(\)-lastLoad>600000\)loadMissions\(\)/.test(app), false);
  assert.match(sw, /lh-shell-17/);
});

test("seed can store Oura client credentials in the encrypted token blob and refresh uses them", async () => {
  await resetStore();
  const savedId = process.env.OURA_CLIENT_ID, savedSecret = process.env.OURA_CLIENT_SECRET;
  delete process.env.OURA_CLIENT_ID;
  delete process.env.OURA_CLIENT_SECRET;
  try {
    const seeded = await call({
      method: "POST",
      headers: auth(),
      url: "/api/health?route=oura",
      query: { route: "oura" },
      body: seedTokens({
        client_id: "stored-client-id",
        client_secret: "stored-client-secret",
        expires_at: Math.floor(Date.now() / 1000) - 10
      })
    });
    assert.equal(seeded.statusCode, 200);
    const disk = await readFile(path.join(dir, "oura-tokens.json"), "utf8");
    assert.equal(disk.includes("stored-client-id"), false);
    assert.equal(disk.includes("stored-client-secret"), false);
    const status = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura", query: { route: "oura" } });
    assert.equal(status.json.clientId, true);
    assert.equal(status.json.clientSecret, true);
    assert.equal(JSON.stringify(status.json).includes("stored-client"), false);

    const mock = installFetch(async (href, opts) => {
      if (!href.startsWith(TOKEN_URL)) throw new Error(href);
      const body = String(opts.body || "");
      assert.match(body, /client_id=stored-client-id/);
      assert.match(body, /client_secret=stored-client-secret/);
      return jsonResponse(200, { token_type: "bearer", access_token: "access-from-stored-client", refresh_token: "refresh-from-stored-client", expires_in: 3600 });
    });
    try {
      const access = await call({ method: "GET", headers: auth(), url: "/api/health?route=oura-access", query: { route: "oura-access" } });
      assert.equal(access.statusCode, 200);
      assert.equal(access.json.access_token, "access-from-stored-client");
      assert.equal("client_id" in access.json, false);
      assert.equal("client_secret" in access.json, false);
    } finally {
      mock.restore();
    }
  } finally {
    process.env.OURA_CLIENT_ID = savedId;
    process.env.OURA_CLIENT_SECRET = savedSecret;
  }
});

test.after(async () => { await rm(dir, { recursive: true, force: true }); });
