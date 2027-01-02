// Morning weigh-ins. Run: node --test test/weight.test.mjs
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);

const dir = await mkdtemp(path.join(tmpdir(), "lh-weight-"));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL_ENV;
process.env.BOT_SECRET = "bot-secret-0123456789abcdef";
process.env.SESSION_SECRET = "test-session-value-123";
process.env.HOOK_SECRET = "hook-secret-0123456789abcdefEXTRA";

const { signValue } = await import("../api/_lib/core.mjs");
const { getJSON, putJSON } = await import("../api/_lib/store.mjs");
const { default: weight } = await import("../api/_lib/weight.mjs");
const { default: health } = await import("../api/health.mjs");
const L = require("../lib.js");

const BOT = process.env.BOT_SECRET;
const HOOK = process.env.HOOK_SECRET;
const TZ = "America/Boise";
const today = L.hZone(Date.now(), TZ).day;

function res() {
  return { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.raw = s; this.json = JSON.parse(s); } };
}
async function call(req) {
  const r = res();
  await weight(req, r);
  return r;
}
async function callHealth(req) {
  const r = res();
  await health(req, r);
  return r;
}
const bot = () => ({ authorization: `Bearer ${BOT}` });
const hook = () => ({ authorization: `Bearer ${HOOK}` });
const cookie = () => `lh_session=${signValue(process.env.SESSION_SECRET, 864e5)}`;
const keys = (e) => Object.keys(e).sort();
const ENTRY_KEYS = ["body_fat_pct", "day", "source", "time", "weight_lb"];

function body(day, extra = {}) {
  return { day, time: "07:30", weight_lb: 187.4, body_fat_pct: null, source: "ios-shortcut", ...extra };
}

