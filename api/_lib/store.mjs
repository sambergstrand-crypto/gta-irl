// Storage: private Vercel Blob (never publicly fetchable). Local-only fallback: files in ./.data,
// used only when not running on Vercel and no Blob token is set.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { put, get, del, BlobPreconditionFailedError } from "@vercel/blob";

const local = !process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN;
const dir = process.env.LIFEHUD_DATA_DIR || path.join(process.cwd(), ".data");
const f = (n) => path.join(dir, n.replace(/[^\w.-]/g, "_"));
const etagOf = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function getJSON(name) {
  if (local) { try { return JSON.parse(await fs.readFile(f(name), "utf8")); } catch { return null; } }
  const r = await get(name, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text());
}
export async function putJSON(name, obj) {
  if (local) { await fs.mkdir(dir, { recursive: true }); return fs.writeFile(f(name), JSON.stringify(obj)); }
  await put(name, JSON.stringify(obj), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
}
export async function delJSON(name) {
  if (local) return fs.rm(f(name), { force: true });
  try { await del(name); } catch {}
}

// Compare-and-swap helpers for single-use Oura refresh tokens. Existing putJSON stays last-write-wins.
export async function getJSONMeta(name) {
  if (local) {
    try {
      const buf = await fs.readFile(f(name));
      return { value: JSON.parse(buf.toString("utf8")), etag: etagOf(buf) };
    } catch {
      return { value: null, etag: null };
    }
  }
  const r = await get(name, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return { value: null, etag: null };
  const text = await new Response(r.stream).text();
  const etag = typeof r.blob?.etag === "string" ? r.blob.etag.trim() : "";
  // Installed @vercel/blob 2.9.0 fills blob.etag from the response ETag header.
  // An existing blob with a blank etag cannot be locked, so callers must fail closed.
  return { value: JSON.parse(text), etag: etag || null, missingEtag: !etag };
}

async function withLocalLock(name, fn) {
  await fs.mkdir(dir, { recursive: true });
  const lock = f(name) + ".lock";
  for (let i = 0; i < 80; i++) {
    try {
      const h = await fs.open(lock, "wx");
      try { return await fn(); }
      finally { await h.close(); await fs.rm(lock, { force: true }); }
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      await sleep(10);
    }
  }
  throw new Error("lock timeout");
}

export async function putJSONCas(name, obj, etag) {
  const body = JSON.stringify(obj);
  if (local) {
    return withLocalLock(name, async () => {
      let cur = null;
      try { cur = etagOf(await fs.readFile(f(name))); } catch { cur = null; }
      if (etag == null) {
        if (cur != null) return { ok: false };
      } else if (cur !== etag) return { ok: false };
      await fs.writeFile(f(name), body);
      return { ok: true, etag: etagOf(Buffer.from(body)) };
    });
  }
  try {
    const opts = { access: "private", addRandomSuffix: false, contentType: "application/json" };
    // 2.9.0: ifMatch implies allowOverwrite unless allowOverwrite is explicitly false.
    if (etag) { opts.ifMatch = etag; opts.allowOverwrite = true; }
    else opts.allowOverwrite = false;
    const r = await put(name, body, opts);
    return { ok: true, etag: r.etag };
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError || e?.name === "BlobPreconditionFailedError") return { ok: false };
    if (!etag && /already exists|overwrite/i.test(String(e?.message || e))) return { ok: false };
    throw e;
  }
}
