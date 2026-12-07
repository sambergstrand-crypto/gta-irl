// Webhook after a successful "Send to {name}" queue write. Run: node --test test/dispatch-webhook.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const dir = await mkdtemp(path.join(tmpdir(), "lh-wh-"));
process.env.LIFEHUD_DATA_DIR = dir;
delete process.env.VERCEL;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.VERCEL_ENV;
process.env.BOT_SECRET = "test-secret-value-123";
process.env.SESSION_SECRET = "test-session-value-123";
delete process.env.DISPATCH_WEBHOOK_URL;
delete process.env.DISPATCH_WEBHOOK_SECRET;

const { signValue } = await import("../api/_lib/core.mjs");
const { default: missions } = await import("../api/missions.mjs");
const { default: dispatch } = await import("../api/dispatch.mjs");

const SECRET = process.env.BOT_SECRET;
const HOOK = "https://hooks.example/dispatch";
const HOOK_SECRET = "whsec-test-value";
const GOAL = "Export the episode and stop only on a real blocker.";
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

async function seed(id) {
  const posted = await call(missions, {
    method: "POST",
    headers: { authorization: `Bearer ${SECRET}` },
    body: { ...base, missions: [{ ...base.missions[0], id, agent: { id: "bot_1", name: "Grok" }, goal: GOAL }] }
  });
  assert.equal(posted.statusCode, 200);
}

function tap(id) {
  return call(dispatch, { method: "POST", headers: { origin: "http://localhost:3000", cookie: cookie() }, body: { key: id } });
}

function header(init, name) {
  const h = init && init.headers;
  if (!h) return undefined;
  if (typeof h.get === "function") return h.get(name);
  return h[name] ?? h[name.toLowerCase()];
}

test("dispatch webhook", async (t) => {
  const origFetch = globalThis.fetch;
  const origSetTimeout = globalThis.setTimeout;
  const logs = [];
  const origLog = {};
  for (const k of ["log", "info", "warn", "error", "debug"]) {
    origLog[k] = console[k];
    console[k] = (...args) => { logs.push(args.map(String).join(" ")); };
  }
  t.after(() => {
    globalThis.fetch = origFetch;
    globalThis.setTimeout = origSetTimeout;
    for (const k of Object.keys(origLog)) console[k] = origLog[k];
  });

  await t.test("no env vars means no fetch", async () => {
    delete process.env.DISPATCH_WEBHOOK_URL;
    delete process.env.DISPATCH_WEBHOOK_SECRET;
    const calls = [];
    globalThis.fetch = async (...args) => { calls.push(args); return { ok: true }; };
    await seed("pod-none");
    const sent = await tap("pod-none");
    assert.equal(sent.statusCode, 200);
    assert.equal(sent.json.ok, true);
    assert.equal(typeof sent.json.sentAt, "string");
    assert.equal(calls.length, 0);
  });

  await t.test("with env vars fetch is called with the right URL, headers, and body", async () => {
    process.env.DISPATCH_WEBHOOK_URL = HOOK;
    process.env.DISPATCH_WEBHOOK_SECRET = HOOK_SECRET;
    const calls = [];
    const delays = [];
    globalThis.setTimeout = (fn, ms, ...rest) => { delays.push(ms); return origSetTimeout(fn, ms, ...rest); };
    globalThis.fetch = async (url, init) => { calls.push({ url, init }); return { ok: true }; };
    try {
      await seed("pod-wh");
      const sent = await tap("pod-wh");
      assert.equal(sent.statusCode, 200);
      assert.equal(sent.json.ok, true);
      assert.equal(typeof sent.json.sentAt, "string");
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, HOOK);
      assert.equal(calls[0].init.method, "POST");
      assert.equal(header(calls[0].init, "Content-Type"), "application/json");
      assert.equal(header(calls[0].init, "Authorization"), `Bearer ${HOOK_SECRET}`);
      assert.equal(calls[0].init.signal instanceof AbortSignal, true);
      assert.equal(delays.includes(3000), true);
      const body = JSON.parse(calls[0].init.body);
      assert.deepEqual(body, {
        event: "dispatch.queued",
        missionId: "pod-wh",
        title: "Finish the podcast cut",
        agent: { id: "bot_1", name: "Grok" },
        requestedAt: sent.json.sentAt
      });
      assert.equal(JSON.stringify(body).includes(GOAL), false);
      assert.equal(logs.some((line) => line.includes(HOOK_SECRET)), false);
    } finally {
      globalThis.setTimeout = origSetTimeout;
      delete process.env.DISPATCH_WEBHOOK_URL;
      delete process.env.DISPATCH_WEBHOOK_SECRET;
    }
  });

  await t.test("a fetch failure still returns success to the tap", async () => {
    process.env.DISPATCH_WEBHOOK_URL = HOOK;
    process.env.DISPATCH_WEBHOOK_SECRET = HOOK_SECRET;
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; throw new Error("webhook down"); };
    try {
      await seed("pod-fail");
      const sent = await tap("pod-fail");
      assert.equal(calls, 1);
      assert.equal(sent.statusCode, 200);
      assert.equal(sent.json.ok, true);
      assert.equal(typeof sent.json.sentAt, "string");
      assert.equal(logs.some((line) => line.includes(HOOK_SECRET)), false);
    } finally {
      delete process.env.DISPATCH_WEBHOOK_URL;
      delete process.env.DISPATCH_WEBHOOK_SECRET;
    }
  });
});

test.after(async () => { await rm(dir, { recursive: true, force: true }); });
