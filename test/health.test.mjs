// Health bot writes + Saturday Zone 2. Run: node --test test/health.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const dir = await mkdtemp(path.join(tmpdir(), "lh-health-"));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL_ENV;
process.env.BOT_SECRET = "bot-secret-0123456789abcdef";
process.env.SESSION_SECRET = "test-session-value-123";
process.env.HOOK_SECRET = "hook-secret-0123456789abcdefEXTRA";

const { signValue } = await import("../api/_lib/core.mjs");
const { getJSON, putJSON } = await import("../api/_lib/store.mjs");
const { default: health } = await import("../api/health.mjs");
const { default: hook } = await import("../api/hook.mjs");
const L = require("../lib.js");

const SECRET = process.env.BOT_SECRET;
const HOOK = process.env.HOOK_SECRET;
const TZ = "America/Boise";
const today = L.hZone(Date.now(), TZ).day;

function res() {
  return { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { this.raw = s; this.json = JSON.parse(s); } };
}
async function call(req) {
  const r = res();
  await health(req, r);
  return r;
}
async function callHook(req) {
  const r = res();
  await hook(req, r);
  return r;
}
const cookie = () => `lh_session=${signValue(process.env.SESSION_SECRET, 864e5)}`;
const auth = () => ({ authorization: `Bearer ${SECRET}` });
const nOf = (st, type, day) => st.log.filter((e) => e.type === type && e.day === day).length;

// Wall-clock instant in America/Boise for a calendar day, so the Saturday rule is not UTC's weekday.
function boise(day, time) {
  const [hh, mm] = time.split(":").map(Number);
  const start = Date.parse(day + "T00:00:00Z");
  for (let h = -14; h <= 14; h++) {
    const ms = start + (hh + h) * 3600000 + mm * 60000;
    const z = L.hZone(ms, TZ);
    if (z.day === day && z.time === time) return ms;
  }
  throw new Error(`no Boise instant for ${day} ${time}`);
}

test("Saturday gym logs cardio; Sunday and weekdays keep strength-until-3 then cardio", () => {
  const sat = "2026-12-12", sun = "2026-12-13", mon = "2026-12-07", fri = "2026-12-11", tue = "2026-12-08";
  const satLog = L.hRecord(L.hNew(sat), "gym", boise(sat, "10:00"), TZ);
  assert.equal(satLog.day, sat);
  assert.equal(nOf(satLog.st, "cardio", sat), 1);
  assert.equal(nOf(satLog.st, "strength", sat), 0);
  assert.equal(typeof satLog.st.routine.days[sat].gym, "string");

  // earlier the same week, two strength days: Saturday is still cardio, not the third strength
  let mid = L.hLog(L.hLog(L.hNew(mon), "strength", mon), "strength", tue);
  const satMid = L.hRecord(mid, "gym", boise(sat, "10:00"), TZ);
  assert.equal(nOf(satMid.st, "cardio", sat), 1);
  assert.equal(nOf(satMid.st, "strength", mon) + nOf(satMid.st, "strength", tue), 2);

  // a workout already on the books that Saturday is left alone (one auto workout per day)
  const handed = L.hLog(L.hNew(sat), "strength", sat);
  const satHand = L.hRecord(handed, "gym", boise(sat, "10:00"), TZ);
  assert.equal(nOf(satHand.st, "strength", sat), 1);
  assert.equal(nOf(satHand.st, "cardio", sat), 0);

  const again = L.hRecord(satLog.st, "gym", boise(sat, "11:00"), TZ);
  assert.equal(again.st.log.length, satLog.st.log.length);
  assert.equal(again.time, satLog.time);

  assert.equal(L.hRecord(L.hNew(sun), "gym", boise(sun, "10:00"), TZ).st.log[0].type, "strength");
  assert.equal(L.hRecord(L.hNew(mon), "gym", boise(mon, "10:00"), TZ).st.log[0].type, "strength");
  assert.equal(L.hRecord(L.hNew(fri), "gym", boise(fri, "23:30"), TZ).st.log[0].type, "strength");
  assert.equal(L.hRecord(L.hNew(sat), "gym", boise(sat, "00:30"), TZ).st.log[0].type, "cardio");

  let full = L.hNew(mon);
  full = L.hLog(full, "strength", mon);
  full = L.hLog(full, "strength", mon);
  full = L.hLog(full, "strength", mon);
  assert.equal(L.hRecord(full, "gym", boise(tue, "10:00"), TZ).st.log.find((e) => e.day === tue).type, "cardio");
});

test("hSet sets a day's count, clamps to the cap, and a repeat does not add rows", () => {
  assert.equal(typeof L.hSet, "function");
  const day = "2026-12-10";
  let st = L.hSet(L.hNew(day), "strength", day, 2, "2026-12-10T15:00:00.000Z");
  const once = st.log.map((e) => e.t);
  st = L.hSet(st, "strength", day, 2, "2026-12-10T16:00:00.000Z");
  assert.deepEqual(st.log.map((e) => e.t), once);
  st = L.hSet(st, "strength", day, 9, "2026-12-10T16:00:00.000Z");
  assert.equal(st.log.length, 3);
  st = L.hSet(st, "strength", day, 1, "2026-12-10T17:00:00.000Z");
  assert.equal(st.log.length, 1);
  assert.equal(st.log[0].t, once[0]);
  st = L.hSet(st, "strength", day, 0, "2026-12-10T17:00:00.000Z");
  assert.equal(st.log.length, 0);
  st = L.hSet(st, "protein", day, 5, "2026-12-10T17:00:00.000Z");
  assert.equal(st.log.length, 1);
  assert.equal(st.log[0].type, "protein");
  assert.equal(L.hSet(st, "zone2", day, 1), null);
  assert.equal(L.hSet(st, "cardio", "2026-02-31", 1), null);
  assert.equal(L.hSet(st, "cardio", day, 1.5), null);
});

test("logs written for a past week still move level when that week rolls", () => {
  assert.equal(typeof L.hSet, "function");
  const week = "2026-11-30"; // Monday
  let st = L.hNew(week);
  st = L.hSet(st, "strength", "2026-12-01", 3, "2026-12-01T18:00:00.000Z");
  st = L.hSet(st, "cardio", "2026-12-02", 1, "2026-12-02T18:00:00.000Z");
  const rolled = L.hRollover(st, "2026-12-10");
  assert.equal(rolled.level, 2);
  assert.equal(rolled.weekStart, "2026-12-07");
  assert.equal(rolled.history.at(-1).met, true);
  assert.equal(rolled.log.filter((e) => e.type === "strength").length, 3);
  assert.equal(L.hNums(rolled, "2026-12-10").healthPct, 0);
});

test("POST /api/health with the bot secret sets counts and a repeat does not double them", async () => {
  await putJSON("health.json", null);
  const first = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "strength", count: 2, note: "drop me" }], extra: true } });
  assert.equal(first.statusCode, 200);
  assert.equal(first.json.ok, true);
  assert.deepEqual(first.json.counts, [{ day: today, type: "strength", count: 2 }]);
  assert.equal(typeof first.json.level, "number");
  const saved = await getJSON("health.json");
  assert.equal(nOf(saved, "strength", today), 2);
  assert.equal(saved.log.some((e) => e.note), false);

  const again = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "strength", count: 2 }] } });
  assert.equal(again.statusCode, 200);
  assert.deepEqual(again.json.counts, [{ day: today, type: "strength", count: 2 }]);
  assert.deepEqual((await getJSON("health.json")).log, saved.log);

  const cleared = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "strength", count: 0 }] } });
  assert.deepEqual(cleared.json.counts, [{ day: today, type: "strength", count: 0 }]);
  assert.equal(nOf(await getJSON("health.json"), "strength", today), 0);
});

