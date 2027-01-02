// Plane mode: flight hysteresis and the offline world projection. Run: node --test test/flight.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const L = require("../lib.js");

const fix = (lat, lon, extra) => ({ lat, lon, speed: null, altitude: null, ...extra });

test("speed enters only after two fast fixes, and null or negative speed does not throw or count", () => {
  const blank = L.flightBlank();
  assert.equal(blank.air, false);
  assert.equal(blank.phase, "ground");

  const one = L.flightStep(blank, fix(40, -100, { speed: 80 }), 0);
  assert.equal(one.air, false);
  assert.equal(one.hot, 1);
  assert.equal(blank.air, false);
  assert.equal(blank.hot, 0);

  const under = L.flightStep(L.flightStep(blank, fix(40, -100, { speed: 69 }), 0), fix(40.01, -100, { speed: 69 }), 2000);
  assert.equal(under.air, false);

  const broken = L.flightStep(one, fix(40.01, -100, { speed: 10 }), 2000);
  assert.equal(broken.air, false);
  assert.equal(broken.hot, 0);

  const dup = L.flightStep(one, fix(40, -100, { speed: 90 }), 200);
  assert.equal(dup.hot, 1);
  assert.equal(dup.air, false);
  const entered = L.flightStep(dup, fix(40.02, -100, { speed: 90 }), 2000);
  assert.equal(entered.air, true);
  assert.equal(entered.phase, "cruise");

  assert.doesNotThrow(() => L.flightStep(null, null, null));
  assert.equal(L.flightStep(null, fix(1, 2), 0).air, false);
  assert.equal(L.flightStep(null, fix(1, 2, { speed: undefined, altitude: undefined }), 1000).phase, "ground");
  assert.equal(L.flightStep(null, fix(1, 2, { speed: NaN, altitude: NaN }), 1000).air, false);
  assert.equal(L.flightStep(null, fix(1, 2, { speed: -1, altitude: null }), 0).hot, 0);
  assert.equal(L.flightStep(null, { lat: 91, lon: 0, speed: 200 }, 0).air, false);
});

test("altitude or consecutive fixes enter the same way, and a short or slow gap does not", () => {
  let s = L.flightBlank();
  s = L.flightStep(s, fix(10, 20, { altitude: 3500 }), 0);
  assert.equal(s.air, false);
  s = L.flightStep(s, fix(10, 20.001, { altitude: 2999 }), 2000);
  assert.equal(s.air, false);
  assert.equal(s.hot, 0);
  s = L.flightStep(s, fix(10, 20.002, { altitude: 3500 }), 4000);
  assert.equal(s.hot, 1);
  s = L.flightStep(s, fix(10, 20.003, { altitude: 4200 }), 6000);
  assert.equal(s.air, true);
  assert.equal(s.phase, "cruise");

  let implied = L.flightBlank();
  implied = L.flightStep(implied, fix(0, 0), 0);
  implied = L.flightStep(implied, fix(0.004, 0), 10000);
  implied = L.flightStep(implied, fix(0.008, 0), 20000);
  assert.equal(implied.air, false);

  implied = L.flightBlank();
  implied = L.flightStep(implied, fix(0, 0), 0);
  implied = L.flightStep(implied, fix(0.01, 0), 500);
  assert.equal(implied.hot, 0);
  implied = L.flightStep(implied, fix(0.02, 0), 10000);
  assert.equal(implied.hot, 1);
  implied = L.flightStep(implied, fix(0.03, 0), 20000);
  assert.equal(implied.air, true);

  const stale = L.flightStep(L.flightStep(L.flightBlank(), fix(0, 0), 0), fix(1, 0), 60 * 60 * 1000);
  assert.equal(stale.air, false);
});

