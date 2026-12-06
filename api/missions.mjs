import { bearerOk, hasSession, cleanPayload, mergeDone, pendingDone, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";

export default async function handler(req, res) {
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
    return m ? send(res, 200, mergeDone(m, await getJSON("done.json"))) : send(res, 404, { error: "none yet" });
  }
  send(res, 405, { error: "method" });
}
