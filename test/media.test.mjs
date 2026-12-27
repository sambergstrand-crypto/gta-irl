import test from "node:test";
import assert from "node:assert/strict";
import media from "../api/_lib/media.mjs";
import { files, partSize } from "../api/_lib/media-files.mjs";
import { signValue } from "../api/_lib/core.mjs";
import { readMedia } from "../media.js";
import { readFile } from "node:fs/promises";

process.env.SESSION_SECRET = "fixture-session-value";
const owner = {cookie:"lh_session="+signValue(process.env.SESSION_SECRET,60000)};
const name = "wardrobe/lineup.mp4";
async function call(headers, query, read, method="GET") {
  const res={setHeader(k,v){this[k.toLowerCase()]=v},end(body){this.body=body}};
  await media({headers,query,method},res,read);
  assert.equal(res["cache-control"],"private, no-store");
  return res;
}
test("only the owner can fetch listed parts, and no uploads are accepted",async()=>{
  let reads=0;
  const storage=()=>{reads++};
  for(const headers of [{},{cookie:"lh_session=expired"},{authorization:"Bearer fake"}])
    assert.equal((await call(headers,{media:name},storage)).statusCode,401);
  for(const query of [{media:"../health.json"},{media:"constructor"},{media:[name]},{media:name,chunk:"4"},{media:name,chunk:["0"]}])
    assert.equal((await call(owner,query,storage)).statusCode,404);
  assert.equal((await call(owner,{media:name},storage,"PUT")).statusCode,405);
  assert.equal(reads,0);
  assert.equal((await call(owner,{media:name},storage)).statusCode,503);
  assert.equal((await call(owner,{media:name},()=>({statusCode:200,stream:new Uint8Array(1)}))).statusCode,503);
});
test("private multipart video reassembles in order and fails on a locked part",async t=>{
  const file=files[name];
  let locked=false;
  t.mock.method(globalThis,"fetch",async path=>{
    const chunk=new URL(path,"http://localhost").searchParams.get("chunk");
    const res=await call(locked&&chunk==="2"?{}:owner,{media:name,chunk},(key,opts)=>{
      assert.equal(key,"character/"+file.parts[chunk]);
      assert.equal(opts.access,"private");
      return {statusCode:200,stream:Buffer.alloc(Math.min(partSize,file.length-chunk*partSize),Number(chunk))};
    });
    return new Response(res.body,{status:res.statusCode,headers:{"X-Parts":res["x-parts"]||""}});
  });
  const data=await readMedia(name,"video/mp4");
  assert.equal(data.size,file.length);
  for(let i=0;i<file.parts.length;i++)
    assert.equal(new Uint8Array(await data.slice(i*partSize,i*partSize+1).arrayBuffer())[0],i);
  locked=true;
  await assert.rejects(readMedia(name,"video/mp4"),/unavailable/);
});
test("worker caches public code only",async()=>{
  const sw=await readFile(new URL("../sw.js",import.meta.url),"utf8");
  const shell=JSON.parse(sw.match(/const ASSETS = (.*);/)[1]);
  assert.ok(shell.includes("/media.js"));
  assert.ok(!shell.some(url=>/^\/(assets|api)\//.test(url)));
  assert.match(sw,/pathname.startsWith\("\/assets\/"\)/);
});