test("bot health write clamps, rejects junk, and last count wins for a repeated day", async () => {
  await putJSON("health.json", L.hNew(today));
  const mixed = await call({ method: "POST", headers: auth(), body: { logs: [
    { day: today, type: "strength", count: 1 },
    { day: today, type: "strength", count: 9 },
    { day: today, type: "protein", count: 4 },
    { day: today, type: "creatine", count: 1 },
    { day: today, type: "cardio", count: 2 }
  ] } });
  assert.equal(mixed.statusCode, 200);
  assert.deepEqual(mixed.json.counts, [
    { day: today, type: "strength", count: 3 },
    { day: today, type: "protein", count: 1 },
    { day: today, type: "creatine", count: 1 },
    { day: today, type: "cardio", count: 2 }
  ]);

  const before = await getJSON("health.json");
  const badType = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "zone2", count: 1 }] } });
  assert.equal(badType.statusCode, 400);
  const old = await call({ method: "POST", headers: auth(), body: { logs: [{ day: L.hAdd(today, -36), type: "cardio", count: 1 }] } });
  assert.equal(old.statusCode, 400);
  const future = await call({ method: "POST", headers: auth(), body: { logs: [{ day: L.hAdd(today, 1), type: "cardio", count: 1 }] } });
  assert.equal(future.statusCode, 400);
  const frac = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "cardio", count: 1.5 }] } });
  assert.equal(frac.statusCode, 400);
  const text = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "cardio", count: "1" }] } });
  assert.equal(text.statusCode, 400);
  const many = [];
  for (let i = 0; i < 41; i++) many.push({ day: today, type: "strength", count: 1 });
  assert.equal((await call({ method: "POST", headers: auth(), body: { logs: many } })).statusCode, 400);
  const partial = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "strength", count: 1 }, { day: today, type: "nope", count: 1 }] } });
  assert.equal(partial.statusCode, 400);
  assert.deepEqual(await getJSON("health.json"), before);

  const sessionShape = await call({ method: "POST", headers: auth(), body: { action: "log", type: "strength", day: today } });
  assert.equal(sessionShape.statusCode, 400);
  assert.deepEqual(await getJSON("health.json"), before);
});

test("bot health auth is the bearer secret; Sam's session log and undo stay the same", async () => {
  await putJSON("health.json", L.hNew(today));
  const open = await call({ method: "POST", headers: {}, body: { logs: [{ day: today, type: "strength", count: 1 }] } });
  assert.equal(open.statusCode, 401);
  assert.equal(open.json.error, "locked");
  const wrong = await call({ method: "POST", headers: { authorization: "Bearer not-the-secret" }, body: { logs: [{ day: today, type: "strength", count: 1 }] } });
  assert.equal(wrong.statusCode, 401);
  assert.equal(wrong.json.error, "unauthorized");
  assert.equal((await getJSON("health.json")).log.length, 0);

  const set = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "strength", count: 1 }] } });
  assert.equal(set.statusCode, 200);
  const logged = await call({ method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { action: "log", type: "strength", day: today } });
  assert.equal(logged.statusCode, 200);
  assert.equal(logged.json.ok, undefined);
  assert.equal(nOf(logged.json, "strength", today), 2);
  const undone = await call({ method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { action: "undo", type: "strength", day: today } });
  assert.equal(undone.statusCode, 200);
  assert.equal(nOf(undone.json, "strength", today), 1);

  const noOrigin = await call({ method: "POST", headers: { cookie: cookie() }, body: { action: "log", type: "cardio", day: today } });
  assert.equal(noOrigin.statusCode, 403);

  const got = await call({ method: "GET", headers: { cookie: cookie() }, url: `/?day=${today}` });
  assert.equal(got.statusCode, 200);
  assert.equal("counts" in got.json, false);
  assert.equal(nOf(got.json, "strength", today), 1);

  const botGet = await call({ method: "GET", headers: auth(), url: `/?day=${today}` });
  assert.equal(botGet.statusCode, 200);
  assert.equal(nOf(botGet.json, "strength", today), 1);
  assert.deepEqual(botGet.json.counts.filter((c) => c.day === today && c.type === "strength"), [{ day: today, type: "strength", count: 1 }]);
  assert.equal(botGet.json.week.strength, L.hWeek(botGet.json).strength);
  const locked = await call({ method: "GET", headers: {} });
  assert.equal(locked.statusCode, 401);
  assert.equal(locked.json.error, "locked");
  const badGet = await call({ method: "GET", headers: { authorization: "Bearer not-the-secret" } });
  assert.equal(badGet.statusCode, 401);
  assert.equal(badGet.json.error, "unauthorized");
});

