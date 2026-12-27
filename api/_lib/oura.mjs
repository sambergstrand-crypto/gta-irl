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
const LOCK_MS = 25000;
const LOCK_WAIT_MS = 20000;
const ISO_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const WORKOUT_TITLE = /^(Workout(?: [ABC])?)$/i;
const RECOVERY_NOTE = (n) => `Oura readiness is low today (${n}). Drop lifting load 10–15% or swap to an easy Zone 2 walk.`;

const cacheMs = () => {
  const n = Number(process.env.OURA_CACHE_MS);
  return Number.isFinite(n) && n >= 0 ? n : 12 * 60 * 1000;
};
const failCacheMs = () => {
  const n = Number(process.env.OURA_FAIL_CACHE_MS);
  return Number.isFinite(n) && n >= 0 ? n : 90 * 1000;
};
const timeoutMs = () => {
  const n = Number(process.env.OURA_SYNC_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 4000;
};
const refreshTimeoutMs = () => {
  const n = Number(process.env.OURA_REFRESH_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : 15000;
};

export function ouraLive() {
  return !process.env.VERCEL || process.env.VERCEL_ENV === "production";
}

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

const scoreOk = (v) => v == null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100);
const isoOk = (v) => v == null || (typeof v === "string" && ISO_TZ.test(v) && Number.isFinite(Date.parse(v)));
export function cleanOura(v) {
  if (v == null) return { value: null };
  if (!v || typeof v !== "object" || Array.isArray(v)) return { error: "bad oura" };
  if (typeof v.updated !== "string" || !ISO_TZ.test(v.updated) || !Number.isFinite(Date.parse(v.updated))) return { error: "bad oura" };
  if (!Array.isArray(v.days) || v.days.length > 14) return { error: "bad oura" };
  const days = [];
  for (const e of v.days) {
    if (!e || typeof e !== "object" || Array.isArray(e) || !L.hValidDay(e.day)) return { error: "bad oura" };
    if (!scoreOk(e.readiness) || !scoreOk(e.sleep) || !isoOk(e.bedtimeStart) || !isoOk(e.bedtimeEnd)) return { error: "bad oura" };
    if (!(e.steps == null || (Number.isInteger(e.steps) && e.steps >= 0))) return { error: "bad oura" };
    days.push({
      day: e.day,
      readiness: e.readiness == null ? null : e.readiness,
      sleep: e.sleep == null ? null : e.sleep,
      bedtimeStart: e.bedtimeStart == null ? null : e.bedtimeStart,
      bedtimeEnd: e.bedtimeEnd == null ? null : e.bedtimeEnd,
      steps: e.steps == null ? null : e.steps
    });
  }
  const out = { updated: v.updated, days };
  if (v.weight != null) {
    const w = v.weight;
    if (!w || typeof w !== "object" || Array.isArray(w) || typeof w.latestLb !== "number" || !Number.isFinite(w.latestLb)) return { error: "bad oura" };
    if (!(w.delta7dLb == null || (typeof w.delta7dLb === "number" && Number.isFinite(w.delta7dLb)))) return { error: "bad oura" };
    if (!L.hValidDay(w.asOf)) return { error: "bad oura" };
    out.weight = { latestLb: w.latestLb, delta7dLb: w.delta7dLb == null ? null : w.delta7dLb, asOf: w.asOf };
  }
  return { value: out };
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
function tokenFresh(tokens) {
  const now = Math.floor(Date.now() / 1000);
  return now < Number(tokens.expires_at || 0) - REFRESH_SKEW_SEC;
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
  const c = {
    value: {
      token_type: typeof j.token_type === "string" ? j.token_type : "bearer",
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      scope: typeof j.scope === "string" ? j.scope : "",
      claims: j.claims && typeof j.claims === "object" ? j.claims : {},
      expires_in: Number.isFinite(Number(j.expires_in)) ? Number(j.expires_in) : Math.max(0, expires - obtained),
      obtained_at: obtained,
      expires_at: expires
    }
  };
  if (typeof j.client_id === "string" && j.client_id) c.value.client_id = j.client_id;
  if (typeof j.client_secret === "string" && j.client_secret) c.value.client_secret = j.client_secret;
  if ((c.value.client_id && !c.value.client_secret) || (!c.value.client_id && c.value.client_secret)) return { error: "bad tokens" };
  return c;
}

let chain = Promise.resolve();
function serialize(fn) {
  const run = chain.then(fn, fn);
  chain = run.then(() => {}, () => {});
  return run;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readTokenMeta() {
  const cur = await getJSONMeta(TOKEN_BLOB);
  if (cur.value && cur.missingEtag) throw new Error("missing etag");
  if (configuredBlob(cur.value) && !cur.etag) throw new Error("missing etag");
  return cur;
}

async function withTokenLock(fn) {
  return serialize(async () => {
    const owner = crypto.randomBytes(8).toString("hex");
    const deadline = Date.now() + LOCK_WAIT_MS;
    while (Date.now() < deadline) {
      const cur = await readTokenMeta();
      if (!configuredBlob(cur.value)) return fn(null, cur);
      const now = Date.now();
      if (cur.value.lock && cur.value.lock.until > now && cur.value.lock.id !== owner) {
        await sleep(200);
        continue;
      }
      const locked = { ...cur.value, lock: { id: owner, until: now + LOCK_MS } };
      const wrote = await putJSONCas(TOKEN_BLOB, locked, cur.etag);
      if (!wrote.ok) { await sleep(150); continue; }
      try {
        return await fn(locked, { value: locked, etag: wrote.etag });
      } finally {
        const latest = await readTokenMeta();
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
    const cur = await readTokenMeta();
    if (!cur.etag) throw new Error("missing etag");
    const wrote = await putJSONCas(TOKEN_BLOB, packed, cur.etag);
    if (wrote.ok) return wrote;
    await sleep(50);
  }
  throw new Error("persist failed");
}

function clientPair(tokens) {
  const cid = (tokens && typeof tokens.client_id === "string" && tokens.client_id) || process.env.OURA_CLIENT_ID || "";
  const csec = (tokens && typeof tokens.client_secret === "string" && tokens.client_secret) || process.env.OURA_CLIENT_SECRET || "";
  return { cid, csec };
}
async function refreshTokens(tokens) {
  const { cid, csec } = clientPair(tokens);
  if (!cid || !csec) throw new Error("missing client");
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: cid,
    client_secret: csec
  });
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), refreshTimeoutMs());
  try {
    const resp = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body,
      signal: ac.signal
    });
    if (!resp.ok) throw new Error("refresh failed");
    const next = await resp.json();
    if (!next || typeof next.access_token !== "string" || typeof next.refresh_token !== "string") throw new Error("refresh failed");
    const now = Math.floor(Date.now() / 1000);
    return {
      token_type: next.token_type || "bearer",
      access_token: next.access_token,
      refresh_token: next.refresh_token,
      scope: next.scope || tokens.scope || "",
      claims: next.claims && typeof next.claims === "object" ? next.claims : (tokens.claims || {}),
      expires_in: Number(next.expires_in) || 86400,
      obtained_at: now,
      expires_at: now + (Number(next.expires_in) || 86400),
      ...(tokens.client_id ? { client_id: tokens.client_id } : {}),
      ...(tokens.client_secret ? { client_secret: tokens.client_secret } : {})
    };
  } finally {
    clearTimeout(timer);
  }
}

