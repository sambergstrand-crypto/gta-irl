import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import L from "../lib.js";

const dir = await mkdtemp(path.join(tmpdir(), "lh-biometrics-"));
test.after(() => rm(dir, { recursive: true, force: true }));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.BOT_SECRET = "fixture-bot-value";
process.env.SESSION_SECRET = "fixture-session-value";
process.env.HOOK_SECRET = "fixture-hook-value";
const { default: health } = await import("../api/health.mjs");
const { signValue } = await import("../api/_lib/core.mjs");
const { getJSON, putJSON } = await import("../api/_lib/store.mjs");
const owner = { cookie: "lh_session=" + signValue(process.env.SESSION_SECRET, 60000) };
const bot = { authorization: "Bearer " + process.env.BOT_SECRET };
const hook = { authorization: "Bearer " + process.env.HOOK_SECRET };
const today = L.hZone(Date.now()).day;
const first = L.hAdd(today, -29);
const row = { day: today, time: "00:00", source: "grok", steps: 0 };

async function call(method, headers, body, path = { url: "/api/health?route=biometrics" }) {
  const res = {
    setHeader(name, value) { this[name] = value; },
    end(text) { this.data = JSON.parse(text); }
  };
  await health({ method, headers, body, ...path }, res);
  assert.equal(res["cache-control"], "private, no-store");
  return res;
}

test.beforeEach(async () => {
  await putJSON("health.json", null);
  await putJSON("biometrics.json", { entries: [] });
  await putJSON("weight.json", { entries: [] });
});

test("only bot writes, session reads and an explicit authorization header takes priority", async () => {
  for (const headers of [{}, hook, { ...owner, ...hook }, { ...owner, authorization: "" }]) {
    assert.equal((await call("GET", headers)).statusCode, 401);
  }
  for (const headers of [{}, owner, hook]) assert.equal((await call("POST", headers, row)).statusCode, 401);
  assert.equal((await call("DELETE", bot)).statusCode, 405);
  const empty = { entries: [], weighIns: [] };
  assert.deepEqual((await call("GET", owner)).data, empty);
  assert.deepEqual((await call("GET", bot, undefined, { query: { route: "biometrics" } })).data, empty);
  assert.equal((await call("GET", owner, undefined, { url: "/api/weight" })).statusCode, 401);
});

test("sparse daily patches preserve zero, skip unchecked fields, and handle retries and out-of-order data", async () => {
  const morning = { ...row, day: first, time: "06:00", sleep: 81, readiness: 74 };
  const update = { day: first, time: "12:00", source: "grok", steps: 2570, avg_hrv_ms: 52, lowest_hr_bpm: 64 };
  assert.equal((await call("POST", bot, { ...row, notes: "omit" })).statusCode, 200);
  await call("POST", bot, morning);
  const entry = { ...morning, ...update };
  for (let i = 0; i < 2; i++) assert.deepEqual((await call("POST", bot, update)).data, { ok: true, entry });
  assert.equal((await call("POST", bot, morning)).statusCode, 409);
  assert.deepEqual((await call("GET", owner)).data.entries, [entry, row]);
  assert.deepEqual(await getJSON("biometrics.json"), { entries: [entry, row] });
  assert.equal(await getJSON("health.json"), null);
});

test("malformed and out-of-window packets cannot change the feed", async () => {
  for (const patch of [{day:first,time:"00:00"}, { ...row, day:L.hAdd(today,-30) }, { ...row, day:L.hAdd(today,1) },
    { ...row,time:"24:00" }, { ...row,source:"<html>" }, { ...row,steps:null }, { ...row,steps:1.5 },
    { ...row,steps:200001 }, { ...row,sleep:101 }, { ...row,readiness:-1 }, { ...row,readiness:61.5 }, { ...row,lowest_hr_bpm:0 }, { ...row,avg_hrv_ms:"35" }, "{bad"]) {
    assert.equal((await call("POST", bot, patch)).statusCode, 400);
  }
  assert.equal((await call("POST", bot, { ...row, junk:"a".repeat(1025) })).statusCode, 413);
  assert.deepEqual(await getJSON("biometrics.json"), { entries: [] });
});

test("the owner sees only recent allowlisted values, independent of the two feeds' dates", async () => {
  const weight = { day:first, time:"06:35", source:"ios-shortcut", weight_lb:170.1, body_fat_pct:null };
  const old = L.hAdd(today, -30);
  await putJSON("weight.json", { entries: [{...weight,day:old}, {...weight,note:"omit"}] });
  await putJSON("biometrics.json", { entries: [{...row,day:old}, {...row,note:"omit"}] });
  for (const headers of [owner, bot]) {
    assert.deepEqual((await call("GET", headers)).data, { entries:[row], weighIns:[weight] });
  }
});

test("an hourly Oura update preserves earlier scores when a field is null", async () => {
  const sunrise = { ...row, source:"oura", readiness:85, sleep:80 };
  await call("POST", bot, sunrise);
  const patch = { ...row, source:"oura", time:"13:00", steps:30 };
  const response = await call("POST", bot, { ...patch, readiness:null, sleep:null, bedtimeStart:"omit" });
  assert.deepEqual(response.data.entry, { ...sunrise, ...patch });
  assert.deepEqual((await call("GET",owner)).data.entries, [response.data.entry]);
});

test("owner Fitness merges ring scores, leaving the scale, overnight readings and bot feed intact", async () => {
  await putJSON("health.json", { oura: { updated: new Date().toISOString(),
    days: [{day:today, readiness:81, sleep:null, steps:300}, {day:first,steps:0}, {day:L.hAdd(first,-1),steps:2}],
    weight: { asOf:today, latestLb:152 } } });
  await call("POST", bot, {...row, avg_hrv_ms:64, sleep:83});
  const data=(await call("GET",owner)).data;
  assert.deepEqual(data.entries.map(r=>r.steps),[0,300]);
  assert.equal(data.entries[1].avg_hrv_ms,64);
  assert.equal(data.entries[1].readiness,81);
  assert.equal(data.entries[1].sleep,83);
  assert.equal(data.weighIns[0].weight_lb,152);
  await putJSON("weight.json",{entries:[{day:today,time:"06:02",source:"scale",weight_lb:151,body_fat_pct:19}]});
  const next=(await call("GET",owner)).data;
  assert.equal(next.weighIns.length,1);
  assert.equal(next.weighIns[0].body_fat_pct,19);
  const feed=(await call("GET",bot)).data;
  assert.equal(feed.entries.length,1);
  assert.equal(feed.entries[0].steps,0);
});
