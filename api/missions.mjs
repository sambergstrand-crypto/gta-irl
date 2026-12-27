import { bearerOk, hasSession, cleanPayload, mergeDone, pendingDone, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";
import { applyGymRecoveryNote } from "./_lib/oura.mjs";
import L from "../lib.js";

// Calendar details stay with the sender. Wardrobe only needs Boise time and a dress context.
const kinds = new Set(["work", "campus", "dinner", "game", "casual", "travel", "formal", "active", "studio"]);
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
function cleanEvents(rows, today, writing) {
  if (!Array.isArray(rows)) return null;
  const last = L.hAdd(today, 30);
  const events = new Map();
  for (const row of rows) {
    const { day, time, kind } = row || {};
    if (!L.hValidDay(day) || day < today || day > last || typeof time !== "string" || !timePattern.test(time) || !kinds.has(kind)) {
      if (writing) return null; // Reject a bad snapshot without dropping previously valid events.
      continue; // Stored days roll out of the window, and unknown fields must never be returned.
    }
    events.set(day + time + kind, { day, time, kind });
  }
  return [...events.values()].sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
}

async function occasions(req, res) {
  const today = L.hZone(Date.now(), "America/Boise").day;
  if (req.method === "GET") {
    if (Object.hasOwn(req.headers, "authorization") || !hasSession(req)) return send(res, 401, { error: "locked" });
    const saved = await getJSON("occasions.json");
    return send(res, 200, { events: cleanEvents(saved?.events, today, false) ?? [] });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
  const b = await readBody(req);
  if (b.tooBig) return send(res, 413, { error: "too large" });
  const events = cleanEvents(b.json?.events, today, true);
  if (!events) return send(res, 400, { error: "bad events" });
  await putJSON("occasions.json", { events });
  return send(res, 200, { ok: true, events: events.length });
}

export default async function handler(req, res) {
  const route = req.query?.route ?? new URL(req.url || "/", "http://localhost").searchParams.get("route");
  if (route === "occasions") return occasions(req, res);
  if (req.method === "POST") {
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
    const b = await readBody(req);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    if (b.bad) return send(res, 400, { error: "bad json" });
    const c = cleanPayload(b.json);
    if (c.error) return send(res, 400, { error: c.error });
    await putJSON("missions.json", c.value);
    const ov = await getJSON("done.json");
    if (ov && Object.keys(ov).length) { const keep = Object.fromEntries(pendingDone(c.value, ov).map((p) => [p.key, ov[p.key]])); if (Object.keys(keep).length !== Object.keys(ov).length) await putJSON("done.json", keep); }
    return send(res, 200, { ok: true, missions: c.value.missions.length });
  }
  if (req.method === "GET") {
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    const m = await getJSON("missions.json");
    if (!m) return send(res, 404, { error: "none yet" });
    const today = L.hZone(Date.now(), "America/Boise").day;
    return send(res, 200, applyGymRecoveryNote(mergeDone(m, await getJSON("done.json")), await getJSON("health.json"), today));
  }
  send(res, 405, { error: "method" });
}