test("exit waits until speed has stayed under 30 m/s for a minute, including null samples", () => {
  let s = L.flightBlank();
  s = L.flightStep(s, fix(0, 0, { speed: 80, altitude: 9000 }), 0);
  s = L.flightStep(s, fix(0.1, 0, { speed: 220, altitude: 10000 }), 5000);
  assert.equal(s.air, true);

  s = L.flightStep(s, fix(0.2, 0, { speed: 20, altitude: 2500 }), 10000);
  assert.equal(s.air, true);
  assert.equal(s.phase, "landing");
  const slowAt = s.slowSince;
  assert.equal(slowAt, 10000);

  s = L.flightStep(s, fix(0.201, 0, { speed: 18, altitude: 2000 }), slowAt + 59000);
  assert.equal(s.air, true);
  s = L.flightStep(s, fix(0.202, 0, { speed: 12, altitude: 800 }), slowAt + 60000);
  assert.equal(s.air, false);
  assert.equal(s.phase, "ground");

  s = L.flightStep(s, fix(0.21, 0, { speed: 90 }), slowAt + 62000);
  assert.equal(s.air, false);
  s = L.flightStep(s, fix(0.22, 0, { speed: 90 }), slowAt + 64000);
  assert.equal(s.air, true);

  s = L.flightStep(s, fix(0.23, 0, { speed: 15, altitude: 4000 }), slowAt + 70000);
  s = L.flightStep(s, fix(0.24, 0, { speed: 10, altitude: 8000 }), slowAt + 160000);
  assert.equal(s.air, true);
  assert.equal(s.phase, "cruise");
  assert.equal(s.slowSince, null);

  s = L.flightStep(s, fix(0.3, 0, { speed: 20, altitude: null }), slowAt + 170000);
  const taxi = s.slowSince;
  s = L.flightStep(s, fix(0.305, 0, { speed: null, altitude: null }), taxi + 500);
  assert.equal(s.air, true);
  assert.equal(s.slowSince, taxi);
  s = L.flightStep(s, fix(0.31, 0, { speed: 40 }), taxi + 20000);
  assert.equal(s.air, true);
  assert.equal(s.slowSince, null);
  s = L.flightStep(s, fix(0.311, 0, { speed: 22 }), taxi + 30000);
  const again = s.slowSince;
  s = L.flightStep(s, fix(0.312, 0, { speed: 22 }), again + 60000);
  assert.equal(s.air, false);

  let glide = L.flightBlank();
  glide = L.flightStep(glide, fix(0, 0), 0);
  glide = L.flightStep(glide, fix(0.01, 0), 10000);
  glide = L.flightStep(glide, fix(0.02, 0), 20000);
  assert.equal(glide.air, true);
  glide = L.flightStep(glide, fix(0.022, 0), 30000);
  assert.equal(glide.phase, "landing");
  const g0 = glide.slowSince;
  glide = L.flightStep(glide, fix(0.024, 0), g0 + 60000);
  assert.equal(glide.air, false);

  let hold = L.flightStep(L.flightStep(L.flightBlank(), fix(1, 1, { speed: 100 }), 0), fix(1.1, 1, { speed: 100 }), 3000);
  for (let i = 1; i <= 8; i++) hold = L.flightStep(hold, fix(1.1 + i * 0.01, 1, { speed: 30, altitude: 500 }), 3000 + i * 10000);
  assert.equal(hold.air, true);
});

test("descent tightens the world span and a heading is kept when the fix has one", () => {
  assert.equal(L.flightSpan({ phase: "ground" }), 360);
  assert.equal(L.flightSpan({ phase: "cruise", speed: 250, alt: 10000 }), 360);
  assert.equal(L.flightSpan({ phase: "landing", speed: 70, alt: null }), 360);
  assert.equal(L.flightSpan({ phase: "landing", speed: 30, alt: null }), 18);
  assert.equal(L.flightSpan({ phase: "landing", speed: 50, alt: null }), 189);
  assert.ok(L.flightSpan({ phase: "landing", speed: 40, alt: null }) < L.flightSpan({ phase: "landing", speed: 60, alt: null }));
  assert.equal(L.flightSpan({ phase: "landing", speed: null, alt: 3000 }), 360);
  assert.equal(L.flightSpan({ phase: "landing", speed: null, alt: 400 }), 18);
  assert.equal(L.flightSpan({ phase: "landing", speed: 50, alt: 400 }), 18);
  assert.equal(L.flightSpan({ phase: "landing", speed: null, alt: null }), 189);

  let s = L.flightStep(L.flightStep(L.flightBlank(), fix(0, 0, { speed: 200, altitude: 9000 }), 0), fix(0.2, 0.2, { speed: 230, altitude: 10000 }), 4000);
  assert.equal(s.phase, "cruise");
  assert.equal(L.flightSpan(s), 360);
  s = L.flightStep(s, fix(0.3, 0.2, { speed: 48, altitude: 1800 }), 8000);
  assert.equal(s.phase, "landing");
  assert.ok(L.flightSpan(s) < 300 && L.flightSpan(s) > 18);

  let h = L.flightStep(L.flightBlank(), fix(0, 0, { speed: 0 }), 0);
  h = L.flightStep(h, fix(0, 1, { speed: 0 }), 8000);
  assert.ok(Math.abs(h.heading - 90) < 1);
  h = L.flightStep(h, fix(0, 1.2, { speed: 0, heading: 12 }), 16000);
  assert.equal(h.heading, 12);
  h = L.flightStep(h, fix(0, 1.201, { speed: 0, heading: null }), 24000);
  assert.equal(h.heading, 12);
});

