import { hasSession, originInfo, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";
import L from "../lib.js"; // shared pure rollover/caps logic (same file the browser runs)

const load = async (today) => L.hRollover(await getJSON("health.json"), today);
// write only when a week actually rolled over: saves storage writes and stops a stale read overwriting a fresh log
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export default async function handler(req, res) {
  if (req.method === "GET") { // owner only; ?day=YYYY-MM-DD is the device's local day
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    const today = L.hToday(req.query?.day || new URL(req.url || "/", "http://x").searchParams.get("day"));
    const raw = await getJSON("health.json"), st = L.hRollover(raw, today); if (!same(raw, st)) await putJSON("health.json", st);
    return send(res, 200, st);
  }
  if (req.method === "POST") {
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    if (!originInfo(req)) return send(res, 403, { error: "origin" });
    const b = await readBody(req, 2048), j = b.json;
    if (b.tooBig) return send(res, 413, { error: "too large" });
    if (b.bad || !j || !["log", "undo"].includes(j.action) || !L.hTYPES.includes(j.type) || !L.hValidDay(j.day)) return send(res, 400, { error: "bad body" });
    const today = L.hToday(j.day);
    if (today !== j.day) return send(res, 400, { error: "bad day" });
    const st = await load(today), next = (j.action === "log" ? L.hLog : L.hUndo)(st, j.type, j.day);
    if (!next) return send(res, 400, { error: "refused" });
    await putJSON("health.json", next);
    return send(res, 200, next);
  }
  send(res, 405, { error: "method" });
}
