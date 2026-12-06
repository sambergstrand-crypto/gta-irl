import { bearerOk, hasSession, cleanMoney, readBody, send } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";

export default async function handler(req, res) {
  if (req.method === "POST") {
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
    const b = await readBody(req, 8 * 1024);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    if (b.bad) return send(res, 400, { error: "bad json" });
    const c = cleanMoney(b.json);
    if (c.error) return send(res, 400, { error: c.error });
    await putJSON("money.json", { ...c.value, receivedAt: new Date().toISOString() });
    return send(res, 200, { ok: true });
  }
  if (req.method === "GET") {
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    const m = await getJSON("money.json");
    return m ? send(res, 200, m) : send(res, 404, { error: "none yet" });
  }
  send(res, 405, { error: "method" });
}
