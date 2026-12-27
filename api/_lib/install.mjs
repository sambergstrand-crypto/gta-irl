// Limited to this release's exact content and a short-lived upload credential.
// No user-data access. Remove with the app release after verifying storage.
import { createHash } from "node:crypto";
import { get, put } from "@vercel/blob";
import { files, partSize } from "./media-files.mjs";
import { safeEqual, send } from "./core.mjs";

const allowed = new Set(Object.values(files).flatMap(f => f.parts));
const hash = data => createHash("sha256").update(data).digest("hex");
export default async function install(req, res) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || "")?.[1];
  if (!token || !safeEqual(hash(token), "ce03115303948e23ee322af7065146a908a8ff3c74abe974752d7675787e844d") ||
      Date.now() >= Date.parse("2026-12-27T15:09:50.203Z") || process.env.VERCEL_ENV !== "production") {
    return send(res, 401, { error: "unauthorized" });
  }
  const id = req.query?.part;
  if (!allowed.has(id) || req.headers["content-type"] !== "application/octet-stream" ||
      !Buffer.isBuffer(req.body) || req.body.length > partSize || hash(req.body) !== id) {
    return send(res, 400, { error: "invalid part" });
  }
  const key = "character/" + id;
  await put(key, req.body, { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/octet-stream" });
  const stored = await get(key, { access: "private", useCache: false });
  if (stored?.statusCode !== 200 || hash(Buffer.from(await new Response(stored.stream).arrayBuffer())) !== id) {
    return send(res, 502, { error: "verification failed" });
  }
  return send(res, 200, { verified: id });
}
