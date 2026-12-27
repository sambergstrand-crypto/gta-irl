// The private endpoint serves bounded parts. Local previews serve the whole file.
export async function readMedia(path, type, signal) {
  async function part(i) {
    const response = await fetch(path+"?chunk="+i, {signal, cache:"no-store"});
    if (!response.ok) throw Error("Media unavailable");
    return response;
  }
  const first = await part(0);
  const count = Number(first.headers.get("X-Parts") || 1);
  if (!Number.isInteger(count) || count < 1 || count > 10) throw Error("Invalid media");
  const chunks = await Promise.all(Array.from({length:count}, async (_,i) =>
    (i ? await part(i) : first).blob()));
  return new Blob(chunks, {type});
}
