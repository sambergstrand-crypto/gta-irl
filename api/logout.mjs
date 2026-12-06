import { cookieHeader, COOKIE, send } from "./_lib/core.mjs";

export default function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "POST only" });
  send(res, 200, { ok: true }, { "set-cookie": cookieHeader(COOKIE, "", 0) });
}
