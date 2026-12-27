import { bearerOk, hasSession, readBody, send } from "./core.mjs";
import { getJSON, putJSON } from "./store.mjs";
import { weightRows } from "./weight.mjs";
import L from "../../lib.js";

// Transport limits only. No scores, inferred measurements, or medical interpretation.
const limits = {
  steps: [0, 200000],
  readiness: [0, 100],
  sleep: [0, 100],
  lowest_hr_bpm: [1, 300],
  avg_hrv_ms: [0, 2000]
};
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const label = /^[A-Za-z0-9_.:-]{1,32}$/;
const validTime = t => typeof t === "string" && clock.test(t);
const validLabel = s => typeof s === "string" && label.test(s);

function clean(row, oldest, today) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const { day, time, source = "unknown" } = row;
  if (!L.hValidDay(day) || day < oldest || day > today || !validTime(time) || !validLabel(source)) return null;
  const entry = { day, time, source };
  let any = false;
  for (const [name, [min, max]] of Object.entries(limits)) {
    if (!Object.hasOwn(row, name)) continue;
    const value = row[name];
    if (value === null) continue; // No score yet on this sync.
    if (!Number.isInteger(value) || value < min || value > max) return null;
    entry[name] = value;
    any = true;
  }
  return any ? entry : null;
}

export default async function biometrics(req, res) {
  const read = req.method === "GET";
  if (!read && req.method !== "POST") return send(res, 405, { error: "method" });
  const bot = bearerOk(req, process.env.BOT_SECRET);
  if (!bot && !(read && !Object.hasOwn(req.headers, "authorization") && hasSession(req))) {
    return send(res, 401, { error: "unauthorized" });
  }
  const today = L.hZone(Date.now(), "America/Boise").day;
  const oldest = L.hAdd(today, -29);
  let patch;
  if (!read) {
    const b = await readBody(req, 1024);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    patch = clean(b.json, oldest, today);
    if (!patch) return send(res, 400, { error: "bad summary" });
  }
  const raw = await getJSON("biometrics.json");
  const byDay = new Map();
  for (const row of Array.isArray(raw?.entries) ? raw.entries : []) {
    const e = clean(row, oldest, today);
    if (e) byDay.set(e.day, e);
  }
  const ordered = () => [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
  if (read) {
    // Present a bounded owner view without granting browser access to /api/weight.
    const weighIns = weightRows(await getJSON("weight.json")).filter(e =>
      e.day >= oldest && e.day <= today && validTime(e.time) && validLabel(e.source)
    );
    // Reuse the existing ring feed only in the owner's display. Do not change
    // the bot's read/write contract or persist a second copy of the snapshot.
    if (!bot) {
      const ring = (await getJSON("health.json"))?.oura;
      if (Array.isArray(ring?.days) && Number.isFinite(Date.parse(ring.updated))) {
        const time = L.hZone(Date.parse(ring.updated)).time;
        for (const { day, readiness, sleep, steps } of ring.days) {
          if (!L.hValidDay(day) || day < oldest || day > today) continue;
          const entry = { day, time, source: "oura" };
          for (const [key, value] of Object.entries({ readiness, sleep, steps })) {
            if (Number.isFinite(value) && value >= 0 && value <= limits[key][1]) entry[key] = value;
          }
          if (Object.keys(entry).length > 3) byDay.set(day, { ...byDay.get(day), ...entry });
        }
        const w = ring.weight;
        if (L.hValidDay(w?.asOf) && w.asOf >= oldest && w.asOf <= today &&
            Number.isFinite(w.latestLb) && w.latestLb >= 50 && w.latestLb <= 700 &&
            !weighIns.some(row => row.day === w.asOf)) {
          weighIns.push({ day: w.asOf, time, source: "oura", weight_lb: w.latestLb, body_fat_pct: null });
          weighIns.sort((a, b) => a.day.localeCompare(b.day));
        }
      }
    }
    return send(res, 200, { entries: ordered(), weighIns });
  }
  const previous = byDay.get(patch.day);
  if (previous && previous.time > patch.time) return send(res, 409, { error: "older summary" });
  const entry = { ...previous, ...patch };
  byDay.set(entry.day, entry);
  const next = { entries: ordered() };
  if (JSON.stringify(raw) !== JSON.stringify(next)) await putJSON("biometrics.json", next);
  return send(res, 200, { ok: true, entry });
}
