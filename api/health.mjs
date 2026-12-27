import { bearerOk, hasSession, originInfo, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";
import weight, { isWeightRequest } from "./_lib/weight.mjs";
import biometrics from "./_lib/biometrics.mjs";
import ouraRoute, { isOuraRequest, maybeSyncOura, mergeBotOura, ouraConfigured } from "./_lib/oura.mjs";
import L from "../lib.js"; // shared pure rollover/caps logic (same file the browser runs)

const TZ = "America/Boise"; // same zone the phone hook stamps; a bot day is that calendar
// write only when a week actually rolled over: saves storage writes and stops a stale read overwriting a fresh log
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bearer = (req) => req.headers.authorization || "";

// Bot body, either or both (logs stay exactly as before):
// {"logs":[
//   {"day":"YYYY-MM-DD","type":"strength|cardio|protein|creatine","count":N},
//   {"day":"YYYY-MM-DD","type":"wake","time":"HH:MM"}]}
// {"vacation":{"start":"YYYY-MM-DD","end":"YYYY-MM-DD"}} or {"vacation":null} to clear.
// count SETS that day's total (0 clears, clamped by hLog's cap). wake sets routine.days[day].wake
// (the Shortcut field). A time already stored is kept when it is earlier. Extra fields are dropped.
// A bad type, count, time, or a day outside today-35..today rejects the whole body.
// protein stays this daily log (135–150 g). The phone stack event writes creatine only.
// vacation is an inclusive America/Boise date range stored on health state. Gym slots and Morning Stack pause inside it.
// {"oura":{updated, days:[...], weight?}} replaces the stored ring snapshot. {"oura":null} clears it. logs and vacation stay put.
// After Oura token cutover, a bot oura POST still updates weight, but older days do not replace a fresher direct sync.
const WAKE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const scoreOk = (v) => v == null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100);
const isoOk = (v) => v == null || (typeof v === "string" && ISO_TZ.test(v) && Number.isFinite(Date.parse(v)));
function cleanOura(v) {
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
function scaleFrom(entries, today) {
  const rows = (Array.isArray(entries) ? entries : []).filter((e) => e && L.hValidDay(e.day) && e.day <= today && typeof e.weight_lb === "number" && Number.isFinite(e.weight_lb))
    .sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  if (!rows.length) return null;
  const latest = rows.at(-1), want = L.hAdd(latest.day, -7);
  let prev = null;
  for (const e of rows) if (e.day <= want) prev = e;
  return { latestLb: latest.weight_lb, delta7dLb: prev ? Math.round((latest.weight_lb - prev.weight_lb) * 10) / 10 : null, asOf: latest.day };
}
async function withScale(st, today) {
  if (st && st.oura && st.oura.weight) return st;
  const raw = await getJSON("weight.json");
  const scale = scaleFrom(raw && raw.entries, today);
  return scale ? { ...st, scale } : st;
}
function cleanLogs(j, today) {
  if (!j || typeof j !== "object" || Array.isArray(j) || !Array.isArray(j.logs)) return { error: "bad shape" };
  if (j.logs.length > 40) return { error: "too many" };
  const oldest = L.hAdd(today, -35), out = [];
  for (const e of j.logs) {
    if (!e || typeof e !== "object" || Array.isArray(e)) return { error: "bad log" };
    if (!L.hValidDay(e.day) || e.day < oldest || e.day > today) return { error: "bad day" };
    if (e.type === "wake") {
      if (typeof e.time !== "string" || !WAKE_TIME.test(e.time)) return { error: "bad time" };
      out.push({ day: e.day, type: "wake", time: e.time });
      continue;
    }
    if (!L.hTYPES.includes(e.type)) return { error: "bad type" };
    if (!Number.isInteger(e.count) || e.count < 0) return { error: "bad count" };
    out.push({ day: e.day, type: e.type, count: e.count });
  }
  return { value: out };
}
function collapse(logs) {
  const m = new Map();
  for (const e of logs) {
    const k = e.day + "|" + e.type, prev = m.get(k);
    if (!prev) m.set(k, e);
    else if (e.type === "wake") { if (e.time < prev.time) m.set(k, e); } // earlier clock time, not the last row
    else m.set(k, e); // counts: last row wins
  }
  return [...m.values()];
}
function countsOf(st) {
  const m = new Map();
  for (const e of st.log || []) m.set(e.day + "|" + e.type, (m.get(e.day + "|" + e.type) || 0) + 1);
  return [...m].map(([k, count]) => { const [day, type] = k.split("|"); return { day, type, count }; });
}

export default async function handler(req, res) {
  if (isWeightRequest(req)) return weight(req, res); // /api/weight rewrite; checked before bot auth so HOOK_SECRET still works
  if (req.query?.route === "biometrics" || new URL(req.url || "/", "http://x").searchParams.get("route") === "biometrics") return biometrics(req, res);
  if (isOuraRequest(req)) return ouraRoute(req, res);
  if (bearer(req)) { // a present Authorization is the bot, right or wrong; it never falls through to the session
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
    const today = L.hZone(Date.now(), TZ).day;
    if (req.method === "GET") {
      const raw = await getJSON("health.json"), st = L.hRollover(raw, today); if (!same(raw, st)) await putJSON("health.json", st);
      return send(res, 200, { ...(await withScale(st, today)), counts: countsOf(st), week: L.hWeek(st) });
    }
    if (req.method !== "POST") return send(res, 405, { error: "method" });
    const b = await readBody(req, 8 * 1024);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    if (b.bad) return send(res, 400, { error: "bad json" });
    const j = b.json, obj = !!j && typeof j === "object" && !Array.isArray(j);
    const hasVac = obj && Object.hasOwn(j, "vacation"), hasLogs = obj && Array.isArray(j.logs), hasOura = obj && Object.hasOwn(j, "oura");
    if (!hasLogs && !hasVac && !hasOura) return send(res, 400, { error: cleanLogs(j, today).error || "bad shape" });
    let logs = [];
    if (hasLogs) {
      const c = cleanLogs(j, today);
      if (c.error) return send(res, 400, { error: c.error });
      logs = c.value;
    }
    const raw = await getJSON("health.json");
    let st = raw && typeof raw.level === "number" && Array.isArray(raw.log) ? raw : L.hNew(today);
    if (hasVac) {
      const next = L.hVacSet(st, j.vacation);
      if (!next) return send(res, 400, { error: "bad vacation" });
      st = next;
    }
    if (hasOura) {
      const c = cleanOura(j.oura);
      if (c.error) return send(res, 400, { error: c.error });
      if (c.value == null) { if (st.oura) { st = { ...st }; delete st.oura; } }
      else if (await ouraConfigured()) st = { ...st, oura: mergeBotOura(st.oura, c.value) };
      else st = { ...st, oura: c.value };
    }
    const iso = new Date().toISOString(), rows = collapse(logs), counts = [], wakes = [];
    for (const e of rows) {
      if (e.type === "wake") {
        const next = L.hWake(st, e.day, e.time);
        if (!next) return send(res, 400, { error: "bad time" });
        st = next;
        wakes.push({ day: e.day, type: "wake", time: st.routine.days[e.day].wake });
        continue;
      }
      const next = L.hSet(st, e.type, e.day, e.count, iso);
      if (!next) return send(res, 400, { error: "bad log" });
      st = next;
      counts.push({ day: e.day, type: e.type, count: st.log.filter((x) => x.day === e.day && x.type === e.type).length });
    }
    st = L.hRollover(st, today); // after the writes, so a week that has not rolled yet counts them
    if (!same(raw, st)) await putJSON("health.json", st);
    const out = { ok: true, level: st.level };
    if (hasLogs) { out.counts = counts; out.wakes = wakes; }
    if (hasVac) out.vacation = st.vacation || null;
    if (hasOura) out.oura = st.oura || null;
    return send(res, 200, out);
  }
  if (req.method === "GET") { // owner only. ?day= is accepted only when it is the America/Boise day; a later device day does not roll the week.
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    const today = L.hToday(req.query?.day || new URL(req.url || "/", "http://x").searchParams.get("day"));
    await maybeSyncOura();
    const raw = await getJSON("health.json"), st = L.hRollover(raw, today); if (!same(raw, st)) await putJSON("health.json", st);
    return send(res, 200, await withScale(st, today));
  }
  if (req.method === "POST") {
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    if (!originInfo(req)) return send(res, 403, { error: "origin" });
    const b = await readBody(req, 2048), j = b.json;
    if (b.tooBig) return send(res, 413, { error: "too large" });
    if (b.bad || !j || !["log", "undo"].includes(j.action) || !L.hTYPES.includes(j.type) || !L.hValidDay(j.day)) return send(res, 400, { error: "bad body" });
    const today = L.hToday(j.day);
    if (today !== j.day) return send(res, 400, { error: "bad day" });
    const op = typeof j.op === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(j.op) ? j.op : "";
    const raw = await getJSON("health.json"), st = L.hRollover(raw, today);
    if (!same(raw, st)) await putJSON("health.json", st);
    if (op && Array.isArray(st.ops) && st.ops.includes(op)) return send(res, 200, await withScale(st, today)); // replay of a write the server already applied
    const next0 = (j.action === "log" ? L.hLog : L.hUndo)(st, j.type, j.day);
    if (!next0) return send(res, 400, { error: "refused" });
    const next = op ? { ...next0, ops: [...(next0.ops || []).filter((x) => x !== op), op].slice(-40) } : next0;
    await putJSON("health.json", next);
    return send(res, 200, await withScale(next, today));
  }
  send(res, 405, { error: "method" });
}
