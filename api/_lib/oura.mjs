// Direct Oura API v2 sync for Life HUD. Matches the bot's write_hud_oura derivation.
// Refresh tokens are single-use: persist each rotation immediately, under a CAS lock.
import crypto from "node:crypto";
import { bearerOk, readBody, send } from "./core.mjs";
import { getJSON, putJSON, getJSONMeta, putJSONCas } from "./store.mjs";
import L from "../../lib.js";

const TZ = "America/Boise";
const TOKEN_URL = "https://moi.ouraring.com/oauth/v2/ext/oauth-token";
const API_BASE = "https://api.ouraring.com/v2/usercollection";
const USER_AGENT = "LifeHUD/1.0";
const TOKEN_BLOB = "oura-tokens.json";
const SYNC_BLOB = "oura-sync.json";
const REFRESH_SKEW_SEC = 300;
const LOCK_MS = 20000;

const cacheMs = () => {
  const n = Number(process.env.OURA_CACHE_MS);
  return Number.isFinite(n) && n >= 0 ? n : 12 * 60 * 1000;
};
const timeoutMs = () => {
  const n = Number(process.env.OURA_SYNC_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 4000;
};

export function pyRound(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const sign = n < 0 ? -1 : 1;
  const x = Math.abs(n), floor = Math.floor(x), diff = x - floor;
  if (diff > 0.5) return sign * (floor + 1);
  if (diff < 0.5) return sign * floor;
  return sign * (floor % 2 === 0 ? floor : floor + 1);
}

function boiseParts(ms) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    timeZoneName: "longOffset"
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
}
function offsetFrom(name) {
  const m = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(name || "");
  if (!m) return "+00:00";
  return `${m[1]}${m[2].padStart(2, "0")}:${(m[3] || "00").padStart(2, "0")}`;
}
export function isoBoise(ts) {
  if (!ts || typeof ts !== "string") return null;
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  const p = boiseParts(ms);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offsetFrom(p.timeZoneName)}`;
}
function boiseHour(ts) {
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  return Number(boiseParts(ms).hour);
}
export function isOvernightSleep(rec) {
  if (!rec || typeof rec !== "object") return false;
  if (rec.sleep_score != null) return true;
  if (rec.sleep_type === "long_sleep") return true;
  const total = rec.total_sleep_sec || 0;
  const bs = rec.bedtime_start;
  if (total >= 10800 && typeof bs === "string") {
    const hour = boiseHour(bs);
    if (hour != null && (hour >= 18 || hour < 6)) return true;
  }
  return false;
}
export function deriveHudDays(daysMap, today) {
  const cutoff = L.hAdd(today, -13);
  const daysOut = [];
  for (const dayStr of Object.keys(daysMap || {}).sort()) {
    if (dayStr < cutoff) continue;
    const rec = daysMap[dayStr] || {};
    const overnight = isOvernightSleep(rec);
    const rScore = rec.readiness_score, sScore = rec.sleep_score, steps = rec.steps;
    daysOut.push({
      day: dayStr,
      readiness: overnight && typeof rScore === "number" && Number.isFinite(rScore) ? pyRound(rScore) : null,
      sleep: overnight && typeof sScore === "number" && Number.isFinite(sScore) ? pyRound(sScore) : null,
      bedtimeStart: overnight ? isoBoise(rec.bedtime_start) : null,
      bedtimeEnd: overnight ? isoBoise(rec.bedtime_end) : null,
      steps: typeof steps === "number" && Number.isFinite(steps) && steps >= 0 ? Math.trunc(steps) : null
    });
  }
  return daysOut.slice(-14);
}

function keyBytes() {
  const raw = process.env.OURA_TOKEN_KEY || process.env.BOT_SECRET || "";
  return crypto.createHash("sha256").update(String(raw)).digest();
}
function encryptTokens(tokens) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", keyBytes(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(tokens), "utf8"), cipher.final()]);
  return { v: 1, iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), data: data.toString("base64url"), lock: null };
}
function decryptTokens(blob) {
  if (!blob || typeof blob !== "object" || !blob.data || !blob.iv || !blob.tag) return null;
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBytes(), Buffer.from(blob.iv, "base64url"));
    decipher.setAuthTag(Buffer.from(blob.tag, "base64url"));
    const text = Buffer.concat([decipher.update(Buffer.from(blob.data, "base64url")), decipher.final()]).toString("utf8");
    const tokens = JSON.parse(text);
    return tokens && typeof tokens.refresh_token === "string" && typeof tokens.access_token === "string" ? tokens : null;
  } catch {
    return null;
  }
}
function configuredBlob(blob) {
  return !!(blob && typeof blob === "object" && blob.data && blob.iv && blob.tag);
}

export async function ouraConfigured() {
  const raw = await getJSON(TOKEN_BLOB);
  return configuredBlob(raw) && !!decryptTokens(raw);
}

function cleanSeed(j) {
  if (!j || typeof j !== "object" || Array.isArray(j)) return { error: "bad tokens" };
  if (typeof j.access_token !== "string" || !j.access_token) return { error: "bad tokens" };
  if (typeof j.refresh_token !== "string" || !j.refresh_token) return { error: "bad tokens" };
  const obtained = Number(j.obtained_at), expires = Number(j.expires_at);
  if (!Number.isFinite(obtained) || !Number.isFinite(expires)) return { error: "bad tokens" };
  const tokens = {
    token_type: typeof j.token_type === "string" ? j.token_type : "bearer",
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    scope: typeof j.scope === "string" ? j.scope : "",
    claims: j.claims && typeof j.claims === "object" ? j.claims : {},
    expires_in: Number.isFinite(Number(j.expires_in)) ? Number(j.expires_in) : Math.max(0, expires - obtained),
    obtained_at: obtained,
    expires_at: expires
  };
  return { value: tokens };
}

let chain = Promise.resolve();
function serialize(fn) {
  const run = chain.then(fn, fn);
  chain = run.then(() => {}, () => {});
  return run;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withTokenLock(fn) {
  return serialize(async () => {
    const owner = crypto.randomBytes(8).toString("hex");
    for (let i = 0; i < 50; i++) {
      const cur = await getJSONMeta(TOKEN_BLOB);
      if (!configuredBlob(cur.value)) return fn(null, cur);
      const now = Date.now();
      if (cur.value.lock && cur.value.lock.until > now && cur.value.lock.id !== owner) {
        await sleep(20);
        continue;
      }
      const locked = { ...cur.value, lock: { id: owner, until: now + LOCK_MS } };
      const wrote = await putJSONCas(TOKEN_BLOB, locked, cur.etag);
      if (!wrote.ok) { await sleep(15); continue; }
      try {
        return await fn(locked, { value: locked, etag: wrote.etag });
      } finally {
        const latest = await getJSONMeta(TOKEN_BLOB);
        if (latest.value?.lock?.id === owner) {
          await putJSONCas(TOKEN_BLOB, { ...latest.value, lock: null }, latest.etag);
        }
      }
    }
    throw new Error("lock timeout");
  });
}

async function persistTokens(tokens, lock) {
  const packed = { ...encryptTokens(tokens), lock: lock || null };
  for (let i = 0; i < 8; i++) {
    const cur = await getJSONMeta(TOKEN_BLOB);
    const wrote = await putJSONCas(TOKEN_BLOB, packed, cur.etag);
    if (wrote.ok) return wrote;
    await sleep(15);
  }
  throw new Error("persist failed");
}

async function refreshTokens(tokens) {
  const cid = process.env.OURA_CLIENT_ID, csec = process.env.OURA_CLIENT_SECRET;
  if (!cid || !csec) throw new Error("missing client");
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: cid,
    client_secret: csec
  });
  const resp = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
    body
  });
  if (!resp.ok) throw new Error("refresh failed");
  const next = await resp.json();
  if (!next || typeof next.access_token !== "string" || typeof next.refresh_token !== "string") throw new Error("refresh failed");
  const now = Math.floor(Date.now() / 1000);
  const saved = {
    token_type: next.token_type || "bearer",
    access_token: next.access_token,
    refresh_token: next.refresh_token,
    scope: next.scope || tokens.scope || "",
    claims: next.claims && typeof next.claims === "object" ? next.claims : (tokens.claims || {}),
    expires_in: Number(next.expires_in) || 86400,
    obtained_at: now,
    expires_at: now + (Number(next.expires_in) || 86400)
  };
  return saved;
}

export async function getValidTokens(forceRefresh = false) {
  return withTokenLock(async (locked) => {
    const tokens = decryptTokens(locked);
    if (!tokens) throw new Error("not configured");
    const now = Math.floor(Date.now() / 1000);
    if (!forceRefresh && now < Number(tokens.expires_at || 0) - REFRESH_SKEW_SEC) return tokens;
    const fresh = await refreshTokens(tokens);
    await persistTokens(fresh, locked.lock || null);
    return fresh;
  });
}

async function apiGet(endpoint, accessToken, params, signal) {
  let url = `${API_BASE}/${endpoint}`;
  if (params) url += "?" + new URLSearchParams(params);
  const resp = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}`, "User-Agent": USER_AGENT },
    signal
  });
  if (!resp.ok) {
    const err = new Error("http " + resp.status);
    err.status = resp.status;
    throw err;
  }
  return resp.json();
}
async function apiGetWithRetry(endpoint, params, signal) {
  let tokens = await getValidTokens(false);
  try {
    return await apiGet(endpoint, tokens.access_token, params, signal);
  } catch (e) {
    if (e.status === 401) {
      tokens = await getValidTokens(true);
      return apiGet(endpoint, tokens.access_token, params, signal);
    }
    throw e;
  }
}
async function fetchPaginated(endpoint, params, signal) {
  const items = [];
  const p = { ...params };
  for (let i = 0; i < 10; i++) {
    const resp = await apiGetWithRetry(endpoint, p, signal);
    const data = resp?.data;
    if (!Array.isArray(data)) return [];
    items.push(...data);
    if (!resp.next_token) break;
    p.next_token = resp.next_token;
  }
  return items;
}

