// Shared helpers: constant-time compare, signed session cookie, payload cleaning, origin allowlist.
import crypto from "node:crypto";
import L from "../../lib.js";

export const PROD_HOST = "life-hud-five.vercel.app";
export const COOKIE = "lh_session", CH_COOKIE = "lh_ch";
export const SESSION_MS = 30 * 864e5, CHALLENGE_MS = 5 * 6e4;

// Compare via SHA-256 digests so length differences don't leak and timingSafeEqual always gets equal sizes.
export function safeEqual(a, b) {
  const h = (x) => crypto.createHash("sha256").update(String(x ?? "")).digest();
  return crypto.timingSafeEqual(h(a), h(b)) && typeof a === "string" && typeof b === "string";
}
export function bearerOk(req, secret) {
  if (!secret || secret.length < 16) return false;
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  return !!m && safeEqual(m[1], secret);
}

const mac = (secret, s) => crypto.createHmac("sha256", secret).update(s).digest("base64url");
// Stateless signed value: "<base64url json {d: data, e: expiryMs}>.<hmac>". The purpose label is mixed into the HMAC,
// so a challenge cookie can never pass as a session cookie (and vice versa).
export function signData(secret, purpose, data, ttlMs, now = Date.now()) {
  const p = Buffer.from(JSON.stringify({ d: data, e: now + ttlMs })).toString("base64url");
  return `${p}.${mac(secret, purpose + "|" + p)}`;
}
export function verifyData(secret, purpose, v, now = Date.now()) {
  if (!secret || secret.length < 16 || typeof v !== "string") return null;
  const m = /^([A-Za-z0-9_-]{1,4000})\.([A-Za-z0-9_-]{43})$/.exec(v);
  if (!m || !safeEqual(m[2], mac(secret, purpose + "|" + m[1]))) return null;
  try { const o = JSON.parse(Buffer.from(m[1], "base64url").toString()); return o.e > now ? o.d ?? {} : null; } catch { return null; }
}
export const signValue = (secret, ttlMs, now) => signData(secret, "session", {}, ttlMs, now);
export const verifyValue = (secret, v, now) => !!verifyData(secret, "session", v, now);
export function readCookie(req, name) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
export const cookieHeader = (name, value, maxAgeSec) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
export const hasSession = (req, env = process.env) => verifyValue(env.SESSION_SECRET, readCookie(req, COOKIE));

// Allowlist only; the Host header is never used. localhost is for local testing, off on Vercel production.
export function originInfo(req, env = process.env) {
  const o = req.headers.origin;
  if (o === `https://${PROD_HOST}`) return { origin: o, rpID: PROD_HOST };
  if (env.VERCEL_ENV !== "production" && /^http:\/\/localhost:\d{2,5}$/.test(o || "")) return { origin: o, rpID: "localhost" };
  return null;
}

const s = (v, n) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "").slice(0, n);
// Optional owning bot. Absent = omit. Present but not {id, name} = error (the whole feed is rejected).
function cleanAgent(a) {
  if (a == null) return null;
  if (typeof a !== "object" || Array.isArray(a)) return { error: "bad agent" };
  const id = typeof a.id === "string" ? a.id.trim() : "";
  const name = typeof a.name === "string" ? a.name.trim() : "";
  if (!id || !name || id.length > 80 || name.length > 80 || /[\u0000-\u001f\s]/.test(id) || /[\u0000-\u001f]/.test(name)) return { error: "bad agent" };
  return { value: { id, name } };
}
// Strict shape check + coercion. Returns {error} or {value}.
export function cleanPayload(j) {
  if (!j || typeof j !== "object" || Array.isArray(j) || !Array.isArray(j.missions)) return { error: "bad shape" };
  let fieldErr = "";
  const missions = j.missions.filter((m) => m && typeof m === "object" && typeof m.title === "string" && m.title.trim()).slice(0, 12)
    .map((m) => {
      const o = { title: s(m.title, 200), hl: s(m.hl, 200), due: s(m.due, 60), done: m.done === true, overdue: m.overdue === true, pin: s(m.pin, 20), note: s(m.note, 300) };
      if (typeof m.cat === "string" && L.CATS.includes(m.cat.trim().toLowerCase())) o.cat = m.cat.trim().toLowerCase();
      if (typeof m.id === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(m.id)) o.id = m.id;
      if (typeof m.place === "string") o.place = m.place.slice(0, 60);
      const ok = (v, lim) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim;
      if (ok(m.lat, 90) && ok(m.lon, 180)) { o.lat = m.lat; o.lon = m.lon; } // both or neither
      if (!fieldErr && m.agent != null) { const a = cleanAgent(m.agent); if (a.error) fieldErr = a.error; else o.agent = a.value; }
      if (!fieldErr && m.goal != null) { if (typeof m.goal !== "string") fieldErr = "bad goal"; else { const g = m.goal.trim().slice(0, 2000); if (g) o.goal = g; } }
      return o;
    });
  if (fieldErr) return { error: fieldErr };
  const od = Number(j.overdueTasks);
  const upd = new Date(j.updated);
  if (!(typeof j.updated === "string" && !isNaN(upd))) return { error: "bad updated" };
  return { value: { updated: upd.toISOString(), overdueTasks: Number.isFinite(od) ? Math.max(0, Math.min(9999, Math.floor(od))) : 0, missions } };
}