async function readStoredTokens() {
  const cur = await readTokenMeta();
  return decryptTokens(cur.value);
}

export async function getValidTokens(forceRefresh = false, failedAccess = null) {
  if (!ouraLive()) throw new Error("production only");
  const current = await readStoredTokens();
  if (!current) throw new Error("not configured");
  if (!forceRefresh && tokenFresh(current)) return current;
  if (forceRefresh && failedAccess && current.access_token !== failedAccess && tokenFresh(current)) return current;
  return withTokenLock(async (locked) => {
    const tokens = decryptTokens(locked);
    if (!tokens) throw new Error("not configured");
    if (!forceRefresh && tokenFresh(tokens)) return tokens;
    if (forceRefresh && failedAccess && tokens.access_token !== failedAccess && tokenFresh(tokens)) return tokens;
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
async function fetchPaginated(endpoint, accessToken, params, signal) {
  const items = [];
  const p = { ...params };
  for (let i = 0; i < 10; i++) {
    const resp = await apiGet(endpoint, accessToken, p, signal);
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
  const derived = deriveHudDays(days, today);
  if (!derived.length) return { skipped: true, reason: "empty" };
  const raw = await getJSON("health.json");
  const st = raw && typeof raw.level === "number" && Array.isArray(raw.log) ? raw : L.hNew(today);
  const prev = st.oura && typeof st.oura === "object" ? st.oura : null;
  const draft = { updated: isoBoise(new Date().toISOString()), days: derived };
  if (prev?.weight) draft.weight = prev.weight;
  const cleaned = cleanOura(draft);
  if (cleaned.error || !cleaned.value) throw new Error("bad snapshot");
  await putJSON("health.json", { ...st, oura: cleaned.value });
  return { ok: true };
}

async function fetchFour(accessToken, params, signal) {
  const [daily_sleep, sleep, daily_readiness, daily_activity] = await Promise.all([
    fetchPaginated("daily_sleep", accessToken, params, signal),
    fetchPaginated("sleep", accessToken, params, signal),
    fetchPaginated("daily_readiness", accessToken, params, signal),
    fetchPaginated("daily_activity", accessToken, params, signal)
  ]);
  return { daily_sleep, sleep, daily_readiness, daily_activity };
}

export async function syncOuraIfDue(force = false) {
  if (!ouraLive()) return { skipped: true };
  if (!(await ouraConfigured())) return { skipped: true };
  const cache = await getJSON(SYNC_BLOB);
  if (!force && cache && typeof cache.fetchedAt === "number") {
    const wait = cache.ok === false ? failCacheMs() : cacheMs();
    if (Date.now() - cache.fetchedAt < wait) return { cached: true };
  }
  const today = L.hZone(Date.now(), TZ).day;
  const params = { start_date: L.hAdd(today, -13), end_date: L.hAdd(today, 1) };
  try {
    let tokens = await getValidTokens(false);
    const fetchOnce = async (accessToken) => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeoutMs());
      try {
        return await Promise.race([
          fetchFour(accessToken, params, ac.signal),
          new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("timeout"), { name: "AbortError" })), timeoutMs()))
        ]);
      } finally {
        clearTimeout(timer);
        ac.abort();
      }
    };
    let results;
    try {
      results = await fetchOnce(tokens.access_token);
    } catch (e) {
      if (e.status !== 401) throw e;
      tokens = await getValidTokens(true, tokens.access_token);
      results = await fetchOnce(tokens.access_token);
    }
    const wrote = await writeHudSnapshot(collectDays(results), today);
    if (wrote.skipped) {
      await writeSyncStatus(false, "empty");
      return { ok: false, error: "empty" };
    }
    await writeSyncStatus(true, null);
    return { ok: true };
  } catch (e) {
    const error = e?.name === "AbortError" ? "timeout" : "sync failed";
    try { await writeSyncStatus(false, error); } catch {}
    return { ok: false, error };
  }
}