function dayRec(days, d) {
  if (!days[d]) days[d] = {};
  return days[d];
}
export function collectDays(results) {
  const days = {};
  for (const row of results.daily_sleep || []) {
    if (row?.day) dayRec(days, row.day).sleep_score = row.score;
  }
  const sleepByDay = {};
  for (const row of results.sleep || []) {
    if (row?.day) (sleepByDay[row.day] ||= []).push(row);
  }
  for (const [d, periods] of Object.entries(sleepByDay)) {
    let main = periods.find((p) => p.type === "long_sleep");
    if (!main) main = periods.reduce((a, b) => ((b.total_sleep_duration || 0) > (a.total_sleep_duration || 0) ? b : a));
    const rec = dayRec(days, d);
    rec.sleep_type = main.type;
    rec.bedtime_start = main.bedtime_start;
    rec.bedtime_end = main.bedtime_end;
    rec.total_sleep_sec = main.total_sleep_duration;
  }
  for (const row of results.daily_readiness || []) {
    if (row?.day) dayRec(days, row.day).readiness_score = row.score;
  }
  for (const row of results.daily_activity || []) {
    if (row?.day) dayRec(days, row.day).steps = row.steps;
  }
  return days;
}

async function writeSyncStatus(ok, error) {
  const at = isoBoise(new Date().toISOString()) || new Date().toISOString();
  await putJSON(SYNC_BLOB, { at, ok, error: error || null, fetchedAt: Date.now() });
}