test("a bot write into a week that has not rolled yet is what the rollover counts", async () => {
  const prevMonday = L.hAdd(L.hMonday(today), -7);
  const strengthDay = L.hAdd(prevMonday, 1), cardioDay = L.hAdd(prevMonday, 2);
  await putJSON("health.json", { level: 1, weekStart: prevMonday, log: [], history: [] });
  const r = await call({ method: "POST", headers: auth(), body: { logs: [
    { day: strengthDay, type: "strength", count: 3 },
    { day: cardioDay, type: "cardio", count: 1 }
  ] } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json.level, 2);
  const saved = await getJSON("health.json");
  assert.equal(saved.level, 2);
  assert.equal(saved.weekStart, L.hMonday(today));
  assert.equal(saved.history.at(-1).met, true);
  assert.equal(nOf(saved, "strength", strengthDay), 3);
  assert.equal(nOf(saved, "cardio", cardioDay), 1);

  // current week, goal already met in the log: level does not move until that week ends
  await putJSON("health.json", L.hNew(today));
  const cur = await call({ method: "POST", headers: auth(), body: { logs: [
    { day: today, type: "strength", count: 3 },
    { day: today, type: "cardio", count: 1 }
  ] } });
  assert.equal(cur.json.level, 1);
  assert.equal(L.hNums(await getJSON("health.json"), today).met, true);
});

test("a bot wake time is the same routine field Focus already checks", () => {
  assert.equal(typeof L.hWake, "function");
  assert.equal(L.hCfg().wakeBy, "06:45");
  const mon = "2026-12-07";
  let st = L.hWake(L.hNew(mon), mon, "06:30");
  assert.equal(st.routine.days[mon].wake, "06:30");
  const again = L.hWake(st, mon, "06:30");
  assert.equal(again, st);
  st = L.hWake(st, mon, "07:10");
  assert.equal(st.routine.days[mon].wake, "06:30");
  st = L.hWake(st, mon, "06:10");
  assert.equal(st.routine.days[mon].wake, "06:10");
  const hit = L.hFocus(st, mon, "12:00").list.find((x) => x.id === "wake");
  assert.equal(hit.state, "hit");
  assert.equal(hit.time, "06:10");
  const late = L.hWake(L.hNew(mon), mon, "06:46");
  assert.equal(L.hFocus(late, mon, "12:00").list.find((x) => x.id === "wake").state, "missed");
  const onTime = L.hWake(L.hNew(mon), mon, "06:45");
  assert.equal(L.hFocus(onTime, mon, "12:00").list.find((x) => x.id === "wake").state, "hit");
  const withGym = L.hRecord(L.hNew(mon), "gym", boise(mon, "17:00"), TZ).st;
  const kept = L.hWake(withGym, mon, "06:05");
  assert.equal(kept.routine.days[mon].gym, withGym.routine.days[mon].gym);
  assert.equal(kept.routine.days[mon].wake, "06:05");
  assert.equal(kept.log.length, withGym.log.length);
  assert.equal(L.hWake(st, mon, "6:30"), null);
  assert.equal(L.hWake(st, mon, "06:60"), null);
  const sat = "2026-12-12";
  const weekend = L.hWake(L.hNew(sat), sat, "06:00");
  assert.equal(weekend.routine.days[sat].wake, "06:00");
  assert.equal(L.hFocus(weekend, sat, "12:00").list.find((x) => x.id === "wake").state, "off");
});

test("shortcut wake keeps the first stamp; the bot then keeps the earlier clock time", async () => {
  const day = "2026-12-07";
  let st = L.hRecord(L.hNew(day), "wake", boise(day, "07:10"), TZ).st;
  const second = L.hRecord(st, "wake", boise(day, "06:20"), TZ);
  assert.equal(second.time, "07:10");
  assert.equal(second.st.routine.days[day].wake, "07:10");
  assert.equal(second.st, st);

  await putJSON("health.json", st);
  const earlier = await call({ method: "POST", headers: auth(), body: { logs: [{ day, type: "wake", time: "06:20" }] } });
  assert.equal(earlier.statusCode, 200);
  assert.deepEqual(earlier.json.wakes, [{ day, type: "wake", time: "06:20" }]);
  assert.equal((await getJSON("health.json")).routine.days[day].wake, "06:20");
  const later = await call({ method: "POST", headers: auth(), body: { logs: [{ day, type: "wake", time: "06:50" }] } });
  assert.deepEqual(later.json.wakes, [{ day, type: "wake", time: "06:20" }]);
  assert.equal((await getJSON("health.json")).routine.days[day].wake, "06:20");

  await putJSON("health.json", L.hNew(today));
  const live = await callHook({ method: "POST", headers: { authorization: `Bearer ${HOOK}` }, body: { event: "Wake" } });
  assert.equal(live.statusCode, 200);
  assert.equal(live.json.event, "wake");
  assert.equal(live.json.day, today);
  assert.equal((await getJSON("health.json")).routine.days[today].wake, live.json.time);
  const repeat = await callHook({ method: "POST", headers: { authorization: `Bearer ${HOOK}` }, body: { event: "wake" } });
  assert.equal(repeat.json.time, live.json.time);
  assert.equal((await getJSON("health.json")).routine.days[today].wake, live.json.time);

  const seeded = L.hWake(L.hNew(today), today, "06:10");
  await putJSON("health.json", seeded);
  const after = await callHook({ method: "POST", headers: { authorization: `Bearer ${HOOK}` }, body: { event: "wake" } });
  assert.equal(after.json.time, "06:10");
  assert.equal((await getJSON("health.json")).routine.days[today].wake, "06:10");
});

test("POST /api/health accepts a wake time in logs, rejects a bad one, and does not duplicate", async () => {
  await putJSON("health.json", L.hNew(today));
  const both = await call({ method: "POST", headers: auth(), body: { logs: [
    { day: today, type: "wake", time: "07:00" },
    { day: today, type: "wake", time: "06:12", note: "scale" },
    { day: today, type: "protein", count: 1 }
  ] } });
  assert.equal(both.statusCode, 200);
  assert.deepEqual(both.json.wakes, [{ day: today, type: "wake", time: "06:12" }]);
  assert.deepEqual(both.json.counts, [{ day: today, type: "protein", count: 1 }]);
  const saved = await getJSON("health.json");
  assert.equal(saved.routine.days[today].wake, "06:12");
  assert.equal(saved.log.length, 1);
  const replay = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "wake", time: "06:12" }] } });
  assert.deepEqual(replay.json.wakes, [{ day: today, type: "wake", time: "06:12" }]);
  assert.deepEqual((await getJSON("health.json")).routine, saved.routine);

  const before = await getJSON("health.json");
  for (const time of ["6:12", "06:60", "24:00", "06:12:00", "06:12am", ""]) {
    const bad = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "wake", time }] } });
    assert.equal(bad.statusCode, 400, time);
  }
  const missing = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "wake" }] } });
  assert.equal(missing.statusCode, 400);
  const mixed = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "strength", count: 1 }, { day: today, type: "wake", time: "25:00" }] } });
  assert.equal(mixed.statusCode, 400);
  assert.deepEqual(await getJSON("health.json"), before);
  const old = await call({ method: "POST", headers: auth(), body: { logs: [{ day: L.hAdd(today, -36), type: "wake", time: "06:12" }] } });
  assert.equal(old.statusCode, 400);
});

test("Morning Stack is the creatine log only", () => {
  const day = "2026-12-10", prev = "2026-12-09";
  const rec = L.hRecord(L.hNew(day), "stack", boise(day, "07:15"), TZ);
  assert.equal(nOf(rec.st, "creatine", day), 1);
  assert.equal(nOf(rec.st, "protein", day), 0);
  const replay = L.hRecord(rec.st, "stack", boise(day, "08:00"), TZ);
  assert.equal(replay.st, rec.st);
  assert.equal(nOf(replay.st, "creatine", day), 1);

  const hadProtein = L.hLog(L.hNew(day), "protein", day);
  const after = L.hRecord(hadProtein, "stack", boise(day, "07:15"), TZ);
  assert.equal(nOf(after.st, "protein", day), 1);
  assert.equal(nOf(after.st, "creatine", day), 1);

  const focus = (st, today) => L.hFocus(st, today, "12:00");
  assert.equal(focus(rec.st, day).list.find((x) => x.id === "stack").state, "hit");
  assert.equal(focus(hadProtein, day).list.find((x) => x.id === "stack").state, "pending");
  const yCreatine = L.hLog(L.hNew(day), "creatine", prev);
  const yProtein = L.hLog(L.hNew(day), "protein", prev);
  const yBoth = L.hLog(yCreatine, "protein", prev);
  assert.equal(focus(yCreatine, day).by.stack.hit, 1);
  assert.equal(focus(yProtein, day).by.stack.hit, 0);
  assert.equal(focus(yBoth, day).by.stack.hit, 1);

  assert.equal(L.hStamina(yCreatine, day, 0).start, 100);
  assert.equal(L.hStamina(yProtein, day, 0).start, 90);
  assert.equal(L.hStamina(yBoth, day, 0).start, 100);
  assert.equal(L.hStamina(L.hNew(day), day, 0).start, 90);
  assert.equal(L.hStamina(yCreatine, day, 0).parts[0].label, "Started the day at 100%");
  assert.equal(L.hStamina(L.hNew(day), day, 0).parts[0].label, "Started the day at 90% (no Morning Stack yesterday)");

  const part = (st, name) => L.hRecoveryParts(st, day).parts.find((p) => p.label.startsWith(name));
  assert.equal(part(hadProtein, "Protein").delta, 5);
  assert.equal(part(hadProtein, "Creatine").delta, 0);
  assert.equal(part(rec.st, "Protein").delta, 0);
  assert.equal(part(rec.st, "Creatine").delta, 3.5);
  assert.equal(part(L.hNew(day), "Base").delta, 40);
  assert.equal(L.hStrengthParts(rec.st, day).parts[1].label, "Creatine 1 of the last 7 days");
});

