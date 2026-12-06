// Passkey register/login. steps: register-options, register-verify, login-options, login-verify
import crypto from "node:crypto";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";
import { safeEqual, originInfo, readBody, send, readCookie, cookieHeader, signValue, signData, verifyData, COOKIE, CH_COOKIE, SESSION_MS, CHALLENGE_MS } from "../_lib/core.mjs";
import { getJSON, putJSON } from "../_lib/store.mjs";

const MAX_FAILS = 5, LOCK_MS = 15 * 6e4, MIN_CODE = 20;
const b64 = (u8) => Buffer.from(u8).toString("base64url");
const u8 = (s) => new Uint8Array(Buffer.from(s, "base64url"));
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

// The challenge lives in a short-lived HMAC-signed cookie (kind + challenge), purpose "challenge".
// Stateless: no storage write before login. It is cleared on verify; a replay of the same cookie+assertion inside
// its 5 minutes is not detectable without a store (ponytail: add a used-nonce blob if that ever matters).
const issue = (res, secret, kind, challenge) =>
  res.setHeader("set-cookie", cookieHeader(CH_COOKIE, signData(secret, "challenge", { k: kind, c: challenge }, CHALLENGE_MS), CHALLENGE_MS / 1000));
const take = (req, res, secret, kind) => {
  res.setHeader("set-cookie", cookieHeader(CH_COOKIE, "", 0));
  const d = verifyData(secret, "challenge", readCookie(req, CH_COOKIE));
  return d && d.k === kind ? d.c : null;
};

export default async function handler(req, res) {
  const env = process.env;
  if (req.method !== "POST") return send(res, 405, { error: "POST only" });
  if (!env.SESSION_SECRET) return send(res, 500, { error: "not configured" });
  const oi = originInfo(req, env);
  if (!oi || req.headers.origin !== oi.origin) return send(res, 403, { error: "origin not allowed" });
  const step = req.query?.step || new URL(req.url, "http://x").pathname.split("/").pop();
  const body = await readBody(req, 20 * 1024);
  if (body.tooBig) return send(res, 413, { error: "too large" });
  if (body.bad) return send(res, 400, { error: "bad json" });
  const j = body.json || {};
  const SS = env.SESSION_SECRET;
  const base = { expectedOrigin: oi.origin, expectedRPID: oi.rpID, requireUserVerification: true };

  if (step.startsWith("register-")) {
    // Registration is open only while a long, never-used SETUP_CODE is set. Login does not need it.
    const code = env.SETUP_CODE;
    if (!code || code.length < MIN_CODE) return send(res, 503, { error: "registration closed" });
    const used = (await getJSON("used.json")) || { hashes: [] };
    if (used.hashes.includes(sha(code))) return send(res, 403, { error: "setup code already used" });
    const db = (await getJSON("creds.json")) || { userId: b64(crypto.randomBytes(32)), creds: [] };

    if (step === "register-options") {
      const lock = (await getJSON("lock.json")) || { fails: 0, until: 0 };
      if (lock.until > Date.now()) return send(res, 429, { error: "locked, try later" });
      if (!safeEqual(j.code, code)) {
        lock.fails++;
        if (lock.fails >= MAX_FAILS) { lock.until = Date.now() + LOCK_MS; lock.fails = 0; }
        await putJSON("lock.json", lock);
        return send(res, 401, { error: "wrong code" });
      }
      if (lock.fails) await putJSON("lock.json", { fails: 0, until: 0 });
      const opts = await generateRegistrationOptions({
        rpName: "LIFE HUD", rpID: oi.rpID, userName: "owner", userID: u8(db.userId), attestationType: "none",
        excludeCredentials: db.creds.map((c) => ({ id: c.id, transports: c.transports })),
        authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
      });
      issue(res, SS, "reg", opts.challenge);
      return send(res, 200, opts);
    }
    if (step === "register-verify") {
      const ch = take(req, res, SS, "reg"); // only issued after a correct setup code
      if (!ch) return send(res, 400, { error: "challenge expired" });
      if (j.response?.authenticatorAttachment === "cross-platform") return send(res, 400, { error: "platform authenticator required" });
      if (db.creds.some((c) => c.id === j.response?.id)) return send(res, 409, { error: "already registered" });
      try {
        const v = await verifyRegistrationResponse({ response: j.response, expectedChallenge: ch, ...base });
        if (!v.verified) return send(res, 400, { error: "not verified" });
        const c = v.registrationInfo.credential;
        if (db.creds.some((x) => x.id === c.id)) return send(res, 409, { error: "already registered" });
        db.creds.push({ id: c.id, publicKey: b64(c.publicKey), counter: c.counter, transports: c.transports || [], added: new Date().toISOString() });
        await putJSON("creds.json", db);
        used.hashes.push(sha(code)); await putJSON("used.json", used); // one-time code
        return send(res, 200, { ok: true });
      } catch { return send(res, 400, { error: "verification failed" }); }
    }
  }
  if (step === "login-options") {
    // Discoverable credentials: allowCredentials stays empty so anonymous callers learn no credential IDs.
    const opts = await generateAuthenticationOptions({ rpID: oi.rpID, userVerification: "required" });
    issue(res, SS, "auth", opts.challenge);
    return send(res, 200, opts);
  }
  if (step === "login-verify") {
    const ch = take(req, res, SS, "auth");
    if (!ch) return send(res, 400, { error: "challenge expired" });
    const db = await getJSON("creds.json");
    const c = db?.creds.find((x) => x.id === j.response?.id);
    if (!c) return send(res, 401, { error: "unknown credential" });
    try {
      const v = await verifyAuthenticationResponse({ response: j.response, expectedChallenge: ch, ...base,
        credential: { id: c.id, publicKey: u8(c.publicKey), counter: c.counter, transports: c.transports } });
      if (!v.verified) return send(res, 401, { error: "not verified" });
      if (v.authenticationInfo.newCounter !== c.counter) { c.counter = v.authenticationInfo.newCounter; await putJSON("creds.json", db); }
      res.setHeader("set-cookie", [cookieHeader(CH_COOKIE, "", 0), cookieHeader(COOKIE, signValue(SS, SESSION_MS), SESSION_MS / 1000)]);
      return send(res, 200, { ok: true });
    } catch { return send(res, 401, { error: "verification failed" }); }
  }
  return send(res, 404, { error: "no such step" });
}
