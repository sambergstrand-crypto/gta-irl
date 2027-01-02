import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const T = require("../tv-data.js");
const L = require("../lib.js");

test("dashboard mapping uses live feeds and leaves missing sections empty", () => {
  const today = "2027-01-02";
  const data = T.build({
    missions: [
      { title: "Pitch five hosts", cat: "work", note: "SB5 outreach", done: false, due: "11:00 AM" },
      { title: "Export Contio demo", cat: "work", place: "Contio", done: false, due: "Today" },
      { title: "ECON 201 problem set", cat: "school", done: false, due: "2027-01-02", overdue: false },
      { title: "Plan the week", cat: "home", done: true, due: "" }
    ],
    money: { weekBudget: 200, weekSpent: 40, weekLeft: 160, weekStart: "2026-12-29" },
    health: L.hNew(today),
    biometrics: { entries: [], weighIns: [{ day: "2027-01-01", weight_lb: 180.2 }, { day: today, weight_lb: 179.8 }] },
    occasions: [{ day: today, time: "09:00", kind: "campus" }],
    weather: { temp: 34, high: 41, low: 27, condition: "Partly cloudy", icon: "partly" },
    lib: L,
    missing: []
  }, today);

  assert.equal(data.isSample, false);
  assert.equal(data.cash.weeklyBudget, 200);
  assert.equal(data.cash.left, 160);
  assert.deepEqual(data.cash.categories, []);
  assert.equal(data.sb5.pipeline, null);
  assert.equal(data.sb5.items.length, 1);
  assert.equal(data.contio.posts.length, 0);
  assert.equal(data.contio.items.length, 1);
  assert.equal(data.school.classes.find((c) => c.code === "ECON 201").tasks[0].title, "ECON 201 problem set");
  assert.equal(data.school.started, false);
  assert.equal(data.events[0].title, "Campus");
  assert.equal(data.fitness.weight.latest, 179.8);
  assert.ok(data.top3.some((t) => t.title === "ECON 201 problem set"));
  assert.equal(T.weatherFrom({ current: { temperature_2m: 30, weather_code: 2 }, daily: { temperature_2m_max: [40], temperature_2m_min: [20] } }).icon, "partly");
});

test("empty feeds stay empty instead of inventing values", () => {
  const data = T.build({ missions: [], missing: ["missions", "money"] }, "2027-01-02");
  assert.equal(data.cash, null);
  assert.equal(data.weather, null);
  assert.equal(data.todos.length, 0);
  assert.equal(data.sb5.nextMove, "");
  assert.equal(data.fitness.weight, null);
  assert.equal(data.fitness.readiness, null);
});