async function renderTraining(state, day = today){
  const source = await readFile(new URL("../overview.js",import.meta.url),"utf8");
  return runInNewContext(source+';healthOverview()',{
    ...L,HS:state,day0:()=>day,esc:String,IC:{heart:()=>"",dumbbell:()=>""},
    td2:type=>state.log.some(row=>row.day===day&&row.type===type)
  });
}
test("Morning Stack card copy and tap are creatine only", async () => {
  const state=L.hNew(today);
  const html=await renderTraining(L.hLog(state,"protein",today));
  assert.match(html,/5 g creatine/);
  assert.match(html,/data-st="1" aria-label="Log creatine"/);
  assert.doesNotMatch(html,/protein/i);
  assert.match(await renderTraining(L.hLog(state,"creatine",today)),/Undo creatine/);
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const tap=app.split("\n").find(l=>l.includes("[data-st]"));
  assert.match(tap,/"creatine"/);
  assert.doesNotMatch(tap,/protein/);
});

test("phone stack logs creatine only; a bot protein write stays separate", async () => {
  await putJSON("health.json", L.hNew(today));
  const stack = await callHook({ method: "POST", headers: { authorization: `Bearer ${HOOK}` }, body: { event: "Stack" } });
  assert.equal(stack.statusCode, 200);
  assert.equal(stack.json.event, "stack");
  assert.equal(stack.json.day, today);
  let saved = await getJSON("health.json");
  assert.equal(nOf(saved, "creatine", today), 1);
  assert.equal(nOf(saved, "protein", today), 0);
  const again = await callHook({ method: "POST", headers: { authorization: `Bearer ${HOOK}` }, body: { event: "stack" } });
  assert.equal(again.statusCode, 200);
  assert.equal(nOf(await getJSON("health.json"), "creatine", today), 1);

  const protein = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "protein", count: 1 }] } });
  assert.equal(protein.statusCode, 200);
  assert.deepEqual(protein.json.counts, [{ day: today, type: "protein", count: 1 }]);
  saved = await getJSON("health.json");
  assert.equal(nOf(saved, "protein", today), 1);
  assert.equal(nOf(saved, "creatine", today), 1);

  const cleared = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "protein", count: 0 }] } });
  assert.equal(cleared.statusCode, 200);
  assert.equal(nOf(await getJSON("health.json"), "protein", today), 0);
  assert.equal(nOf(await getJSON("health.json"), "creatine", today), 1);
});

const VAC = { start: "2026-12-14", end: "2026-12-20" };
const withVac = (st, v = VAC) => ({ ...st, vacation: v });

test("a vacation week freezes level, then the next week resumes", () => {
  const frozen = withVac({ ...L.hNew("2026-12-14"), level: 5 });
  const held = L.hRollover(frozen, "2026-12-21");
  assert.equal(held.level, 5);
  assert.equal(held.weekStart, "2026-12-21");
  assert.equal(held.history.at(-1).paused, true);
  assert.equal(held.history.at(-1).met, false);
  assert.deepEqual(held.vacation, VAC);
  assert.equal(L.hRollover({ ...L.hNew("2026-12-14"), level: 5 }, "2026-12-21").level, 4);

  // workouts logged during the paused week do not grant a level either
  let worked = L.hSet(frozen, "strength", "2026-12-14", 3, "2026-12-14T18:00:00.000Z");
  worked = L.hSet(worked, "cardio", "2026-12-19", 1, "2026-12-19T18:00:00.000Z");
  assert.equal(L.hRollover(worked, "2026-12-21").level, 5);

  const resumed = L.hRollover(held, "2026-12-28");
  assert.equal(resumed.level, 4);
  assert.equal(resumed.history.at(-1).paused, undefined);
  assert.equal(resumed.history.at(-1).met, false);
  assert.equal(L.hNums(resumed, "2026-12-21").paused, false);
  assert.equal(L.hNums(resumed, "2026-12-21").met, false);
  assert.equal(L.hNums(resumed, "2026-12-21").toGo, 4);

  // the week before and the week after still move level; the vacation week does not
  const span = L.hRollover(withVac({ ...L.hNew("2026-12-07"), level: 5 }), "2026-12-28");
  assert.equal(span.level, 3);
  assert.equal(L.hRollover({ ...L.hNew("2026-12-07"), level: 5 }, "2026-12-28").level, 2);
});

test("vacation waives covered gym slots and keeps workouts already logged", () => {
  let kept = L.hLog(L.hNew("2026-12-07"), "strength", "2026-12-07");
  kept = withVac(kept, { start: "2026-12-08", end: "2026-12-13" });
  kept.level = 2;
  const up = L.hRollover(kept, "2026-12-14");
  assert.equal(up.level, 3);
  assert.equal(up.history.at(-1).met, true);
  assert.equal(up.history.at(-1).paused, undefined);

  const missed = L.hRollover(withVac({ ...L.hNew("2026-12-07"), level: 2 }, { start: "2026-12-08", end: "2026-12-13" }), "2026-12-14");
  assert.equal(missed.level, 1);

  const n = L.hNums(withVac(L.hNew("2026-12-14")), "2026-12-16");
  assert.equal(n.paused, true);
  assert.equal(n.met, true);
  assert.equal(n.toGo, 0);
  assert.equal(n.healthPct, 0);
  assert.equal(n.strengthNeed, 0);
  assert.equal(n.cardioNeed, 0);
});

