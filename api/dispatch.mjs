import { bearerOk, hasSession, originInfo, readBody, send, mkey } from "./_lib/core.mjs";
import { getJSON, putJSON } from "./_lib/store.mjs";
import L from "../lib.js";

const Q = "dispatch.json", S = "dispatch-sent.json";
const bag = (o) => { const n = Object.create(null); if (o && typeof o === "object") for (const k of Object.keys(o)) n[k] = o[k]; return n; };

// Best-effort ping so the owning bot hears a tap immediately. Missing env, a slow endpoint, or any error stays silent and never changes the tap response. Never log the secret.
async function notifyQueued(p) {
  const url = process.env.DISPATCH_WEBHOOK_URL, secret = process.env.DISPATCH_WEBHOOK_SECRET;
  if (!url || !secret) return;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 3000);
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
      body: JSON.stringify({ event: "dispatch.queued", missionId: p.missionId, title: p.title, agent: { id: p.agent.id, name: p.agent.name }, requestedAt: p.requestedAt }),
      signal: ac.signal
    });
  } catch { /* swallow */ }
  finally { clearTimeout(timer); }
}

export default async function handler(req, res) {
  if (req.method === "GET") { // bot: hand off queued "send to agent" requests, once
    if (!bearerOk(req, process.env.BOT_SECRET)) return send(res, 401, { error: "unauthorized" });
    const raw = await getJSON(Q);
    const pending = Array.isArray(raw) ? raw : [];
    // ponytail: read-then-clear. A POST that lands between the read and the clear can be wiped. One person, one bot.
    if (pending.length) await putJSON(Q, []);
    return send(res, 200, { pending });
  }
  if (req.method === "POST") { // owner: session cookie + allowed Origin, same as /api/done
    if (!hasSession(req)) return send(res, 401, { error: "locked" });
    if (!originInfo(req)) return send(res, 403, { error: "origin" });
    const b = await readBody(req, 2048);
    if (b.tooBig) return send(res, 413, { error: "too large" });
    const j = b.json;
    if (b.bad || !j || typeof j.key !== "string" || !j.key) return send(res, 400, { error: "bad body" });
    const m = await getJSON("missions.json");
    const mission = m && m.missions.find((x) => mkey(x) === j.key);
    if (!mission) return send(res, 400, { error: "unknown key" });
    if (mission.done || !mission.agent || !mission.goal) return send(res, 400, { error: "not sendable" });
    const day = L.hZone(Date.now()).day;
    const sent = bag(await getJSON(S));
    const prev = Object.hasOwn(sent, j.key) ? sent[j.key] : null;
    const op = typeof j.op === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(j.op) ? j.op : "";
    if (op && prev && prev.op === op) return send(res, 200, { ok: true, sentAt: prev.at }); // same tap retried offline; do not queue it twice
    if (prev && prev.day === day && j.resend !== true) return send(res, 409, { error: "sent" });
    const at = new Date().toISOString();
    const item = { missionId: j.key, title: mission.title, agent: { id: mission.agent.id, name: mission.agent.name }, goal: mission.goal, requestedAt: at };
    const cur = await getJSON(Q);
    const queue = (Array.isArray(cur) ? cur : []).concat([item]);
    sent[j.key] = { at, day, name: mission.agent.name, ...(op ? { op } : {}) };
    const keep = Object.create(null);
    for (const [k, v] of Object.entries(sent).sort((x, y) => String(y[1].at).localeCompare(String(x[1].at))).slice(0, 50)) keep[k] = v;
    await putJSON(Q, queue.slice(-50));
    await putJSON(S, keep);
    await notifyQueued(item);
    return send(res, 200, { ok: true, sentAt: at });
  }
  send(res, 405, { error: "method" });
}