export async function maybeSyncOura() {
  try { await syncOuraIfDue(false); } catch {}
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

export function lowReadiness(oura, today) {
  const days = Array.isArray(oura?.days) ? oura.days : [];
  const row = days.find((d) => d && d.day === today);
  const score = row && typeof row.readiness === "number" && Number.isFinite(row.readiness) ? row.readiness : null;
  if (score == null) return null;
  if (score < 70) return score;
  const from = L.hAdd(today, -13);
  const window = days.filter((d) => d && d.day >= from && d.day <= today && typeof d.readiness === "number" && Number.isFinite(d.readiness));
  if (window.length < 14) return null;
  const avg = window.reduce((s, d) => s + d.readiness, 0) / window.length;
  return score <= avg - 10 ? score : null;
}

export function applyGymRecoveryNote(list, health, today) {
  if (!list || !Array.isArray(list.missions)) return list;
  if (typeof list.updated !== "string") return list;
  const updatedMs = Date.parse(list.updated);
  if (!Number.isFinite(updatedMs)) return list;
  const updatedDay = L.hZone(updatedMs, TZ).day;
  if (updatedDay !== today) return list;
  const dow = (new Date(today + "T00:00:00Z").getUTCDay() + 6) % 7;
  if (![0, 2, 4].includes(dow)) return list;
  const score = lowReadiness(health?.oura, today);
  if (score == null) return list;
  const note = RECOVERY_NOTE(Math.round(score));
  let changed = false;
  const missions = list.missions.map((m) => {
    if (!m || m.done) return m;
    if (m.cat !== "health" || m.pin !== "Gym" || !WORKOUT_TITLE.test(String(m.title || "").trim())) return m;
    if (m.note === note) return m;
    changed = true;
    return { ...m, note };
  });
  return changed ? { ...list, missions } : list;
}

export function isOuraRequest(req) {
  const route = routeOf(req);
  return route === "oura" || route === "oura-access" || route === "oura-sync";
}
function routeOf(req) {
  return req?.query?.route || (() => { try { return new URL(req?.url || "/", "http://x").searchParams.get("route"); } catch { return null; } })();
}
function replaceFlag(req) {
  const q = req?.query?.replace ?? (() => { try { return new URL(req?.url || "/", "http://x").searchParams.get("replace"); } catch { return null; } })();
  return q === "1" || q === "true";
}

export default async function ouraRoute(req, res) {
  if (Object.hasOwn(req.headers || {}, "authorization") || req.headers?.authorization) {
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
  } else {
    return send(res, 401, { error: "unauthorized" });
  }
  if (!ouraLive()) return send(res, 403, { error: "production only" });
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
  if (route === "oura-sync") {
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    if (!(await ouraConfigured())) return send(res, 409, { error: "not configured" });
    const result = await syncOuraIfDue(true);
    const last = await getJSON(SYNC_BLOB);
    return send(res, result.ok ? 200 : 502, { ok: result.ok === true, lastSync: last && typeof last === "object" ? { at: last.at || null, ok: last.ok === true, error: last.error || null } : null });
  }
  if (req.method === "GET") {
    const configured = await ouraConfigured();
    const tokens = configured ? decryptTokens(await getJSON(TOKEN_BLOB)) : null;
    const last = await getJSON(SYNC_BLOB);
    const lastSync = last && typeof last === "object" ? { at: last.at || null, ok: last.ok === true, error: last.error || null } : null;
    const pair = clientPair(tokens);
    return send(res, 200, {
      configured,
      expires_at: tokens ? tokens.expires_at : null,
      lastSync,
      clientId: !!pair.cid,
      clientSecret: !!pair.csec
    });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  const b = await readBody(req, 4 * 1024);
  if (b.tooBig) return send(res, 413, { error: "too large" });
  if (b.bad) return send(res, 400, { error: "bad json" });
  const c = cleanSeed(b.json);
  if (c.error) return send(res, 400, { error: c.error });
  const replace = replaceFlag(req);
  const packed = encryptTokens(c.value);
  if (!replace) {
    if (await ouraConfigured()) return send(res, 409, { error: "already configured" });
    const cur = await readTokenMeta();
    if (configuredBlob(cur.value)) return send(res, 409, { error: "already configured" });
    const wrote = await putJSONCas(TOKEN_BLOB, packed, cur.etag);
    if (!wrote.ok) return send(res, 409, { error: "already configured" });
    return send(res, 200, { ok: true, configured: true, expires_at: c.value.expires_at });
  }
  const cur = await readTokenMeta();
  if (configuredBlob(cur.value)) {
    if (!cur.etag) return send(res, 500, { error: "missing etag" });
    const wrote = await putJSONCas(TOKEN_BLOB, packed, cur.etag);
    if (!wrote.ok) return send(res, 409, { error: "token changed" });
  } else {
    const wrote = await putJSONCas(TOKEN_BLOB, packed, cur.etag);
    if (!wrote.ok) return send(res, 409, { error: "token changed" });
  }
  return send(res, 200, { ok: true, configured: true, replaced: true, expires_at: c.value.expires_at });
}
