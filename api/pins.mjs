import { hasSession, originInfo, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";
import L from "../lib.js";

// Private saved places: the owner's whole pin overlay {saved, hidden, updated(ms)}. The newer `updated` wins.
export default async function handler(req, res) {
  if (req.method === "GET") {
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    const s = await getJSON("pins.json");
    return s ? send(res, 200, s) : send(res, 404, { error: "none yet" });
  }
  if (req.method === "POST") {
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    if (!originInfo(req)) return send(res, 403, { error: "origin" });
    const b = await readBody(req, 32768);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    if (b.bad) return send(res, 400, { error: "bad json" });
    const c = L.pinsClean(b.json);
    if (c.error) return send(res, 400, { error: c.error });
    c.value.updated = Math.min(c.value.updated, Date.now() + 5 * 6e4); // a clock far in the future cannot lock out later saves
    const cur = await getJSON("pins.json");
    if (cur && cur.updated > c.value.updated) return send(res, 200, { ok: true, kept: "server", ...cur });
    await putJSON("pins.json", c.value);
    return send(res, 200, { ok: true, kept: "yours", ...c.value });
  }
  send(res, 405, { error: "method" });
}
