// Travel clock, far pins, and the offline write queue. Run: node --test test/travel.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const dir = await mkdtemp(path.join(tmpdir(), "lh-travel-"));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL_ENV;
process.env.BOT_SECRET = "bot-secret-0123456789abcdef";
process.env.SESSION_SECRET = "test-session-value-123";
process.env.HOOK_SECRET = "hook-secret-0123456789abcdefEXTRA";

const { signValue } = await import("../api/_lib/core.mjs");
const { getJSON } = await import("../api/_lib/store.mjs");
const { default: health } = await import("../api/health.mjs");
const { default: dispatch } = await import("../api/dispatch.mjs");
const { default: missions } = await import("../api/missions.mjs");
const L = require("../lib.js");

const BOISE = "America/Boise";
const MX = "America/Mexico_City";
const VAC = { start: "2026-12-14", end: "2026-12-20" };

function res() {
  return { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.raw = s; this.json = JSON.parse(s); } };
}
async function call(handler, req) {
  const r = res();
  await handler(req, r);
  return r;
}
const cookie = () => `lh_session=${signValue(process.env.SESSION_SECRET, 864e5)}`;
function mem() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test("Mexico midnight stays on the Boise day so vacation and focus do not roll early", () => {
  // 00:30 in Colima/Jalisco is still 23:30 the previous evening in Boise.
  const midnight = Date.parse("2026-12-17T06:30:00Z");
  assert.equal(L.hZone(midnight, MX).day, "2026-12-17");
  assert.equal(L.hZone(midnight, MX).time, "00:30");
  assert.equal(L.hZone(midnight, BOISE).day, "2026-12-16");
  assert.equal(L.hZone(midnight, BOISE).time, "23:30");
  assert.equal(L.hToday("2026-12-17", midnight), "2026-12-16");

  // Vacation ends Dec 20 Boise. 00:30 Dec 21 in Mexico is still Dec 20 in Boise.
  const lastNight = Date.parse("2026-12-21T06:30:00Z");
  const boiseDay = L.hZone(lastNight, BOISE).day;
  const mxDay = L.hZone(lastNight, MX).day;
  assert.equal(boiseDay, "2026-12-20");
  assert.equal(mxDay, "2026-12-21");
  const st = L.hVacSet(L.hNew(boiseDay), VAC);
  assert.equal(L.hVac(st, boiseDay), true);
  assert.equal(L.hVac(st, mxDay), false);
  assert.equal(L.hToday(mxDay, lastNight), boiseDay);

  // 06:50 in Mexico is 05:50 in Boise: wake-by 06:45 has not been missed yet.
  const early = Date.parse("2026-12-16T12:50:00Z");
  const b = L.hZone(early, BOISE), m = L.hZone(early, MX);
  assert.equal(b.time, "05:50");
  assert.equal(m.time, "06:50");
  const focus = L.hNew(b.day);
  const wake = (f) => f.list.find((x) => x.id === "wake").state;
  assert.equal(wake(L.hFocus(focus, b.day, b.time)), "pending");
  assert.equal(wake(L.hFocus(focus, b.day, m.time)), "missed");
});

test("landing day is the same calendar day in Phoenix, Boise, and Mexico", () => {
  // 1:34pm in Manzanillo is 12:34pm in Phoenix and Boise. The phone changes zone; the day does not.
  const land = Date.parse("2026-12-16T19:34:00Z");
  const phx = L.hZone(land, "America/Phoenix");
  const boise = L.hZone(land, "America/Boise");
  const mx = L.hZone(land, MX);
  assert.equal(phx.day, "2026-12-16");
  assert.equal(phx.time, "12:34");
  assert.equal(boise.day, phx.day);
  assert.equal(boise.time, phx.time);
  assert.equal(mx.day, "2026-12-16");
  assert.equal(mx.time, "13:34");
  assert.equal(L.hToday(mx.day, land), boise.day);
  assert.equal(L.hToday(phx.day, land), boise.day);
});

test("a mission with no coordinates and one far from Boise both stay usable", () => {
  const manzanillo = { lat: 19.118, lon: -104.356 };
  const list = L.cleanMissions({
    missions: [
      { title: "Land in Manzanillo", due: "3:00 PM", lat: manzanillo.lat, lon: manzanillo.lon, place: "Playa de Oro" },
      { title: "Think", due: "noon" }
    ]
  });
  assert.equal(list[0].lat, manzanillo.lat);
  assert.equal(list[0].lon, manzanillo.lon);
  assert.equal("lat" in list[1], false);
  const boise = { lat: 43.615, lon: -116.2023 };
  const miles = L.haversineMi(boise, manzanillo);
  assert.ok(miles > 1400 && miles < 2200);
  assert.equal(L.routeText({ dist: miles * 1609.344, dur: 0, approx: true }, "Playa de Oro").startsWith("~"), true);
  const cities = [["Boise", 43.615, -116.2023], ["Meridian", 43.6121, -116.3915]];
  assert.equal(L.nearCity(boise.lat, boise.lon, cities, 40), "Boise");
  assert.equal(L.nearCity(manzanillo.lat, manzanillo.lon, cities, 40), "");
  const framed = L.pointsNear(manzanillo, [[boise.lon, boise.lat], [manzanillo.lon, manzanillo.lat], [-104.35, 19.12]], 60);
  assert.deepEqual(framed, [[manzanillo.lon, manzanillo.lat], [-104.35, 19.12]]);
});