test("lat/lon projects into the world view, wraps the date line, and rejects bad input", () => {
  const mid = L.worldProject(0, 0, 360, 180, { lat: 0, lon: 0, span: 360 });
  assert.ok(Math.abs(mid.x - 180) < 1e-6);
  assert.ok(Math.abs(mid.y - 90) < 1e-6);
  const north = L.worldProject(10, 0, 360, 180, { lat: 0, lon: 0, span: 360 });
  const east = L.worldProject(0, 10, 360, 180, { lat: 0, lon: 0, span: 360 });
  assert.ok(north.y < mid.y);
  assert.ok(east.x > mid.x);
  const pole = L.worldProject(90, 0, 360, 180, { lat: 0, lon: 0, span: 360 });
  const south = L.worldProject(-90, 0, 360, 180, { lat: 0, lon: 0, span: 360 });
  assert.ok(Math.abs(pole.y) < 1e-6);
  assert.ok(Math.abs(south.y - 180) < 1e-6);

  const center = L.worldProject(0, 170, 200, 100, { lat: 0, lon: 170, span: 40 });
  const across = L.worldProject(0, -170, 200, 100, { lat: 0, lon: 170, span: 40 });
  const up = L.worldProject(10, 170, 200, 100, { lat: 0, lon: 170, span: 40 });
  assert.ok(Math.abs(center.x - 100) < 1e-6);
  assert.ok(Math.abs(across.x - 200) < 1e-6);
  assert.ok(Math.abs(up.y) < 1e-6);

  const wide = L.worldProject(0, 10, 200, 100, { lat: 0, lon: 0, span: 100 });
  const tight = L.worldProject(0, 10, 200, 100, { lat: 0, lon: 0, span: 20 });
  assert.ok(tight.x - 100 > wide.x - 100);

  assert.equal(L.worldProject(91, 0, 100, 100, { lat: 0, lon: 0, span: 360 }), null);
  assert.equal(L.worldProject(0, 181, 100, 100, { lat: 0, lon: 0, span: 360 }), null);
  assert.equal(L.worldProject(0, 0, 0, 100, { lat: 0, lon: 0, span: 360 }), null);
  assert.equal(L.worldProject("x", 0, 100, 100, { lat: 0, lon: 0, span: 360 }), null);
  assert.equal(L.worldProject(0, 0, 100, 100, null), null);
});

test("the world outline is a small static asset and the service worker precaches it", async () => {
  const svg = await readFile(new URL("../world.svg", import.meta.url));
  const text = svg.toString("utf8");
  assert.ok(svg.length > 1000 && svg.length < 150 * 1024);
  assert.match(text, /<path[\s\S]*\sd="/);
  assert.equal(text.includes("Mexico"), false);
  assert.match(text, /public domain/i);

  const sw = await readFile(new URL("../sw.js", import.meta.url), "utf8");
  assert.match(sw, /lh-shell-17/);
  assert.match(sw, /\/world\.svg/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /\/api\//);
  assert.equal(sw.includes("LIFE_HUD_KEY"), false);
  assert.equal(sw.includes("HOOK_SECRET"), false);
});