test("paused days drop out of focus, stamina, and rolling creatine windows", () => {
  const today = "2026-12-17";
  const st = withVac(L.hNew(today));
  const focus = L.hFocus(st, today, "12:00");
  const bare = L.hFocus(L.hNew(today), today, "12:00");
  assert.equal(focus.by.stack.tot, 3);
  assert.equal(bare.by.stack.tot, 6);
  assert.equal(focus.by.gym.tot, 1);
  assert.equal(bare.by.gym.tot, 3);
  assert.equal(focus.by.wake.tot, bare.by.wake.tot);
  assert.equal(focus.by.wake.tot > 0, true);

  const mon = L.hFocus(withVac(L.hNew("2026-12-14")), "2026-12-14", "12:00").list;
  assert.equal(mon.find((x) => x.id === "gym").state, "off");
  assert.equal(mon.find((x) => x.id === "stack").state, "off");
  assert.equal(mon.find((x) => x.id === "wake").state, "missed");

  const tue = withVac(L.hNew("2026-12-15"));
  assert.equal(L.hStamina(tue, "2026-12-15", 0).start, 100);
  assert.equal(L.hStamina(tue, "2026-12-15", 0).parts[0].label, "Started the day at 100%");
  assert.equal(L.hStamina(L.hNew("2026-12-15"), "2026-12-15", 0).start, 90);

  let prior = L.hNew(today);
  for (const d of ["2026-12-11", "2026-12-12", "2026-12-13"]) prior = L.hLog(prior, "creatine", d);
  const plain = L.hStrengthParts(prior, today).parts[1].delta;
  const covered = withVac(prior);
  assert.equal(L.hStrengthParts(covered, today).parts[1].delta, 20);
  assert.ok(plain < 20);
  assert.equal(L.hRecoveryParts(covered, today).parts.find((p) => p.label.startsWith("Creatine")).delta, 24.5);
  assert.equal(L.hRecoveryParts(covered, today).parts.find((p) => p.label.startsWith("Protein")).delta, 0);

  const all = withVac(L.hNew("2026-12-20"));
  assert.equal(L.hStrengthParts(all, "2026-12-20").parts[0].label, "Strength paused");
  assert.equal(L.hStrengthParts(all, "2026-12-20").parts[1].label, "Creatine paused");
  assert.equal(L.hStrengthParts(all, "2026-12-20").parts[1].delta, 20);
  assert.equal(L.hRecoveryParts(all, "2026-12-20").parts.find((p) => p.label.startsWith("Creatine")).delta, 24.5);

  const back = withVac(L.hNew("2026-12-21"));
  assert.equal(L.hStrengthParts(back, "2026-12-21").parts[1].delta, 0);
  assert.equal(L.hStamina(back, "2026-12-21", 0).start, 100);
  assert.equal(L.hStamina(withVac(L.hNew("2026-12-22")), "2026-12-22", 0).start, 90);
  assert.equal(L.hTYPES.includes("walk"), false);
});

test("bot sets and clears vacation on /api/health without changing log writes", async () => {
  await putJSON("health.json", L.hNew(today));
  const denied = await call({ method: "POST", headers: {}, body: { vacation: VAC } });
  assert.equal(denied.statusCode, 401);
  const wrong = await call({ method: "POST", headers: { authorization: "Bearer not-the-secret" }, body: { vacation: VAC } });
  assert.equal(wrong.statusCode, 401);
  assert.equal((await getJSON("health.json")).vacation, undefined);

  const set = await call({ method: "POST", headers: auth(), body: { vacation: { ...VAC, note: "drop me" } } });
  assert.equal(set.statusCode, 200);
  assert.equal(set.json.ok, true);
  assert.deepEqual(set.json.vacation, VAC);
  assert.deepEqual((await getJSON("health.json")).vacation, VAC);

  const logged = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "protein", count: 1 }] } });
  assert.equal(logged.statusCode, 200);
  assert.equal(nOf(await getJSON("health.json"), "protein", today), 1);
  assert.deepEqual((await getJSON("health.json")).vacation, VAC);

  const got = await call({ method: "GET", headers: auth() });
  assert.deepEqual(got.json.vacation, VAC);
  const owner = await call({ method: "GET", headers: { cookie: cookie() }, url: `/?day=${today}` });
  assert.deepEqual(owner.json.vacation, VAC);

  for (const vacation of [{ start: "2026-12-20", end: "2026-12-14" }, { start: "2020-01-01", end: "2026-12-20" }, {}, "2026-12-14", { start: "2026-12-14" }]) {
    const bad = await call({ method: "POST", headers: auth(), body: { vacation } });
    assert.equal(bad.statusCode, 400, JSON.stringify(vacation));
  }
  assert.deepEqual((await getJSON("health.json")).vacation, VAC);

  const cleared = await call({ method: "POST", headers: auth(), body: { vacation: null, logs: [{ day: today, type: "protein", count: 0 }] } });
  assert.equal(cleared.statusCode, 200);
  assert.equal(cleared.json.vacation, null);
  assert.equal(nOf(await getJSON("health.json"), "protein", today), 0);
  assert.equal((await getJSON("health.json")).vacation, undefined);
});

const OURA_DAY = {
  day: "2026-12-26",
  readiness: 84,
  sleep: 81,
  bedtimeStart: "2026-12-25T22:18:00-07:00",
  bedtimeEnd: "2026-12-26T06:32:00-07:00",
  steps: 8420
};
const ouraBody = (extra = {}) => ({
  oura: {
    updated: "2026-12-26T07:05:00-07:00",
    days: [OURA_DAY],
    weight: { latestLb: 184.8, delta7dLb: -0.6, asOf: "2026-12-26" },
    ...extra
  }
});
const withOura = (st, oura) => ({ ...st, oura });

test("POST /api/health accepts oura alone or with logs and vacation, replaces it, and oura null clears it", async () => {
  await putJSON("health.json", L.hNew(today));
  const alone = await call({ method: "POST", headers: auth(), body: ouraBody() });
  assert.equal(alone.statusCode, 200);
  assert.equal(alone.json.ok, true);
  let saved = await getJSON("health.json");
  assert.equal(saved.oura.days[0].readiness, 84);
  assert.equal(saved.oura.days[0].sleep, 81);
  assert.equal(saved.oura.weight.latestLb, 184.8);
  assert.equal(saved.log.length, 0);

  const logged = await call({ method: "POST", headers: auth(), body: { logs: [{ day: today, type: "protein", count: 1 }], vacation: VAC } });
  assert.equal(logged.statusCode, 200);
  saved = await getJSON("health.json");
  assert.equal(nOf(saved, "protein", today), 1);
  assert.deepEqual(saved.vacation, VAC);
  assert.equal(saved.oura.days[0].steps, 8420);

  const mixed = await call({ method: "POST", headers: auth(), body: { ...ouraBody({ days: [{ ...OURA_DAY, day: today, readiness: 70, steps: 9001 }] }), logs: [{ day: today, type: "creatine", count: 1 }] } });
  assert.equal(mixed.statusCode, 200);
  saved = await getJSON("health.json");
  assert.equal(saved.oura.days[0].readiness, 70);
  assert.equal(saved.oura.days[0].steps, 9001);
  assert.equal(nOf(saved, "protein", today), 1);
  assert.equal(nOf(saved, "creatine", today), 1);
  assert.deepEqual(saved.vacation, VAC);

  const replay = await call({ method: "POST", headers: auth(), body: ouraBody({ days: [{ ...OURA_DAY, day: today, readiness: 70, steps: 9001 }] }) });
  assert.equal(replay.statusCode, 200);
  assert.deepEqual((await getJSON("health.json")).oura.days, saved.oura.days);
  assert.equal(nOf(await getJSON("health.json"), "protein", today), 1);
  assert.deepEqual((await getJSON("health.json")).vacation, VAC);

  const got = await call({ method: "GET", headers: auth() });
  assert.equal(got.json.oura.days[0].readiness, 70);
  const owner = await call({ method: "GET", headers: { cookie: cookie() }, url: `/?day=${today}` });
  assert.equal(owner.json.oura.weight.latestLb, 184.8);
  assert.equal(L.hRollover(owner.json, today).oura.days[0].steps, 9001);

  const cleared = await call({ method: "POST", headers: auth(), body: { oura: null } });
  assert.equal(cleared.statusCode, 200);
  saved = await getJSON("health.json");
  assert.equal(saved.oura, undefined);
  assert.equal(nOf(saved, "protein", today), 1);
  assert.deepEqual(saved.vacation, VAC);
});