test("offline queue keeps the last tick, replays once, and does not store secrets", () => {
  const store = mem();
  let q = [];
  q = L.qPush(q, { id: "done00001", kind: "done", body: { key: "pod1", done: true } });
  q = L.qPush(q, { id: "done00002", kind: "done", body: { key: "pod1", done: false } });
  q = L.qPush(q, { id: "hlth00001", kind: "health", body: { action: "log", type: "strength", day: "2026-12-16", op: "hlth00001" } });
  q = L.qPush(q, { id: "hlth00002", kind: "health", body: { action: "log", type: "strength", day: "2026-12-16", op: "hlth00002" } });
  q = L.qPush(q, { id: "disp00001", kind: "dispatch", body: { key: "pod1", resend: false, op: "disp00001" } });
  assert.equal(q.filter((x) => x.kind === "done").length, 1);
  assert.equal(q.find((x) => x.kind === "done").body.done, false);
  assert.equal(q.filter((x) => x.kind === "health").length, 2);

  const applied = new Set();
  const first = L.qRun(q, (item) => {
    if (item.kind === "health") {
      if (applied.has(item.body.op)) return "dup";
      applied.add(item.body.op);
      return item.id === "hlth00002" ? "stop" : "ok";
    }
    return "ok";
  });
  assert.deepEqual(first.log.map((x) => x.code), ["ok", "ok", "stop"]);
  assert.deepEqual(first.q.map((x) => x.id), ["hlth00002", "disp00001"]);

  const second = L.qRun(first.q, (item) => (applied.has(item.body.op) ? "dup" : "ok"));
  assert.equal(second.log.find((x) => x.id === "hlth00002").code, "dup");
  assert.equal(applied.size, 2);
  assert.equal(second.q.length, 0);

  L.snapSave(store, { at: Date.parse("2026-12-16T18:00:00Z"), missions: [{ title: "Land" }], LIFE_HUD_KEY: "secret", HOOK_SECRET: "nope" });
  L.snapSave(store, { health: { level: 1, log: [] } });
  const snap = L.snapLoad(store);
  assert.equal(snap.at, Date.parse("2026-12-16T18:00:00Z"));
  assert.equal(snap.missions[0].title, "Land");
  assert.equal(snap.health.level, 1);
  assert.equal(JSON.stringify(snap).includes("secret"), false);
  assert.equal(L.syncLabel(snap.at, MX), "Offline, last synced 12:00 PM");
});

test("a future device day cannot log, and a repeated health or dispatch op does not double", async () => {
  const today = L.hZone(Date.now(), BOISE).day;
  const tomorrow = L.hAdd(today, 1);
  const ahead = await call(health, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { action: "log", type: "strength", day: tomorrow, op: "future0001" } });
  assert.equal(ahead.statusCode, 400);

  const once = await call(health, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { action: "log", type: "strength", day: today, op: "replay0001" } });
  assert.equal(once.statusCode, 200);
  assert.equal(once.json.log.filter((e) => e.type === "strength" && e.day === today).length, 1);
  const twice = await call(health, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { action: "log", type: "strength", day: today, op: "replay0001" } });
  assert.equal(twice.statusCode, 200);
  assert.equal((await getJSON("health.json")).log.filter((e) => e.type === "strength" && e.day === today).length, 1);

  const posted = await call(missions, { method: "POST", headers: { authorization: `Bearer ${process.env.BOT_SECRET}` }, body: { updated: new Date().toISOString(), overdueTasks: 0, missions: [{ title: "Land", id: "land1", done: false, agent: { id: "bot_1", name: "Grok" }, goal: "Get to the hotel." }] } });
  assert.equal(posted.statusCode, 200);
  const send = () => call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: "land1", op: "dispReplay1", resend: true } });
  const a = await send();
  const b = await send();
  assert.equal(a.statusCode, 200);
  assert.equal(b.statusCode, 200);
  assert.equal(b.json.sentAt, a.json.sentAt);
  const pending = await call(dispatch, { method: "GET", headers: { authorization: `Bearer ${process.env.BOT_SECRET}` } });
  assert.equal(pending.json.pending.length, 1);
});

test("the service worker updates itself and does not cache API or secrets", async () => {
  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /\/api\//);
  assert.equal(sw.includes("LIFE_HUD_KEY"), false);
  assert.equal(sw.includes("HOOK_SECRET"), false);
  assert.equal(sw.includes("lifehud.snap"), false);
});

test.after(async () => { await rm(dir, { recursive: true, force: true }); });