test.describe("POST and GET /api/weight", { concurrency: false }, () => {
  test("POST rejects a missing or wrong token and accepts the shortcut or bot bearer", async () => {
    await putJSON("weight.json", null);
    await putJSON("health.json", null);
    const open = await call({ method: "POST", headers: {}, body: body(today) });
    assert.equal(open.statusCode, 401);
    assert.equal(open.json.error, "unauthorized");
    const wrong = await call({ method: "POST", headers: { authorization: "Bearer not-the-secret" }, body: body(today) });
    assert.equal(wrong.statusCode, 401);
    assert.equal(wrong.json.error, "unauthorized");
    const session = await call({ method: "POST", headers: { cookie: cookie(), origin: "http://localhost:3000" }, body: body(today) });
    assert.equal(session.statusCode, 401);
    assert.equal(await getJSON("weight.json"), null);

    const phone = await call({ method: "POST", headers: hook(), body: body(today, { time: "12:00" }) });
    assert.equal(phone.statusCode, 200);
    assert.equal(phone.json.ok, true);
    assert.equal(phone.json.wakeRecorded, false);
    assert.deepEqual(phone.json.entry, { day: today, time: "12:00", weight_lb: 187.4, body_fat_pct: null, source: "ios-shortcut" });
    assert.deepEqual(keys(phone.json.entry), ENTRY_KEYS);

    const again = await call({ method: "POST", headers: bot(), body: body(today, { time: "12:00", weight_lb: 186.2, source: "bot" }) });
    assert.equal(again.statusCode, 200);
    assert.equal(again.json.entry.weight_lb, 186.2);
    assert.equal(again.json.entry.source, "bot");
    const saved = await getJSON("weight.json");
    assert.equal(saved.entries.length, 1);
    assert.equal(saved.entries[0].weight_lb, 186.2);
    assert.equal(await getJSON("health.json"), null);
  });

  test("POST validates the body and drops anything that is not a weigh-in field", async () => {
    await putJSON("weight.json", { entries: [] });
    const before = await getJSON("weight.json");
    const badJson = await call({ method: "POST", headers: hook(), body: "{" });
    assert.equal(badJson.statusCode, 400);
    assert.equal(badJson.json.error, "bad json");
    const huge = await call({ method: "POST", headers: hook(), body: "{" + "x".repeat(2048) });
    assert.equal(huge.statusCode, 413);
    assert.equal(huge.json.error, "too large");
    for (const day of ["2026-02-31", "12-07-2026", "2026-1-7", "", L.hAdd(today, 1), L.hAdd(today, -180)]) {
      const r = await call({ method: "POST", headers: hook(), body: body(day) });
      assert.equal(r.statusCode, 400, String(day));
      assert.equal(r.json.error, "bad day");
    }
    for (const time of ["6:05", "06:60", "24:00", "06:05:00", "06:05am", ""]) {
      const r = await call({ method: "POST", headers: hook(), body: body(today, { time }) });
      assert.equal(r.statusCode, 400, time);
      assert.equal(r.json.error, "bad time");
    }
    for (const weight_lb of [49.9, 700.1, 0, -5, NaN, Infinity, "187", null, true]) {
      const r = await call({ method: "POST", headers: hook(), body: body(today, { weight_lb }) });
      assert.equal(r.statusCode, 400, String(weight_lb));
      assert.equal(r.json.error, "bad weight");
    }
    for (const body_fat_pct of [0, 0.9, 70.1, 100, "18", true]) {
      const r = await call({ method: "POST", headers: hook(), body: body(today, { body_fat_pct }) });
      assert.equal(r.statusCode, 400, String(body_fat_pct));
      assert.equal(r.json.error, "bad body fat");
    }
    for (const source of ["has space", "bad/src", "x".repeat(33), 12, "line\nbreak"]) {
      const r = await call({ method: "POST", headers: hook(), body: body(today, { source }) });
      assert.equal(r.statusCode, 400, String(source));
      assert.equal(r.json.error, "bad source");
    }
    assert.equal((await call({ method: "POST", headers: hook(), body: [] })).statusCode, 400);
    assert.equal((await call({ method: "POST", headers: hook(), body: "null" })).statusCode, 400);
    assert.equal((await call({ method: "PUT", headers: hook(), body: body(today) })).statusCode, 405);
    assert.deepEqual(await getJSON("weight.json"), before);

    const edges = await call({ method: "POST", headers: bot(), body: body(L.hAdd(today, -179), { time: "00:00", weight_lb: 50, body_fat_pct: 1, source: "  edge  " }) });
    assert.equal(edges.statusCode, 200);
    assert.equal(edges.json.entry.weight_lb, 50);
    assert.equal(edges.json.entry.body_fat_pct, 1);
    assert.equal(edges.json.entry.source, "edge");
    const top = await call({ method: "POST", headers: bot(), body: body(today, { time: "23:59", weight_lb: 700, body_fat_pct: 70 }) });
    assert.equal(top.statusCode, 200);
    assert.equal(top.json.entry.weight_lb, 700);
    assert.equal(top.json.entry.body_fat_pct, 70);

    const plain = await call({ method: "POST", headers: hook(), body: { Day: today, Time: "08:00", Weight_Lb: 188 } });
    assert.equal(plain.statusCode, 200);
    assert.deepEqual(plain.json.entry, { day: today, time: "08:00", weight_lb: 188, body_fat_pct: null, source: "unknown" });
    const stored = (await getJSON("weight.json")).entries.find((e) => e.day === today);
    assert.deepEqual(keys(stored), ENTRY_KEYS);
    assert.equal(stored.weight_lb, 188);
    assert.equal(Object.prototype.admin, undefined);

    const nasty = await call({ method: "POST", headers: hook(), body: `{"day":"${today}","time":"08:05","weight_lb":188.5,"__proto__":{"admin":true},"note":"nope"}` });
    assert.equal(nasty.statusCode, 200);
    assert.equal(nasty.json.entry.weight_lb, 188.5);
    assert.equal("note" in nasty.json.entry, false);
    assert.equal("admin" in nasty.json.entry, false);
    assert.equal(Object.prototype.admin, undefined);
  });

  test("one row per day, last write wins, and only the newest 180 days are kept", async () => {
    await putJSON("weight.json", null);
    const older = L.hAdd(today, -1);
    const first = await call({ method: "POST", headers: hook(), body: body(today, { time: "07:00", weight_lb: 190, body_fat_pct: 20, source: "ios-shortcut" }) });
    assert.equal(first.statusCode, 200);
    const second = await call({ method: "POST", headers: hook(), body: body(today, { time: "07:40", weight_lb: 189.1, body_fat_pct: 19.5, source: "ios-shortcut" }) });
    assert.equal(second.statusCode, 200);
    assert.equal(second.json.entry.weight_lb, 189.1);
    assert.equal(second.json.entry.time, "07:40");
    await call({ method: "POST", headers: bot(), body: body(older, { time: "06:40", weight_lb: 191 }) });
    let saved = await getJSON("weight.json");
    assert.deepEqual(saved.entries.map((e) => e.day), [older, today]);
    assert.equal(saved.entries[1].weight_lb, 189.1);
    assert.equal(saved.entries[1].body_fat_pct, 19.5);

    const stale = [];
    for (let i = 200; i >= 1; i--) stale.push({ day: L.hAdd(today, -i), time: "07:00", weight_lb: 180, body_fat_pct: null, source: "seed" });
    stale.push({ day: "not-a-day", time: "07:00", weight_lb: 180, body_fat_pct: null, source: "seed" });
    await putJSON("weight.json", { entries: stale });
    const fresh = await call({ method: "POST", headers: bot(), body: body(today, { time: "09:00", weight_lb: 187 }) });
    assert.equal(fresh.statusCode, 200);
    saved = await getJSON("weight.json");
    assert.equal(saved.entries.length, 180);
    assert.equal(saved.entries[0].day, L.hAdd(today, -179));
    assert.equal(saved.entries.at(-1).day, today);
    assert.equal(saved.entries.at(-1).weight_lb, 187);
    assert.equal(saved.entries.some((e) => e.day === L.hAdd(today, -180)), false);
    assert.equal(saved.entries.some((e) => e.day === "not-a-day"), false);
  });

  test("that day's wake window records Focus wake and keeps an earlier one; other times do not", async () => {
    const day = today;
    const win = L.hWakeWin(day);
    const minus1 = (t) => {
      const m = +t.slice(0, 2) * 60 + +t.slice(3) - 1;
      return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    };
    const plus1 = (t) => {
      const m = +t.slice(0, 2) * 60 + +t.slice(3) + 1;
      return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    };
    await putJSON("weight.json", null);
    await putJSON("health.json", L.hNew(day));
    const early = await call({ method: "POST", headers: hook(), body: body(day, { time: minus1(win.from), weight_lb: 187 }) });
    assert.equal(early.statusCode, 200);
    assert.equal(early.json.wakeRecorded, false);
    assert.equal((await getJSON("health.json")).routine, undefined);

    const open = await call({ method: "POST", headers: hook(), body: body(day, { time: win.from, weight_lb: 187 }) });
    assert.equal(open.json.wakeRecorded, true);
    assert.equal((await getJSON("health.json")).routine.days[day].wake, win.from);

    const withGym = L.hRecord(await getJSON("health.json"), "gym", Date.now(), TZ).st;
    await putJSON("health.json", withGym);
    const mid = await call({ method: "POST", headers: bot(), body: body(day, { time: win.to, weight_lb: 186.5 }) });
    assert.equal(mid.json.wakeRecorded, true);
    assert.equal(mid.json.entry.time, win.to);
    const kept = await getJSON("health.json");
    assert.equal(kept.routine.days[day].wake, win.from);
    assert.equal(kept.routine.days[day].gym, withGym.routine.days[day].gym);
    assert.equal(kept.log.length, withGym.log.length);

    const before = await getJSON("health.json");
    const late = await call({ method: "POST", headers: hook(), body: body(day, { time: plus1(win.to), weight_lb: 186 }) });
    assert.equal(late.json.wakeRecorded, false);
    assert.deepEqual(await getJSON("health.json"), before);

    const midWin = plus1(win.from);
    await putJSON("health.json", L.hWake(L.hNew(day), day, plus1(midWin)));
    const sooner = await call({ method: "POST", headers: hook(), body: body(day, { time: midWin, weight_lb: 186 }) });
    assert.equal(sooner.json.wakeRecorded, true);
    assert.equal((await getJSON("health.json")).routine.days[day].wake, midWin);

    const yesterday = L.hAdd(day, -1);
    const yWin = L.hWakeWin(yesterday);
    await putJSON("health.json", L.hWake(L.hNew(day), yesterday, yWin.from));
    const otherDay = await call({ method: "POST", headers: hook(), body: body(yesterday, { time: "12:00", weight_lb: 188 }) });
    assert.equal(otherDay.json.wakeRecorded, false);
    assert.equal((await getJSON("health.json")).routine.days[yesterday].wake, yWin.from);
    assert.equal((await getJSON("health.json")).routine.days[day], undefined);
  });

  test("GET /api/weight is the bot secret only and returns days oldest first", async () => {
    const older = L.hAdd(today, -2);
    await putJSON("weight.json", { entries: [
      { day: today, time: "07:00", weight_lb: 187, body_fat_pct: 18, source: "ios-shortcut" },
      { day: older, time: "06:40", weight_lb: 188, body_fat_pct: null, source: "ios-shortcut" },
      { day: L.hAdd(today, -200), time: "07:00", weight_lb: 200, body_fat_pct: null, source: "old" }
    ] });
    const open = await call({ method: "GET", headers: {} });
    assert.equal(open.statusCode, 401);
    assert.equal(open.json.error, "unauthorized");
    const phone = await call({ method: "GET", headers: hook() });
    assert.equal(phone.statusCode, 401);
    assert.equal(phone.json.error, "unauthorized");
    const wrong = await call({ method: "GET", headers: { authorization: "Bearer not-the-secret" } });
    assert.equal(wrong.statusCode, 401);
    const session = await call({ method: "GET", headers: { cookie: cookie() } });
    assert.equal(session.statusCode, 401);

    const got = await call({ method: "GET", headers: bot() });
    assert.equal(got.statusCode, 200);
    assert.deepEqual(got.json.entries.map((e) => e.day), [older, today]);
    assert.equal(got.json.entries[0].weight_lb, 188);
    assert.equal(got.json.entries[1].body_fat_pct, 18);
    assert.equal(got.json.entries.some((e) => e.day === L.hAdd(today, -200)), false);
    assert.equal("ok" in got.json, false);
  });

  test("the public /api/weight path is a rewrite onto health, not a 13th function", async () => {
    const vercel = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
    assert.deepEqual(vercel.rewrites, [{ source: "/assets/:path*", destination: "/api/session?media=:path*" }, { source: "/api/weight", destination: "/api/health?route=weight" }, { source: "/tv", destination: "/tv.html" }, { source: "/jarvis", destination: "/tv.html" }]);
    await putJSON("weight.json", null);
    await putJSON("health.json", L.hNew(today));
    const stamp = L.hWakeWin(today).from;
    const posted = await callHealth({ method: "POST", headers: hook(), url: "/api/health?route=weight", query: { route: "weight" }, body: body(today, { time: stamp, weight_lb: 187 }) });
    assert.equal(posted.statusCode, 200);
    assert.equal(posted.json.ok, true);
    assert.equal(posted.json.wakeRecorded, true);
    assert.equal((await getJSON("health.json")).routine.days[today].wake, stamp);
    const listed = await callHealth({ method: "GET", headers: bot(), url: "/api/weight", query: { route: "weight" } });
    assert.equal(listed.statusCode, 200);
    assert.equal(listed.json.entries.at(-1).weight_lb, 187);
    const stillHealth = await callHealth({ method: "GET", headers: bot(), url: `/?day=${today}`, query: { day: today } });
    assert.equal(stillHealth.statusCode, 200);
    assert.equal("entries" in stillHealth.json, false);
    assert.equal(stillHealth.json.routine.days[today].wake, stamp);
  });
});

test.after(async () => { await rm(dir, { recursive: true, force: true }); });