test("bot oura writes reject junk and leave logs and vacation untouched", async () => {
  await putJSON("health.json", { ...L.hLog(L.hNew(today), "protein", today), vacation: VAC, oura: ouraBody().oura });
  const before = await getJSON("health.json");
  const bad = [
    { oura: { updated: "nope", days: [] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: "nope" } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: Array.from({ length: 15 }, (_, i) => ({ day: L.hAdd(today, -i), readiness: 80, sleep: 80, bedtimeStart: null, bedtimeEnd: null, steps: 1 })) } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ day: "2026-02-31", readiness: 80, sleep: 80, bedtimeStart: null, bedtimeEnd: null, steps: 1 }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ ...OURA_DAY, readiness: 101 }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ ...OURA_DAY, sleep: -1 }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ ...OURA_DAY, steps: 1.5 }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ ...OURA_DAY, steps: -1 }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ ...OURA_DAY, bedtimeStart: "2026-12-25T22:18:00" }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [{ ...OURA_DAY, bedtimeEnd: "tomorrow" }] } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [OURA_DAY], weight: { latestLb: "184", delta7dLb: -0.6, asOf: "2026-12-26" } } },
    { oura: { updated: "2026-12-26T07:05:00-07:00", days: [OURA_DAY], weight: { latestLb: 184.8, delta7dLb: -0.6, asOf: "26-12-2026" } } }
  ];
  for (const body of bad) {
    const r = await call({ method: "POST", headers: auth(), body });
    assert.equal(r.statusCode, 400, JSON.stringify(body));
  }
  assert.deepEqual(await getJSON("health.json"), before);

  const locked = await call({ method: "POST", headers: {}, body: ouraBody() });
  assert.equal(locked.statusCode, 401);
  const session = await call({ method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: ouraBody() });
  assert.equal(session.statusCode, 400);
  assert.deepEqual(await getJSON("health.json"), before);
});

test("Stamina uses today's Oura readiness clamped to 10..100, else the existing start, and keeps drains", () => {
  const day = "2026-12-10";
  const ready = withOura(L.hNew(day), { updated: "2026-12-10T07:00:00-07:00", days: [{ day, readiness: 84, sleep: null, bedtimeStart: null, bedtimeEnd: null, steps: null }] });
  assert.equal(L.hStamina(ready, day, 0).start, 84);
  assert.equal(L.hStamina(ready, day, 0).pct, 84);
  assert.equal(L.hStamina(ready, day, 1).pct, 76);
  const worked = L.hLog(ready, "strength", day);
  assert.equal(L.hStamina(worked, day, 1).pct, 56);

  const low = withOura(L.hNew(day), { updated: "2026-12-10T07:00:00-07:00", days: [{ day, readiness: 4, sleep: 90, bedtimeStart: null, bedtimeEnd: null, steps: null }] });
  assert.equal(L.hStamina(low, day, 0).start, 10);
  const high = withOura(L.hNew(day), { updated: "2026-12-10T07:00:00-07:00", days: [{ day, readiness: 100, sleep: 90, bedtimeStart: null, bedtimeEnd: null, steps: null }] });
  assert.equal(L.hStamina(high, day, 0).start, 100);

  const noReady = withOura(L.hNew(day), { updated: "2026-12-10T07:00:00-07:00", days: [{ day, readiness: null, sleep: 90, bedtimeStart: null, bedtimeEnd: null, steps: 8000 }] });
  assert.equal(L.hStamina(noReady, day, 0).start, 90);
  assert.equal(L.hStamina(L.hNew(day), day, 0).start, 90);
  const stacked = L.hLog(L.hNew(day), "creatine", "2026-12-09");
  assert.equal(L.hStamina(stacked, day, 0).start, 100);
  assert.equal(L.hStamina(withOura(stacked, noReady.oura), day, 0).start, 100);
});

test("Recovery blends Oura 50 / protein 35 / creatine 15, and falls back when the 7-day window has no scores", () => {
  const day = "2026-12-10";
  let st = L.hNew(day);
  st = L.hLog(st, "protein", day);
  st = L.hLog(st, "creatine", day);
  const fallback = L.hRecoveryParts(st, day).pct;
  assert.equal(fallback, 0.485);

  const nights = [];
  for (let k = 0; k < 7; k++) nights.push({ day: L.hAdd(day, -k), readiness: 80, sleep: 80, bedtimeStart: null, bedtimeEnd: null, steps: null });
  const blended = withOura(st, { updated: "2026-12-10T07:00:00-07:00", days: nights });
  const protein = 1 / 7, creatine = 1 / 7;
  assert.ok(Math.abs(L.hRecoveryParts(blended, day).pct - (0.5 * 0.8 + 0.35 * protein + 0.15 * creatine)) < 1e-12);

  const oneSided = withOura(L.hNew(day), { updated: "2026-12-10T07:00:00-07:00", days: [
    { day, readiness: null, sleep: 90, bedtimeStart: null, bedtimeEnd: null, steps: null },
    { day: "2026-12-09", readiness: 70, sleep: null, bedtimeStart: null, bedtimeEnd: null, steps: null }
  ] });
  assert.equal(L.hRecoveryParts(oneSided, day).pct, 0.5 * 0.8);

  const emptyNights = withOura(st, { updated: "2026-12-10T07:00:00-07:00", days: [
    { day, readiness: null, sleep: null, bedtimeStart: null, bedtimeEnd: null, steps: 5000 }
  ] });
  assert.equal(L.hRecoveryParts(emptyNights, day).pct, fallback);
  assert.equal(L.hRecoveryParts(st, day).pct, fallback);
  assert.equal(L.hStrengthParts(blended, day).pct, L.hStrengthParts(st, day).pct);
});

