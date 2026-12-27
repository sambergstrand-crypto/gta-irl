import { bearerOk, readBody, send } from "./core.mjs";
import { getJSON, putJSON } from "./store.mjs";
import L from "../../lib.js";

const TZ = "America/Boise"; // same zone the phone hook stamps; day and time are that clock
const KEEP = 180; // newest calendar days through today, one row per day
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const SOURCE = /^[A-Za-z0-9_.:-]{1,32}$/;
// Inclusive weigh-in window that also stamps Focus wake: that day's scheduled wake through 15 minutes later.
const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byDay = (a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0;

// POST {day, time, weight_lb, body_fat_pct?, source?}. Shortcut: Bearer HOOK_SECRET. Bot: Bearer BOT_SECRET.
// A repeat day is replaced (last write wins). body_fat_pct may be null; source defaults to "unknown".
// A weigh-in inside that day's wake window also sets Focus wake via hWake, which keeps an earlier wake.
function clean(j, today) {
  if (!j || typeof j !== "object" || Array.isArray(j)) return { error: "bad shape" };
  const k = Object.create(null);
  for (const [n, v] of Object.entries(j)) k[String(n).trim().toLowerCase().slice(0, 32)] = v;
  const day = typeof k.day === "string" ? k.day.trim() : "";
  const time = typeof k.time === "string" ? k.time.trim() : "";
  const oldest = L.hAdd(today, 1 - KEEP);
  if (!L.hValidDay(day) || day < oldest || day > today) return { error: "bad day" };
  if (!TIME.test(time)) return { error: "bad time" };
  if (!num(k.weight_lb, 50, 700)) return { error: "bad weight" }; // pounds, adult scale
  let body_fat_pct = null;
  if (k.body_fat_pct != null) {
    if (!num(k.body_fat_pct, 1, 70)) return { error: "bad body fat" };
    body_fat_pct = k.body_fat_pct;
  }
  let source = "unknown";
  if (k.source != null && k.source !== "") {
    if (typeof k.source !== "string") return { error: "bad source" };
    source = k.source.trim();
    if (!source) source = "unknown";
    else if (!SOURCE.test(source)) return { error: "bad source" };
  }
  return { value: { day, time, weight_lb: k.weight_lb, body_fat_pct, source } };
}
export function weightRows(raw) {
  const list = raw && typeof raw === "object" && !Array.isArray(raw) && Array.isArray(raw.entries) ? raw.entries : [];
  const m = new Map();
  for (const e of list) {
    if (!e || typeof e !== "object" || Array.isArray(e) || !L.hValidDay(e.day)) continue;
    if (typeof e.weight_lb !== "number" || !Number.isFinite(e.weight_lb)) continue;
    m.set(e.day, {
      day: e.day,
      time: typeof e.time === "string" ? e.time : "",
      weight_lb: e.weight_lb,
      body_fat_pct: typeof e.body_fat_pct === "number" && Number.isFinite(e.body_fat_pct) ? e.body_fat_pct : null,
      source: typeof e.source === "string" && e.source ? e.source : "unknown"
    });
  }
  return [...m.values()].sort(byDay);
}
function kept(entries, today) {
  const oldest = L.hAdd(today, 1 - KEEP);
  return entries.filter((e) => e.day >= oldest && e.day <= today).slice(-KEEP);
}
const postOk = (req) => bearerOk(req, process.env.BOT_SECRET) || bearerOk(req, process.env.HOOK_SECRET);

// Hobby allows 12 functions, and api/ already has 12. /api/weight is a rewrite onto /api/health
// (vercel.json), which calls this. A direct /api/weight path counts too, in case the rewrite is not applied.
export function isWeightRequest(req) {
  if (req?.query?.route === "weight") return true;
  let u;
  try { u = new URL(req?.url || "/", "http://x"); } catch { return false; }
  return u.pathname === "/api/weight" || u.pathname === "/weight" || u.searchParams.get("route") === "weight";
}

export default async function handler(req, res) {
  const today = L.hZone(Date.now(), TZ).day;
  if (req.method === "GET") {
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
    return send(res, 200, { entries: kept(weightRows(await getJSON("weight.json")), today) });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!postOk(req)) return send(res, 401, { error: "unauthorized" });
  const b = await readBody(req, 1024);
  if (b.tooBig) return send(res, 413, { error: "too large" });
  if (b.bad) return send(res, 400, { error: "bad json" });
  const c = clean(b.json, today);
  if (c.error) return send(res, 400, { error: c.error });
  const entry = c.value;
  const prev = await getJSON("weight.json");
  const entries = kept(weightRows(prev).filter((e) => e.day !== entry.day).concat(entry).sort(byDay), today);
  if (!same(prev, { entries })) await putJSON("weight.json", { entries });
  let wakeRecorded = false;
  const win = L.hWakeWin(entry.day);
  if (entry.time >= win.from && entry.time <= win.to) {
    const raw = await getJSON("health.json");
    let st = raw && typeof raw.level === "number" && Array.isArray(raw.log) ? raw : L.hNew(today);
    const next = L.hWake(st, entry.day, entry.time);
    if (next) {
      st = L.hRollover(next, today);
      if (!same(raw, st)) await putJSON("health.json", st);
      wakeRecorded = true;
    }
  }
  return send(res, 200, { ok: true, entry, wakeRecorded });
}