// Works whether the platform already parsed the body (req.body) or left the raw stream. 50 KB cap in both paths.
export async function readBody(req, max = 50 * 1024) {
  let text;
  if (req.body !== undefined && req.body !== null) {
    const b = req.body;
    if (Buffer.isBuffer(b)) { if (b.length > max) return { tooBig: true }; text = b.toString("utf8"); }
    else if (typeof b === "string") { if (Buffer.byteLength(b) > max) return { tooBig: true }; text = b; }
    else { text = JSON.stringify(b); if (Buffer.byteLength(text) > max) return { tooBig: true }; }
  } else {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) return { tooBig: true }; chunks.push(c); }
    text = Buffer.concat(chunks).toString("utf8");
  }
  try { return { json: JSON.parse(text) }; } catch { return { bad: true }; }
}
export const send = (res, code, obj, headers = {}) => {
  res.statusCode = code;
  res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "private, no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(obj));
};

// Mission key: its id when present, else lower-cased trimmed title. Done-marks made in the app live in done.json until the bot agrees.
export const mkey = (m) => m.id || String(m.title).toLowerCase().trim();
export function mergeDone(list, ov) {
  const missions = list.missions.map((m) => { const k = mkey(m), o = ov && Object.hasOwn(ov, k) ? ov[k] : null; return o ? { ...m, done: o.done, overdue: o.done ? false : m.overdue } : m; });
  return { ...list, missions, overdueTasks: missions.filter((m) => m.overdue && !m.done).length };
}
// Overrides still unacknowledged by the bot's list (key present, bot value differs).
export function pendingDone(list, ov) {
  return Object.entries(ov || {}).flatMap(([key, o]) => { const m = list.missions.find((x) => mkey(x) === key); return m && m.done !== o.done ? [{ key, id: m.id ?? null, title: m.title, done: o.done, at: o.at }] : []; });
}

// Money feed from the bot: strict numbers (no string coercion), unknown fields dropped. Returns {error} or {value}.
const isNum = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const dayOk = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d;
export function cleanMoney(j) {
  if (!j || typeof j !== "object" || Array.isArray(j)) return { error: "bad shape" };
  const upd = new Date(j.updated);
  if (typeof j.updated !== "string" || isNaN(upd) || upd.getTime() > Date.now() + 86400000) return { error: "bad updated" }; // not more than a day ahead
  if (!isNum(j.netWorth, -1e8, 1e8)) return { error: "bad netWorth" };
  if (!isNum(j.weekBudget, 0, 1e5)) return { error: "bad weekBudget" };
  if (!isNum(j.weekSpent, 0, 1e6)) return { error: "bad weekSpent" };
  const v = { updated: upd.toISOString(), netWorth: j.netWorth, weekBudget: j.weekBudget, weekSpent: j.weekSpent };
  if (j.netWorthGoal !== undefined) { if (!isNum(j.netWorthGoal, 1, 1e10)) return { error: "bad netWorthGoal" }; v.netWorthGoal = j.netWorthGoal; }
  if (j.weekStart !== undefined) { if (!dayOk(j.weekStart)) return { error: "bad weekStart" }; v.weekStart = j.weekStart; }
  if (j.transactions !== undefined) {
    if (!Array.isArray(j.transactions) || j.transactions.length > 20) return { error: "bad transactions" };
    v.transactions = [];
    for (const t of j.transactions) {
      if (!t || typeof t !== "object" || typeof t.label !== "string" || !isNum(t.amount, -1e6, 1e6) || (t.date !== undefined && !dayOk(t.date))) return { error: "bad transaction" };
      v.transactions.push({ label: t.label.slice(0, 60), amount: t.amount, ...(t.date ? { date: t.date } : {}) });
    }
  }
  return { value: v };
}