test("Focus auto-scores Oura wake and bed, including late, after-midnight, weekend, merge, and vacation pause", () => {
  const mon = "2026-12-07", tue = "2026-12-08", fri = "2026-12-11", sat = "2026-12-12", sun = "2026-12-13";
  const night = (day, start, end) => ({ day, readiness: 80, sleep: 80, bedtimeStart: start, bedtimeEnd: end, steps: 1000 });

  const onTime = withOura(L.hNew(tue), { updated: "2026-12-08T07:00:00-07:00", days: [
    night(tue, "2026-12-07T22:18:00-07:00", "2026-12-08T06:32:00-07:00")
  ] });
  assert.equal(L.hFocus(onTime, tue, "12:00").list.find((x) => x.id === "wake").state, "hit");
  assert.equal(L.hFocus(onTime, tue, "12:00").list.find((x) => x.id === "wake").time, "06:32");
  const monBed = L.hFocus(withOura(L.hNew(mon), onTime.oura), mon, "23:00").list.find((x) => x.id === "bed");
  assert.equal(monBed.state, "hit");

  const lateBed = withOura(L.hNew(mon), { updated: "2026-12-08T07:00:00-07:00", days: [
    night(tue, "2026-12-07T22:31:00-07:00", "2026-12-08T06:40:00-07:00")
  ] });
  assert.equal(L.hFocus(lateBed, mon, "23:00").list.find((x) => x.id === "bed").state, "missed");

  const afterMidnight = withOura(L.hNew(mon), { updated: "2026-12-08T07:00:00-07:00", days: [
    night(tue, "2026-12-08T00:20:00-07:00", "2026-12-08T07:10:00-07:00")
  ] });
  assert.equal(L.hFocus(afterMidnight, mon, "23:00").list.find((x) => x.id === "bed").state, "missed");
  assert.equal(L.hFocus(afterMidnight, tue, "12:00").list.find((x) => x.id === "wake").state, "missed");

  const nap = withOura(L.hWake(L.hNew(mon), mon, "06:10"), { updated: "2026-12-07T16:00:00-07:00", days: [
    night(mon, "2026-12-07T14:00:00-07:00", "2026-12-07T15:00:00-07:00")
  ] });
  assert.equal(L.hFocus(nap, mon, "12:00").list.find((x) => x.id === "wake").state, "hit");
  assert.equal(L.hFocus(nap, mon, "12:00").list.find((x) => x.id === "wake").time, "06:10");

  const weekend = withOura(L.hNew(sat), { updated: "2026-12-14T07:00:00-07:00", days: [
    night(sat, "2026-12-11T23:10:00-07:00", "2026-12-12T08:00:00-07:00"),
    night(sun, "2026-12-12T21:50:00-07:00", "2026-12-13T07:40:00-07:00"),
    night("2026-12-14", "2026-12-13T22:10:00-07:00", "2026-12-14T06:30:00-07:00")
  ] });
  assert.equal(L.hFocus(weekend, sat, "12:00").list.find((x) => x.id === "wake").state, "off");
  assert.equal(L.hFocus(weekend, sat, "23:00").list.find((x) => x.id === "bed").state, "off");
  assert.equal(L.hFocus(withOura(L.hNew(fri), weekend.oura), fri, "23:00").list.find((x) => x.id === "bed").state, "off");
  assert.equal(L.hFocus(withOura(L.hNew(sun), weekend.oura), sun, "12:00").list.find((x) => x.id === "wake").state, "off");
  assert.equal(L.hFocus(withOura(L.hNew(sun), weekend.oura), sun, "23:00").list.find((x) => x.id === "bed").state, "hit");

  const merged = L.hWake(withOura(L.hNew(mon), { updated: "2026-12-07T07:00:00-07:00", days: [
    night(mon, "2026-12-06T22:00:00-07:00", "2026-12-07T06:20:00-07:00")
  ] }), mon, "07:10");
  assert.equal(L.hFocus(merged, mon, "12:00").list.find((x) => x.id === "wake").state, "hit");
  assert.equal(L.hFocus(merged, mon, "12:00").by.wake.hit, 1);

  const vacDay = "2026-12-14";
  const paused = withVac(withOura(L.hNew(vacDay), { updated: "2026-12-14T08:00:00-07:00", days: [
    night(vacDay, "2026-12-13T23:40:00-07:00", "2026-12-14T07:30:00-07:00")
  ] }), { start: vacDay, end: vacDay });
  assert.equal(L.hFocus(paused, vacDay, "12:00").list.find((x) => x.id === "wake").state, "off");
  assert.equal(L.hFocus(paused, vacDay, "23:00").list.find((x) => x.id === "bed").state, "off");
  const stillManual = withVac(L.hNew(vacDay), { start: vacDay, end: vacDay });
  assert.equal(L.hFocus(stillManual, vacDay, "12:00").list.find((x) => x.id === "wake").state, "missed");
});

test("Health tab status line formats weight and steps, one side, or neither", async () => {
  const day = "2026-12-26";
  const both = withOura(L.hNew(day), ouraBody().oura);
  both.oura.days = [];
  for (let k = 0; k < 7; k++) both.oura.days.push({ day: L.hAdd(day, -k), readiness: null, sleep: null, bedtimeStart: null, bedtimeEnd: null, steps: 8400 });
  assert.equal(L.hHealthLine(both, day), "184.8 lb (−0.6 / 7d) · 8.4k / 8k steps");

  const weightOnly = withOura(L.hNew(day), { updated: "2026-12-26T07:05:00-07:00", days: [], weight: { latestLb: 184.8, delta7dLb: -0.6, asOf: day } });
  assert.equal(L.hHealthLine(weightOnly, day), "184.8 lb (−0.6 / 7d)");

  const stepsOnly = withOura(L.hNew(day), { updated: "2026-12-26T07:05:00-07:00", days: [
    { day, readiness: null, sleep: null, bedtimeStart: null, bedtimeEnd: null, steps: 8400 },
    { day: "2026-12-25", readiness: null, sleep: null, bedtimeStart: null, bedtimeEnd: null, steps: 0 }
  ] });
  assert.equal(L.hHealthLine(stepsOnly, day), "8.4k / 8k steps");

  assert.equal(L.hHealthLine(L.hNew(day), day), "");
  const scale = { ...L.hNew(day), scale: { latestLb: 186.2, delta7dLb: 0.4, asOf: day } };
  assert.equal(L.hHealthLine(scale, day), "186.2 lb (+0.4 / 7d)");

  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const overview=await readFile(new URL("../overview.js",import.meta.url),"utf8");
  assert.match(overview, /hHealthLine/);
  assert.doesNotMatch(overview,/HRV|RHR/);
  assert.equal(app.includes("HRV"), false);
  assert.equal(app.includes("RHR"), false);
  const stats = app.split("\n").find((l) => l.includes("STATS_UI="));
  assert.match(stats, /Stamina/);
  assert.match(stats, /Focus/);
  assert.match(stats, /Strength/);
  assert.match(stats, /Recovery/);
  assert.equal(stats.includes("Sleep"), false);
});

test("owner GET /api/health can fall back to stored weigh-ins when oura.weight is absent", async () => {
  await putJSON("health.json", L.hNew(today));
  await putJSON("weight.json", { entries: [
    { day: L.hAdd(today, -7), time: "07:00", weight_lb: 185.4, body_fat_pct: null, source: "ios-shortcut" },
    { day: today, time: "07:10", weight_lb: 184.8, body_fat_pct: null, source: "ios-shortcut" }
  ] });
  const owner = await call({ method: "GET", headers: { cookie: cookie() }, url: `/?day=${today}` });
  assert.equal(owner.statusCode, 200);
  assert.equal(owner.json.scale.latestLb, 184.8);
  assert.equal(owner.json.scale.delta7dLb, -0.6);
  assert.equal(L.hHealthLine(L.hRollover(owner.json, today), today), "184.8 lb (−0.6 / 7d)");
});

test("gym and Morning Stack cards can say paused, and walks stay unsupported", async () => {
  const vacation=L.hVacSet(L.hNew(today),{start:L.hMonday(today),end:L.hAdd(L.hMonday(today),6)});
  const html=await renderTraining(vacation);
  assert.match(html,/Level 1/);
  assert.match(html,/Strength<small>Vacation pause/);
  assert.match(html,/Cardio<small>Vacation pause/);
  assert.match(html,/5 g creatine · Paused/);
  assert.doesNotMatch(html,/walk/i);
});