async function writeHudSnapshot(days, today) {
  const raw = await getJSON("health.json");
  const st = raw && typeof raw.level === "number" && Array.isArray(raw.log) ? raw : L.hNew(today);
  const prev = st.oura && typeof st.oura === "object" ? st.oura : null;
  const oura = {
    updated: isoBoise(new Date().toISOString()),
    days: deriveHudDays(days, today)
  };
  if (prev?.weight) oura.weight = prev.weight;
  await putJSON("health.json", { ...st, oura });
}

export async function syncOuraIfDue() {
  if (!(await ouraConfigured())) return { skipped: true };
  const cache = await getJSON(SYNC_BLOB);
  if (cache && typeof cache.fetchedAt === "number" && Date.now() - cache.fetchedAt < cacheMs()) return { cached: true };
  const today = L.hZone(Date.now(), TZ).day;
  const start = L.hAdd(today, -13);
  const end = L.hAdd(today, 1);
  const params = { start_date: start, end_date: end };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs());
  try {
    const results = {
      daily_sleep: await fetchPaginated("daily_sleep", params, ac.signal),
      sleep: await fetchPaginated("sleep", params, ac.signal),
      daily_readiness: await fetchPaginated("daily_readiness", params, ac.signal),
      daily_activity: await fetchPaginated("daily_activity", params, ac.signal)
    };
    await writeHudSnapshot(collectDays(results), today);
    await writeSyncStatus(true, null);
    return { ok: true };
  } catch (e) {
    const error = e?.name === "AbortError" ? "timeout" : "sync failed";
    try { await writeSyncStatus(false, error); } catch {}
    return { ok: false, error };
  } finally {
    clearTimeout(timer);
  }
}

