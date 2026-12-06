import { bearerOk, hasSession, originInfo, readBody, send, mkey, pendingDone } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";

export default async function handler(req, res) {
  if (req.method === "GET") { // bot: what did Sam tick off that the bot's list does not show yet
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
    const [m, ov] = await Promise.all([getJSON("missions.json"), getJSON("done.json")]);
    return send(res, 200, { pending: m ? pendingDone(m, ov) : [] });
  }
  if (req.method === "POST") { // owner: session cookie + allowed Origin, then body
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    if (!originInfo(req)) return send(res, 403, { error: "origin" });
    const b = await readBody(req, 2048);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    const j = b.json;
    if (b.bad || !j || typeof j.key !== "string" || typeof j.done !== "boolean") return send(res, 400, { error: "bad body" });
    const m = await getJSON("missions.json");
    if (!m || !m.missions.some((x) => mkey(x) === j.key)) return send(res, 400, { error: "unknown key" });
    const ov = Object.assign(Object.create(null), (await getJSON("done.json")) || {}); // no prototype: a key like "__proto__" is just a key
    ov[j.key] = { done: j.done, at: new Date().toISOString() };
    const keep = Object.entries(ov).sort((x, y) => y[1].at.localeCompare(x[1].at)).slice(0, 50); // newest 50
    await putJSON("done.json", Object.fromEntries(keep));
    return send(res, 200, { ok: true });
  }
  send(res, 405, { error: "method" });
}
