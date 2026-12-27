import install from "./_lib/install.mjs";
import { hasSession, send } from "./_lib/core.mjs";
import { getJSON } from "./_lib/store.mjs";

let registered = false;
export default async function handler(req, res) {
  if (req.method === "PUT") return install(req, res);
  if (hasSession(req)) return send(res, 200, { session: true, registered: true }); // cookie alone, no storage read
  if (!registered) { const db = await getJSON("creds.json"); registered = !!db?.creds?.length; } // once seen, skip the storage read
  send(res, 200, { session: false, registered });
}
