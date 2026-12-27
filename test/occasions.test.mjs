import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import L from "../lib.js";

const dir = await mkdtemp(path.join(tmpdir(), "lh-occasions-"));
test.after(() => rm(dir, { recursive: true, force: true }));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.BOT_SECRET = "fixture-bot-value";
process.env.SESSION_SECRET = "fixture-session-value";
process.env.HOOK_SECRET = "fixture-hook-value";
const { default: missions } = await import("../api/missions.mjs");
const { signValue } = await import("../api/_lib/core.mjs");
const { getJSON, putJSON } = await import("../api/_lib/store.mjs");

const owner = { cookie: "lh_session=" + signValue(process.env.SESSION_SECRET, 60000) };
const bot = { authorization: "Bearer " + process.env.BOT_SECRET };
const hook = { authorization: "Bearer " + process.env.HOOK_SECRET };
const today = L.hZone(Date.now(), "America/Boise").day;
const first = { day: today, time: "00:00", kind: "studio" };
const last = { day: L.hAdd(today, 30), time: "23:59", kind: "casual" };

async function call(method, headers, body, path = { url: "/api/missions?route=occasions" }) {
  const res = {
    setHeader(name, value) { this[name] = value; },
    end(text) { this.data = JSON.parse(text); }
  };
  await missions({ method, headers, body, ...path }, res);
  assert.equal(res["cache-control"], "private, no-store");
  return res;
}

test("only the owner reads and only the bot writes calendar occasions", async () => {
  for (const headers of [{}, hook, bot, { ...owner, ...hook }]) {
    assert.equal((await call("GET", headers)).statusCode, 401);
  }
  for (const headers of [{}, owner, hook]) {
    assert.equal((await call("POST", headers, { events: [first] })).statusCode, 401);
  }
  assert.equal((await call("DELETE", bot)).statusCode, 405);
  assert.deepEqual((await call("GET", owner)).data, { events: [] });
});

test("only approved fields persist, with sorted deduplicated replacements and no mission changes", async () => {
  const before = { updated: new Date().toISOString(), missions: [{ title: "sample", done: false }] };
  await putJSON("missions.json", before);
  const second = { ...first, time: "17:15", kind: "dinner" };
  const body = { events: [last, { ...second, title: "omit", guests: ["omit"] }, first, first], place: "omit" };
  const res = await call("POST", bot, body, { query: { route: "occasions" } });
  assert.deepEqual(res.data, { ok: true, events: 3 });
  const expected = { events: [first, second, last] };
  assert.deepEqual(await getJSON("occasions.json"), expected);
  assert.deepEqual((await call("GET", owner)).data, expected);
  await call("POST", bot, { events: [first] });
  assert.deepEqual((await call("GET", owner)).data, { events: [first] });
  await call("POST", bot, { events: [] });
  assert.deepEqual((await call("GET", owner)).data, { events: [] });
  assert.deepEqual(await getJSON("missions.json"), before);
  assert.deepEqual((await call("GET", owner, undefined, { url: "/api/missions" })).data.missions, before.missions);
});

test("malformed, over-limit or out-of-window snapshots cannot erase previous occasions", async () => {
  const saved = { events: [first] };
  await putJSON("occasions.json", saved);
  const invalid = [null, { day: L.hAdd(today, -1) }, { day: L.hAdd(today, 31) }, { day: "2026-02-30" },
    { time: "24:00" }, { time: ["00:00"] }, { time: "01:60" }, { kind: "unknown" }];
  for (const body of ["{bad", {}, { events: {} }, ...invalid.map(p => ({ events: [last, p && { ...first, ...p }] }))]) {
    assert.equal((await call("POST", bot, body)).statusCode, 400);
  }
  assert.equal((await call("POST", bot, { events: [], extra: "x".repeat(51200) })).statusCode, 413);
  assert.deepEqual(await getJSON("occasions.json"), saved);
});

test("the owner feed omits expired or malformed stored entries and metadata", async () => {
  await putJSON("occasions.json", { events: [
    { ...first, kind: "unknown" }, { ...first, day: L.hAdd(today, -1) }, { ...first, place: "omit" }
  ] });
  assert.deepEqual((await call("GET", owner)).data, { events: [first] });
});
