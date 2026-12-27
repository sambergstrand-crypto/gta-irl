import { get } from "@vercel/blob";
import { hasSession, send } from "./core.mjs";
import { files, partSize } from "./media-files.mjs";

export default async function media(req, res, read = get) {
  if (!hasSession(req)) return send(res, 401, { error: "locked" });
  if (req.method !== "GET") return send(res, 405, { error: "method" });
  const { media: name, chunk = "0" } = req.query;
  if (typeof name !== "string" || !Object.hasOwn(files, name) ||
      typeof chunk !== "string" || !/^\d$/.test(chunk) || !files[name].parts[chunk]) {
    return send(res, 404, { error: "unknown media" });
  }
  const { parts, length } = files[name];
  const key = "character/" + parts[chunk];
  try {
    const data = await read(key, { access: "private", useCache: false });
    if (data?.statusCode !== 200) throw Error();
    const bytes = Buffer.from(await new Response(data.stream).arrayBuffer());
    if (bytes.length !== Math.min(partSize, length - chunk * partSize)) throw Error();
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", name.endsWith(".webp") ? "image/webp" :
      name.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream");
    res.setHeader("X-Parts", String(parts.length));
    res.statusCode = 200;
    res.end(bytes);
  } catch {
    return send(res, 503, { error: "media unavailable" });
  }
}
