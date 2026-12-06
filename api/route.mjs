import { hasSession, originInfo, readBody, send } from "./_lib/core.mjs";

// Owner-only routing proxy: phones block direct calls to the public route services. POST only, so coordinates never sit in URLs/logs.
// Hosts are fixed here; the client only supplies four validated numbers and a boolean. Nothing is logged.
const BIKE = ["https://routing.openstreetmap.de/routed-bike", "https://routing.openstreetmap.de/routed-car", "https://router.project-osrm.org"];
const CAR = BIKE.slice(1);
const num = (v, lim) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim;
const pt = (p) => !!p && typeof p === "object" && num(p.lat, 90) && num(p.lon, 180);
const BUDGET_MS = 9000; // under the 10 s free-plan function limit

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!hasSession(req)) return send(res, 401, { error: "locked" });
  if (!originInfo(req)) return send(res, 403, { error: "origin" });
  const b = await readBody(req, 1024);
  if (b.tooBig) return send(res, 413, { error: "too large" });
  const j = b.json;
  if (b.bad || !j || typeof j !== "object" || !pt(j.from) || !pt(j.to)) return send(res, 400, { error: "bad body" });
  const { from, to } = j, path = `/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
  const end = Date.now() + BUDGET_MS;
  for (const base of j.bike === true ? BIKE : CAR) {
    const left = end - Date.now(); if (left < 500) break;
    const c = new AbortController(), t = setTimeout(() => c.abort(), Math.min(5000, left));
    try {
      const r = await fetch(base + path, { signal: c.signal, redirect: "error", headers: { "user-agent": "life-hud personal app" } });
      const d = await r.json(), rt = d && d.code === "Ok" && d.routes && d.routes[0];
      const cs = rt && rt.geometry && rt.geometry.coordinates;
      if (Array.isArray(cs) && cs.length > 1 && Number.isFinite(rt.distance) && Number.isFinite(rt.duration)) {
        const step = Math.max(1, Math.ceil(cs.length / 5000)), out = [];
        for (let i = 0; i < cs.length; i += step) out.push(cs[i]);
        if (out[out.length - 1] !== cs[cs.length - 1]) out.push(cs[cs.length - 1]);
        if (out.every((p) => Array.isArray(p) && num(p[0], 180) && num(p[1], 90)))
          return send(res, 200, { coords: out.map((p) => [p[0], p[1]]), dist: rt.distance, dur: rt.duration }, { "cache-control": "no-store" });
      }
    } catch {} finally { clearTimeout(t); }
  }
  send(res, 502, { error: "no route" }, { "cache-control": "no-store" });
}
