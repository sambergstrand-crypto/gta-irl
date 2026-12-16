// Dispatch queue + optional mission agent/goal. Run: node --test test/dispatch.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const dir = await mkdtemp(path.join(tmpdir(), "lh-"));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL_ENV;
process.env.BOT_SECRET = "test-secret-value-123";
process.env.SESSION_SECRET = "test-session-value-123";
delete process.env.DISPATCH_WEBHOOK_URL;
delete process.env.DISPATCH_WEBHOOK_SECRET;

const { cleanPayload, signValue, mkey } = await import("../api/_lib/core.mjs");
const { default: missions } = await import("../api/missions.mjs");
const { default: dispatch } = await import("../api/dispatch.mjs");
const { default: done } = await import("../api/done.mjs");
const { default: money } = await import("../api/money.mjs");
const { default: health } = await import("../api/health.mjs");
const L = require("../lib.js");

const SECRET = process.env.BOT_SECRET;
const base = {
  updated: "2026-12-07T18:00:00.000Z",
  overdueTasks: 0,
  missions: [{ title: "Finish the podcast cut", hl: "podcast cut", due: "5:00 PM", done: false, overdue: false, pin: "Home", note: "Export it.", id: "pod1" }]
};

function res() {
  return { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.raw = s; this.json = JSON.parse(s); } };
}
async function call(handler, req) {
  const r = res();
  await handler(req, r);
  return r;
}
const cookie = () => `lh_session=${signValue(process.env.SESSION_SECRET, 864e5)}`;

test("old mission payloads stay valid and gain no agent or goal", () => {
  const c = cleanPayload(JSON.parse(JSON.stringify(base)));
  assert.equal(c.error, undefined);
  assert.equal("agent" in c.value.missions[0], false);
  assert.equal("goal" in c.value.missions[0], false);
  assert.equal(c.value.missions[0].title, "Finish the podcast cut");
  assert.equal(c.value.missions[0].id, "pod1");
  const ui = L.cleanMissions(c.value);
  assert.equal(ui[0].canSend, undefined);
  assert.equal(ui[0].key, "pod1");
  assert.equal(ui[0].title, "Finish the podcast cut");
});

test("agent and goal are kept when present, and a bad agent is rejected", () => {
  const good = cleanPayload({ ...base, missions: [{ ...base.missions[0], agent: { id: "bot_1", name: "Grok", extra: 1 }, goal: "  Export the episode.  " }] });
  assert.equal(good.error, undefined);
  assert.deepEqual(good.value.missions[0].agent, { id: "bot_1", name: "Grok" });
  assert.equal(good.value.missions[0].goal, "Export the episode.");
  const ui = L.cleanMissions(good.value);
  assert.equal(ui[0].canSend, true);
  assert.equal(ui[0].agent.name, "Grok");
  assert.equal("goal" in ui[0], false);
  const nasty = L.cleanMissions({ missions: [{ ...base.missions[0], agent: { id: "b", name: "<img>" }, goal: "go" }] });
  assert.equal(nasty[0].agent.name.includes("<"), false);
  assert.equal(cleanPayload({ ...base, missions: [{ ...base.missions[0], agent: { id: "", name: "Grok" }, goal: "go" }] }).error, "bad agent");
  assert.equal(cleanPayload({ ...base, missions: [{ ...base.missions[0], goal: 4 }] }).error, "bad goal");
});

