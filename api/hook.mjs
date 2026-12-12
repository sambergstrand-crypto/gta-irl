import { bearerOk, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";
import L from "../lib.js";

const TZ = "America/Boise"; // owner's zone: the server stamps the time, the phone sends none
const OK = (v, lim) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim;

// iPhone Shortcuts automations: POST {event: wake|gym|bed|stack|car, lat?, lon?} with Bearer HOOK_SECRET.
// stack logs 5 g creatine only. Protein is a separate /api/health log.
export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  const secret = process.env.HOOK_SECRET;
  if (!secret || secret.length < 32) return send(res, 503, { error: "hook not configured" });
  if (!bearerOk(req, secret)) return send(res, 401, { error: "unauthorized" });
  const b = await readBody(req, 1024); let j = b.json;
  if (b.tooBig) return send(res, 413, { error: "too large" });
  if (b.bad || !j || typeof j !== "object") return send(res, 400, { error: "bad json" });
  // phone keyboards capitalise field names too ("Event", "Lat"): fold keys to lowercase into a prototype-free object, and accept numbers typed as text
  { const k = Object.create(null); if (!Array.isArray(j)) for (const [n, v] of Object.entries(j)) k[String(n).trim().toLowerCase().slice(0, 16)] = v; j = k; }
  for (const n of ["lat", "lon"]) if (typeof j[n] === "string" && /^-?\d{1,3}(\.\d{1,12})?$/.test(j[n].trim())) j[n] = Number(j[n].trim());
  if (typeof j.event === "string") j.event = j.event.trim().toLowerCase().slice(0, 16); // phone keyboards capitalise ("Car", "Wake "): accept those
  const now = Date.now(), z = L.hZone(now, TZ);
  if (j.event === "car") {
    if (!OK(j.lat, 90) || !OK(j.lon, 180)) return send(res, 400, { error: "bad coordinates" });
    const prev = await getJSON("car.json"); // skip repeats of the same spot within a minute (a looping Shortcut must not burn storage writes)
    const same = prev && Math.abs(prev.lat - j.lat) < 0.0002 && Math.abs(prev.lon - j.lon) < 0.0002 && now - Date.parse(prev.at) < 60000;
    if (!same) await putJSON("car.json", { lat: j.lat, lon: j.lon, at: new Date(now).toISOString() });
    return send(res, 200, { ok: true, event: "car", day: z.day, time: z.time });
  }
  if (!["wake", "gym", "bed", "stack"].includes(j.event)) return send(res, 400, { error: "bad event", got: String(j.event ?? "(nothing)").slice(0, 24), fields: Object.keys(j).slice(0, 6).join(", ") || "(none)" }); // tells the (authenticated) phone what arrived, to make Shortcut setup debuggable
  const cur = await getJSON("health.json"), r = L.hRecord(L.hRollover(cur, z.day), j.event, now, TZ);
  if (JSON.stringify(r.st) !== JSON.stringify(cur)) await putJSON("health.json", r.st);
  return send(res, 200, { ok: true, event: j.event, day: r.day, time: r.time });
}