export async function maybeSyncOura() {
  try {
    await Promise.race([
      syncOuraIfDue(),
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: "timeout" }), timeoutMs() + 50))
    ]);
  } catch {}
}

export function mergeBotOura(stored, incoming) {
  const storedMs = Date.parse(stored?.updated);
  const incomingMs = Date.parse(incoming?.updated);
  const keepDays = stored && Array.isArray(stored.days) && Number.isFinite(storedMs) && (!Number.isFinite(incomingMs) || storedMs >= incomingMs);
  const next = {
    updated: keepDays ? stored.updated : incoming.updated,
    days: keepDays ? stored.days : incoming.days
  };
  if (incoming?.weight) next.weight = incoming.weight;
  else if (stored?.weight) next.weight = stored.weight;
  return next;
}

export function isOuraRequest(req) {
  const route = req?.query?.route || (() => { try { return new URL(req?.url || "/", "http://x").searchParams.get("route"); } catch { return null; } })();
  return route === "oura" || route === "oura-access";
}
function routeOf(req) {
  return req?.query?.route || new URL(req?.url || "/", "http://x").searchParams.get("route");
}

export default async function ouraRoute(req, res) {
  if (Object.hasOwn(req.headers || {}, "authorization") || req.headers?.authorization) {
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
  } else {
    return send(res, 401, { error: "unauthorized" });
  }
  const route = routeOf(req);
  if (route === "oura-access") {
    if (req.method !== "GET") return send(res, 405, { error: "method" });
    if (!(await ouraConfigured())) return send(res, 409, { error: "not configured" });
    try {
      const tokens = await getValidTokens(false);
      return send(res, 200, { access_token: tokens.access_token, expires_at: tokens.expires_at, token_type: tokens.token_type || "bearer" });
    } catch {
      return send(res, 502, { error: "refresh failed" });
    }
  }
  if (req.method === "GET") {
    const configured = await ouraConfigured();
    const tokens = configured ? decryptTokens(await getJSON(TOKEN_BLOB)) : null;
    const last = await getJSON(SYNC_BLOB);
    const lastSync = last && typeof last === "object" ? { at: last.at || null, ok: last.ok === true, error: last.error || null } : null;
    return send(res, 200, { configured, expires_at: tokens ? tokens.expires_at : null, lastSync });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  const b = await readBody(req, 4 * 1024);
  if (b.tooBig) return send(res, 413, { error: "too large" });
  if (b.bad) return send(res, 400, { error: "bad json" });
  const c = cleanSeed(b.json);
  if (c.error) return send(res, 400, { error: c.error });
  if (await ouraConfigured()) return send(res, 409, { error: "already configured" });
  const packed = encryptTokens(c.value);
  const cur = await getJSONMeta(TOKEN_BLOB);
  const wrote = configuredBlob(cur.value)
    ? { ok: false }
    : await putJSONCas(TOKEN_BLOB, packed, cur.etag);
  if (!wrote.ok) {
    if (await ouraConfigured()) return send(res, 409, { error: "already configured" });
    await putJSON(TOKEN_BLOB, packed);
  }
  return send(res, 200, { ok: true, configured: true, expires_at: c.value.expires_at });
}