test("POST /api/dispatch queues once per day, GET returns it once, resend queues again", async () => {
  const posted = await call(missions, { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: { ...base, missions: [{ ...base.missions[0], agent: { id: "bot_1", name: "Grok" }, goal: "Export the episode and stop only on a real blocker." }] } });
  assert.equal(posted.statusCode, 200);

  const noAuth = await call(dispatch, { method: "GET", headers: {} });
  assert.equal(noAuth.statusCode, 401);

  const locked = await call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000" }, body: { key: "pod1" } });
  assert.equal(locked.statusCode, 401);

  const sent = await call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: "pod1" } });
  assert.equal(sent.statusCode, 200);
  assert.equal(typeof sent.json.sentAt, "string");

  const again = await call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: "pod1" } });
  assert.equal(again.statusCode, 409);

  const got = await call(dispatch, { method: "GET", headers: { authorization: `Bearer ${SECRET}` } });
  assert.equal(got.statusCode, 200);
  assert.equal(got.json.pending.length, 1);
  const item = got.json.pending[0];
  assert.equal(item.missionId, "pod1");
  assert.equal(item.title, "Finish the podcast cut");
  assert.deepEqual(item.agent, { id: "bot_1", name: "Grok" });
  assert.equal(item.goal, "Export the episode and stop only on a real blocker.");
  assert.equal(typeof item.requestedAt, "string");
  assert.equal(mkey({ id: "pod1", title: "x" }), item.missionId);

  const empty = await call(dispatch, { method: "GET", headers: { authorization: `Bearer ${SECRET}` } });
  assert.deepEqual(empty.json.pending, []);

  const list = await call(missions, { method: "GET", headers: { cookie: cookie() } });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json.missions[0].sentAt, undefined);
  assert.equal(list.json.missions[0].done, false);
  const ui = L.cleanMissions(list.json);
  assert.equal(ui[0].canSend, true);
  assert.equal(ui[0].sentAt, undefined);

  const resent = await call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: "pod1", resend: true } });
  assert.equal(resent.statusCode, 200);
  const got2 = await call(dispatch, { method: "GET", headers: { authorization: `Bearer ${SECRET}` } });
  assert.equal(got2.json.pending.length, 1);
  assert.equal(got2.json.pending[0].missionId, "pod1");
});

test("current payloads still round-trip missions, ticks, money, and health", async () => {
  const old = JSON.parse(JSON.stringify(base));
  const posted = await call(missions, { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: old });
  assert.equal(posted.statusCode, 200);
  assert.deepEqual(posted.json, { ok: true, missions: 1 });
  const list = await call(missions, { method: "GET", headers: { cookie: cookie() } });
  assert.equal(list.statusCode, 200);
  assert.deepEqual(Object.keys(list.json).sort(), ["missions", "overdueTasks", "updated"]);
  assert.equal("agent" in list.json.missions[0], false);
  assert.equal("goal" in list.json.missions[0], false);
  assert.equal(list.json.missions[0].title, "Finish the podcast cut");
  assert.equal(list.json.missions[0].done, false);
  const ui = L.cleanMissions(list.json);
  assert.equal(ui[0].canSend, undefined);
  assert.equal(ui[0].title, "Finish the podcast cut");

  const tick = await call(done, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: "pod1", done: true } });
  assert.equal(tick.statusCode, 200);
  assert.deepEqual(tick.json, { ok: true });
  const pending = await call(done, { method: "GET", headers: { authorization: `Bearer ${SECRET}` } });
  assert.equal(pending.statusCode, 200);
  assert.equal(pending.json.pending.length, 1);
  assert.equal(pending.json.pending[0].key, "pod1");
  assert.equal(pending.json.pending[0].done, true);
  const ticked = await call(missions, { method: "GET", headers: { cookie: cookie() } });
  assert.equal(ticked.json.missions[0].done, true);

  const today = L.hZone(Date.now(), "America/Boise").day;
  const mon = await call(money, { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: { updated: new Date().toISOString(), netWorth: 8200, weekBudget: 400, weekSpent: 49, weekStart: today, transactions: [{ label: "Gym membership", amount: -49, date: today }] } });
  assert.equal(mon.statusCode, 200);
  assert.deepEqual(mon.json, { ok: true });
  const gotM = await call(money, { method: "GET", headers: { cookie: cookie() } });
  assert.equal(gotM.statusCode, 200);
  assert.equal(gotM.json.netWorth, 8200);
  assert.equal(gotM.json.weekBudget, 400);
  assert.equal(gotM.json.transactions[0].label, "Gym membership");
  assert.equal(L.cleanMoney(gotM.json).weekLeft, 351);

  const logged = await call(health, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { action: "log", type: "strength", day: today } });
  assert.equal(logged.statusCode, 200);
  assert.equal(logged.json.log.some((e) => e.type === "strength" && e.day === today), true);
  const gotH = await call(health, { method: "GET", headers: { cookie: cookie() }, url: `/?day=${today}` });
  assert.equal(gotH.statusCode, 200);
  assert.equal(gotH.json.log.some((e) => e.type === "strength" && e.day === today), true);
  assert.equal(typeof gotH.json.level, "number");
});

test("missions without agent and goal cannot be dispatched", async () => {
  await call(missions, { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: base });
  const r = await call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: "pod1" } });
  assert.equal(r.statusCode, 400);
});

test.after(async () => { await rm(dir, { recursive: true, force: true }); });