test("Vacation pause shows only on a vacation day; a finished pause keeps the week frozen", async () => {
  const vac = { start: "2026-12-21", end: "2026-12-26" };
  const sun = "2026-12-27", sat = "2026-12-26";
  const held = { ...L.hNew("2026-12-21"), level: 5, vacation: vac };

  assert.equal(L.hVac(held, sat), true);
  assert.equal(L.hVac(held, sun), false);
  assert.equal(L.hNums(held, sun).paused, true);
  assert.equal(L.hNums(held, sun).met, true);
  assert.equal(L.hNums(held, sun).toGo, 0);
  const rolled = L.hRollover(held, "2026-12-28");
  assert.equal(rolled.level, 5);
  assert.equal(rolled.history.at(-1).paused, true);

  const satHtml = await renderTraining(held, sat);
  assert.match(satHtml, /Vacation pause/);
  assert.match(satHtml, /Strength<small>Vacation pause/);
  assert.match(satHtml, /Cardio<small>Vacation pause/);
  assert.match(satHtml, /5 g creatine · Paused/);
  assert.match(satHtml, />Paused</);

  const sunHtml = await renderTraining(held, sun);
  assert.doesNotMatch(sunHtml, /Vacation pause/);
  assert.doesNotMatch(sunHtml, /Paused/);
  assert.match(sunHtml, /No sessions due this week/);
  assert.match(sunHtml, /Strength<small>No sessions due this week/);
  assert.match(sunHtml, /Cardio<small>No sessions due this week/);
  assert.match(sunHtml, /5 g creatine/);
  assert.doesNotMatch(sunHtml, /5 g creatine · Paused/);
  assert.match(sunHtml, /Level held/);
  assert.doesNotMatch(sunHtml, /0% complete/);

  assert.equal(L.hNums(held, sat).vacation, true);
  assert.equal(L.hNums(held, sun).vacation, false);
  assert.equal(L.hStrengthParts(held, sat).parts[0].label, "Strength paused");
  assert.equal(L.hStrengthParts(held, sun).parts[0].label, "No sessions due this week");
  assert.equal(L.hStrengthParts(held, sun).pct, 0);
  assert.equal(L.hFocus(held, sun, "12:00").list.find((x) => x.id === "stack").state, "pending");
  assert.equal(L.hFocus(held, sat, "12:00").list.find((x) => x.id === "stack").state, "off");
  assert.equal(L.hRecoveryParts(held, sun).parts.find((p) => p.label.startsWith("Creatine")).label, "Creatine 0 of 1 days");

  const character = await readFile(new URL("../character.js", import.meta.url), "utf8");
  assert.match(character, /stats\.paused\?\(stats\.vacation\?"Week paused":"No sessions due"\)/);
  assert.doesNotMatch(character, /stats\.paused\?"Week paused"/);
});

test("Focus wake cutoff follows the scored day, so a later schedule change does not rescore earlier days", () => {
  const wakeState = (day, time) => L.hFocus(L.hWake(L.hNew(day), day, time), day, "12:00").list.find((x) => x.id === "wake").state;

  assert.equal(L.hCfg().wakeBy, "06:45");
  assert.equal(L.hWakeBy("2026-12-27"), "06:45");
  assert.equal(L.hWakeBy("2026-12-28"), "07:45");
  assert.equal(L.hWakeBy("2026-12-29"), "07:45");
  assert.equal(L.hWakeBy("2026-12-30"), "07:45");
  assert.equal(L.hWakeBy("2026-12-31"), "07:45");
  assert.equal(L.hWakeBy("2027-01-01"), "07:30");
  assert.equal(L.hWakeBy("2027-01-04"), "06:45");
  assert.equal(L.hWakeBy("2027-01-05"), "06:45");

  assert.equal(wakeState("2026-12-24", "06:45"), "hit");
  assert.equal(wakeState("2026-12-24", "06:46"), "missed");
  assert.equal(wakeState("2026-12-28", "07:45"), "hit");
  assert.equal(wakeState("2026-12-28", "07:46"), "missed");
  assert.equal(wakeState("2026-12-28", "07:00"), "hit");
  assert.equal(wakeState("2026-12-31", "07:40"), "hit");
  assert.equal(wakeState("2027-01-01", "07:30"), "hit");
  assert.equal(wakeState("2027-01-01", "07:31"), "missed");
  assert.equal(wakeState("2027-01-01", "07:00"), "hit");
  assert.equal(wakeState("2027-01-04", "06:45"), "hit");
  assert.equal(wakeState("2027-01-04", "07:00"), "missed");

  assert.equal(L.hFocus(L.hNew("2026-12-26"), "2026-12-26", "12:00").list.find((x) => x.id === "wake").state, "off");
  assert.equal(L.hFocus(L.hNew("2027-01-02"), "2027-01-02", "12:00").list.find((x) => x.id === "wake").state, "off");
  assert.equal(L.hFocus(L.hNew("2027-01-03"), "2027-01-03", "12:00").list.find((x) => x.id === "wake").state, "off");

  // Pending uses that day's cutoff: still open at the cutoff minute, missed after it.
  assert.equal(L.hFocus(L.hNew("2026-12-29"), "2026-12-29", "07:45").list.find((x) => x.id === "wake").state, "pending");
  assert.equal(L.hFocus(L.hNew("2026-12-29"), "2026-12-29", "07:46").list.find((x) => x.id === "wake").state, "missed");
  assert.equal(L.hFocus(L.hNew("2027-01-04"), "2027-01-04", "06:45").list.find((x) => x.id === "wake").state, "pending");
  assert.equal(L.hFocus(L.hNew("2027-01-04"), "2027-01-04", "06:46").list.find((x) => x.id === "wake").state, "missed");

  // A Dec 29 07:40 wake still passes when scored on Jan 4 or later. Jan 4 07:00 fails.
  const dec29 = L.hWake(L.hNew("2027-01-05"), "2026-12-29", "07:40");
  assert.equal(wakeState("2026-12-29", "07:40"), "hit");
  assert.equal(L.hFocus(dec29, "2027-01-04", "12:00").by.wake.hit, 1);
  assert.equal(L.hFocus(dec29, "2026-12-29", "12:00").list.find((x) => x.id === "wake").state, "hit");
  assert.equal(L.hFocus(L.hWake(L.hNew("2027-01-04"), "2027-01-04", "07:00"), "2027-01-04", "12:00").list.find((x) => x.id === "wake").state, "missed");
  assert.equal(L.hFocus(L.hWake(L.hNew("2027-01-05"), "2027-01-04", "07:00"), "2027-01-05", "12:00").by.wake.hit, 0);

  assert.deepEqual(L.hWakeWin("2026-12-27"), { from: "06:00", to: "06:15" });
  assert.deepEqual(L.hWakeWin("2026-12-28"), { from: "07:30", to: "07:45" });
  assert.deepEqual(L.hWakeWin("2026-12-31"), { from: "07:30", to: "07:45" });
  assert.deepEqual(L.hWakeWin("2027-01-01"), { from: "07:15", to: "07:30" });
  assert.deepEqual(L.hWakeWin("2027-01-02"), { from: "06:45", to: "07:00" });
  assert.deepEqual(L.hWakeWin("2027-01-03"), { from: "06:15", to: "06:30" });
  assert.deepEqual(L.hWakeWin("2027-01-04"), { from: "06:00", to: "06:15" });
});

test.after(async () => { await rm(dir, { recursive: true, force: true }); });
