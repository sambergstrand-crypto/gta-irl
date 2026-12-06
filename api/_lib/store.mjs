// Storage: private Vercel Blob (never publicly fetchable). Local-only fallback: files in ./.data,
// used only when not running on Vercel and no Blob token is set.
import fs from "node:fs/promises";
import path from "node:path";
import { put, get, del } from "@vercel/blob";

const local = !process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN;
const dir = process.env.LIFEHUD_DATA_DIR || path.join(process.cwd(), ".data");
const f = (n) => path.join(dir, n.replace(/[^\w.-]/g, "_"));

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
