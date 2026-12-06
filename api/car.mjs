import { hasSession, send } from "./_lib/core.mjs";
import { getJSON } from "./_lib/store.mjs";

export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  if (!hasSession(req)) return send(res, 401, { error: "locked" });
  const c = await getJSON("car.json");
  return c ? send(res, 200, c) : send(res, 404, { error: "none yet" });
}
