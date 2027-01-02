"use strict";
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c]));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const mix = (a, b, t) => a + (b - a) * t;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const ratio = (a, b) => b > 0 ? clamp(a / b) : 0;
const params = new URLSearchParams(location.search);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const TZ = "America/Boise";

const settings = {
  sceneSeconds: Math.min(12, Math.max(8, Number(params.get("seconds")) || 10)),
  morningMode: params.get("morning") === "1" || params.get("morning") === "",
  morningSeconds: Math.max(1, Number(params.get("dawn")) || 6),
  voiceOnLoad: params.get("voice") === "1",
  glass: params.get("glass") || "auto"
};

let DATA = TvData.build({ missions: [], missing: ["missions", "money", "health", "calendar", "weather"] }, hZone(Date.now(), TZ).day);
let locked = false, apiPresent = false;

const DAY = 864e5;
const bootAt = Date.now();
let shift = 0;
{ const at = params.get("at");
  if (/^\d{1,2}:\d{2}$/.test(at || "")) { const d = new Date(), [h, m] = at.split(":").map(Number); d.setHours(h, m, 0, 0); shift = d - bootAt; } }
const now = () => new Date(Date.now() + shift);
const zoneNow = () => hZone(now().getTime(), TZ);
const mins = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
const clock12 = (h, m, short) => `${h % 12 || 12}${short && !m ? "" : ":" + String(m).padStart(2, "0")}`;
const ampm = h => h < 12 ? "AM" : "PM";
const showTime = t => { if (!t) return ""; const v = mins(t), h = Math.floor(v / 60); return `${clock12(h, v % 60, true)} ${ampm(h)}`; };
const dateOf = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const today = () => dateOf(zoneNow().day);
const daysTo = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return NaN; return Math.round((dateOf(s) - today()) / DAY); };
const fmt = (d, o) => d.toLocaleDateString("en-US", { timeZone: "UTC", ...o });
const dueText = s => {
  if (!s) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const n = daysTo(s);
  return n < 0 ? "Overdue" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 7 ? fmt(dateOf(s), { weekday: "long" }) : fmt(dateOf(s), { month: "short", day: "numeric" });
};

const pt = (cx, cy, r, deg) => { const a = (deg - 90) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
const arcPath = (cx, cy, r, a0, sweep) => {
  sweep = clamp(sweep, 0, 359.98); if (sweep < .05) return "";
  const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a0 + sweep);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

const box = (x, y, w, h) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
const glass = (x, y, w, h, inner, extra = "") =>
  `<section class="glass" data-c="${x + w / 2},${y + h / 2}" style="${box(x, y, w, h)};${extra}"><i class="frost"></i><i class="rim"></i><i class="spec"></i><div class="in">${inner}</div></section>`;
const core = (d, big, size, label, label2) =>
  `<div class="t core" style="left:${d.cx}px;top:${d.cy}px"><b class="num" style="font-size:${size}px">${big}</b><span>${label}</span>${label2 ? `<span style="margin-top:6px">${label2}</span>` : ""}</div>`;
const mini = (v, size) => { const c = 2 * Math.PI * 40, p = clamp(v);
  return `<svg class="mini" width="${size}" height="${size}" viewBox="0 0 94 94"><circle cx="47" cy="47" r="40" stroke="#DCEBFF" stroke-opacity=".2"/>${p > 0 ? `<circle cx="47" cy="47" r="40" stroke="var(--tint)" stroke-linecap="round" stroke-dasharray="${p * c} ${c}" transform="rotate(-90 47 47)"/>` : ""}</svg>`; };
const bar = v => `<div class="bar"><u style="width:${clamp(v) * 100}%"></u></div>`;
const title = s => `<h2 class="t name">${s}</h2>`;
const empty = (s, y) => `<div class="row empty-copy" style="top:${y}px">${s}</div>`;

const cloud = "M14 40h22a9 9 0 0 0 1.5-17.9A13 13 0 0 0 12.6 24 8.2 8.2 0 0 0 14 40Z";
const ICON = {
  sun: '<circle cx="26" cy="26" r="9"/><path d="M26 6v5M26 41v5M6 26h5M41 26h5M11.9 11.9l3.5 3.5M36.6 36.6l3.5 3.5M11.9 40.1l3.5-3.5M36.6 15.4l3.5-3.5"/>',
  partly: `<path d="M30.5 13.2a8 8 0 0 1 11.3 10"/><path d="M36 3.5v4M49 16h-4M45.6 6.4l-2.9 2.9M26.4 6.4l2.5 2.5"/><path d="${cloud}"/>`,
  cloud: `<path d="${cloud}"/>`,
  rain: `<path d="${cloud}" transform="translate(0 -6)"/><path d="M17 41l-2 6M26 41l-2 6M35 41l-2 6"/>`,
  snow: `<path d="${cloud}" transform="translate(0 -6)"/><path d="M16 43v.1M25 46v.1M34 43v.1" stroke-width="4.5"/>`,
  fog: `<path d="${cloud}" transform="translate(0 -8)"/><path d="M10 40h30M15 47h22"/>`
};
const icon = (n, size) => `<svg width="${size}" height="${size}" viewBox="0 0 52 52" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${ICON[n] || ICON.cloud}</svg>`;

const SCENES = [
{ id: "greeting", tint: [255,190,150], words: ["greeting","home","weather","schedule","calendar"],
  build() {
    const z = zoneNow(), m = mins(z.time), h = +z.time.slice(0, 2), w = DATA.weather, ev = DATA.events;
    const dial = { cx: 546, cy: 492, r: 340, from: 180, sweep: 360, v: m / 1440, w: 16 };
    const part = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
    const next = ev.find(e => mins(e.start) > m);
    const rows = ev.slice(0, 3).map((e, i) => {
      const past = mins(e.end || e.start) < m && e.end, gap = mins(e.start) - m;
      const time = e === next && gap <= 90 && gap >= 0 ? `In ${gap} min` : showTime(e.start);
      return `<div class="row" style="top:${18 + i * 126}px;height:126px;opacity:${past ? .5 : 1}"><span style="width:204px;flex:none;font-size:42px;font-weight:500;color:var(--ink2)">${time}</span><span class="fit" data-fit style="flex:1;min-width:0;font-size:48px;font-weight:600">${esc(e.title)}</span></div>`;
    }).join("") || empty(DATA.missing.includes("calendar") && !DATA.todos.length ? "No events to show yet" : "Nothing scheduled today", 150);
    let marks = ev.map(e => { const a = mins(e.start), b = Math.max(mins(e.end || e.start), a + 20);
      return `<path d="${arcPath(dial.cx, dial.cy, dial.r + 27, 180 + a / 4, (b - a) / 4)}" stroke="#F6F9FF" stroke-width="12" stroke-opacity="${b < m ? .35 : .95}"/>`; }).join("");
    [["Midnight",180],["6 AM",270],["Noon",0],["6 PM",90]].forEach(([s, a]) => {
      const [x, y] = pt(dial.cx, dial.cy, dial.r + (a % 180 ? 62 : 70), a);
      marks += `<text x="${x}" y="${y + 11}" text-anchor="${a === 270 ? "end" : a === 90 ? "start" : "middle"}">${s}</text>`; });
    const weather = w
      ? `<div class="t" style="left:1060px;top:322px;display:flex;align-items:center;gap:30px">${icon(w.icon, 124)}<b class="num" style="font-size:116px;font-weight:500;letter-spacing:-.04em;line-height:1">${Math.round(w.temp)}°</b><span style="font-size:42px;line-height:1.28;font-weight:500">${esc(w.condition)}<br><span style="color:var(--ink2)">High ${Math.round(w.high)}°, low ${Math.round(w.low)}°</span></span></div>`
      : `<div class="t empty-copy" style="left:1060px;top:340px;width:764px">Weather for Meridian is unavailable right now</div>`;
    return { dial, marks, html:
      core(dial, clock12(h, +z.time.slice(3)), 224, ampm(h)) +
      `<h1 class="t head fit" data-fit style="left:1060px;top:92px;width:764px;height:112px">Good ${part}, ${esc(DATA.person.name)}</h1>
       <div class="t" style="left:1060px;top:208px;font-size:54px;font-weight:500;color:var(--ink2)">${fmt(dateOf(z.day), { weekday: "long", month: "long", day: "numeric" })} · Meridian</div>` +
      weather + glass(1060, 500, 764, 414, rows) };
  } },

{ id: "todos", tint: [160,226,244], words: ["to do","to dos","todo","todos","tasks","list","missions"],
  build() {
    const all = DATA.todos, open = all.filter(t => !t.done), done = all.length - open.length;
    const dial = { cx: 1440, cy: 550, r: 306, from: 0, sweep: 360, v: ratio(done, all.length), w: 18 };
    const show = [...open, ...all.filter(t => t.done)].slice(0, 5), hidden = open.length - show.filter(t => !t.done).length;
    const H = 144;
    const rows = show.map((t, i) => `<div class="row" style="top:${20 + i * H}px;height:${H}px;${t.done ? "opacity:.5" : ""}">
      <svg class="mini" width="62" height="62" viewBox="0 0 62 62" fill="none" stroke="${t.done ? "var(--tint)" : "#F6F9FF"}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><circle cx="31" cy="31" r="27" style="stroke-width:4" ${t.done ? "" : 'stroke-opacity=".7"'}/>${t.done ? '<path d="M20 32l8 8 15-17"/>' : ""}</svg>
      <span class="fit" data-fit style="flex:1;min-width:0;margin:0 32px;font-size:56px;font-weight:600;letter-spacing:-.01em">${esc(t.title)}</span><span style="font-size:40px;font-weight:500;color:var(--ink2)">${esc(t.tag)}</span></div>`).join("") || empty(DATA.missing.includes("missions") ? "Missions will show here" : "Your list is clear", 340);
    return { dial, html: title("To do") + glass(96, 170, 1060, 760, rows) +
      core(dial, open.length, 260, "left today", hidden > 0 ? `${hidden} not shown` : `${done} done`) };
  } },

{ id: "sb5", tint: [255,209,112], words: ["sb5","sb 5","sb five","s b 5","s b five","sb","business","media","client"],
  build() {
    const b = DATA.sb5, left = daysTo(b.deadline), total = Math.max(1, Math.round((dateOf(b.deadline) - dateOf(b.start)) / DAY) + 1);
    const dial = { cx: 440, cy: 540, r: 300, from: 0, sweep: 360, v: 0, w: 2 };
    const spent = clamp(total - 1 - left, 0, total), step = 360 / total, gap = Math.min(3.4, step * .35);
    let marks = ""; if (total <= 90) for (let i = 0; i < total; i++)
      marks += `<path d="${arcPath(dial.cx, dial.cy, dial.r, i * step + gap / 2, step - gap)}" stroke="${i < spent ? "#DCEBFF" : "rgb(255,209,112)"}" stroke-opacity="${i < spent ? .22 : 1}" stroke-width="${i === spent ? 28 : 14}"/>`;
    const open = b.items.filter(m => !m.done), done = b.items.length - open.length;
    const body = b.pipeline
      ? ""
      : `<div style="position:absolute;left:52px;right:52px;top:48px"><div class="k">SB5 missions</div><b class="num" style="display:block;margin-top:18px;font-size:120px;font-weight:500;letter-spacing:-.04em;line-height:1">${open.length}</b><div class="empty-copy" style="margin-top:18px">${b.items.length ? `${done} done` : "No SB5 missions yet"}</div></div>`;
    const next = b.nextMove || (b.items.length ? "SB5 list is clear" : "Pipeline counts are not tracked yet");
    return { dial, marks, html: title("SB5 Media") +
      (left < 0 ? core(dial, "0", 260, "deadline passed") : core(dial, left, 260, left === 1 ? "day left" : "days left")) +
      `<h1 class="t head fit" data-fit style="left:860px;top:172px;width:964px;height:112px">${esc(b.goal)}</h1>` +
      glass(860, 316, 964, 326, body) +
      glass(860, 674, 964, 256, `<div style="position:absolute;left:52px;right:52px;top:36px"><div class="fit" data-fit style="font-size:50px;font-weight:600;line-height:1.2">${esc(next)}</div><div style="margin-top:34px" class="k">${b.hours ? "" : "Hours this week are not tracked yet"}</div></div>`) };
  } },

{ id: "contio", tint: [198,184,255], words: ["contio","kontio","conteo","content io","contios"],
  build() {
    const c = DATA.contio, open = c.items.filter(m => !m.done), need = open.length;
    const dial = { cx: 1560, cy: 388, r: 212, from: 0, sweep: 360, v: c.items.length ? ratio(c.items.length - open.length, c.items.length) : 0, w: 18 };
    const show = open.slice(0, 4), W = 408, G = 32;
    const tiles = show.length ? show.map((p, i) => glass(96 + i * (W + G), 570, W, 360, `<div style="position:absolute;inset:40px 40px 36px">
        <div class="k" style="${p.overdue ? "color:var(--ink);font-weight:650" : ""}">${esc(p.due || "Open")}</div>
        <div style="font-size:52px;font-weight:600;line-height:1.1;letter-spacing:-.015em;margin-top:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(p.title)}</div>
        <div style="position:absolute;left:0;right:0;bottom:0"><div style="font-size:38px;font-weight:600">${esc(c.role)}</div></div></div>`)).join("")
      : glass(96, 570, 1728, 360, `<div class="empty-copy" style="position:absolute;inset:0;display:grid;place-items:center;padding:48px;text-align:center">${c.items.length ? "Contio list is clear" : "No Contio items yet"}</div>`);
    return { dial, html: title("Contio") +
      `<h1 class="t head" style="left:96px;top:232px;width:1120px;font-size:112px">${need ? `${plural(need, "item needs", "items need")} your hands on ${need === 1 ? "it" : "them"}` : c.items.length ? "Nothing is waiting on you" : "Nothing from Contio yet"}</h1>` +
      core(dial, c.items.length ? `${c.items.length - open.length}<small style="font-size:.5em;color:var(--ink2);letter-spacing:-.02em"> of ${c.items.length}</small>` : "—", 168, c.items.length ? "missions done" : "no items yet") + tiles };
  } },

{ id: "school", tint: [150,192,255], words: ["school","class","classes","homework","college"],
  build() {
    const cs = DATA.school.classes.slice(0, 5), every = cs.flatMap(c => c.tasks);
    const soon = every.filter(t => { const n = daysTo(t.due); return Number.isFinite(n) ? n < 7 : /today|tomorrow|overdue/i.test(t.due); }).length;
    const done = cs.reduce((a, c) => a + c.done, 0), total = cs.reduce((a, c) => a + c.total, 0);
    const dial = { cx: 1572, cy: 553, r: 250, from: 0, sweep: 360, v: ratio(done, total), w: 16 };
    const H = 150;
    const startNote = DATA.school.started ? "" : `Classes start ${fmt(dateOf(DATA.school.start), { month: "long", day: "numeric" })}`;
    const rows = cs.map((c, i) => { const t = c.tasks[0], more = c.tasks.length - 1, hot = t && (t.overdue || daysTo(t.due) <= 0);
      return `<div class="row" style="top:${18 + i * H}px;height:${H}px">${mini(ratio(c.done, c.total), 72)}
        <span style="width:262px;margin-left:30px;font-size:46px;font-weight:600;white-space:nowrap">${esc(c.code)}</span>
        <span style="flex:1;min-width:0;line-height:1.16"><span class="fit" data-fit style="display:block;font-size:48px;font-weight:600">${t ? esc(t.title) : (DATA.school.started ? "No tasks yet" : "No tasks yet")}</span>${more > 0 ? `<span class="fit" style="display:block;font-size:34px;color:var(--ink2);margin-top:4px">then ${esc(c.tasks[1].title)}${more > 1 ? `, ${more - 1} more` : ""}</span>` : ""}</span>
        ${t ? `<span class="${hot ? "hot" : ""}" style="font-size:42px;margin-left:24px;${hot ? "" : "font-weight:500;color:var(--ink2)"}">${dueText(t.due)}</span>` : ""}</div>`; }).join("");
    return { dial, html: title("School") + (startNote ? `<div class="t" style="left:96px;top:118px;font-size:32px;color:var(--ink2)">${startNote}</div>` : "") + glass(96, 160, 1240, 786, rows) + core(dial, soon, 200, "due this week", total ? `${done} of ${total} done` : "no class tasks yet") };
  } },

{ id: "fitness", tint: [146,238,196], words: ["fitness","workout","workouts","gym","weight","sleep","readiness","health"],
  build() {
    const f = DATA.fitness, hist = f.weight && f.weight.history || [], last = hist.at(-1), diff = hist.length ? last - hist[0] : 0;
    const ready = f.readiness, sleepScore = f.sleep && f.sleep.score, sleepHours = f.sleep && f.sleep.hours;
    const dial = { cx: 960, cy: 540, r: 316, from: 225, sweep: 270, v: ready == null ? 0 : clamp(ready / 100), w: 20, v2: sleepScore == null ? 0 : ratio(sleepScore, 100) };
    const W = 420, H = 300;
    let chart = `<div class="empty-copy">No readings yet</div>`;
    if (hist.length) {
      const lo = Math.min(...hist), hi = Math.max(...hist), pad = (hi - lo || 1) * .16;
      const X = i => 8 + i * (W - 22) / Math.max(1, hist.length - 1), Y = v => H - 10 - (v - lo + pad) / (hi - lo + 2 * pad || 1) * (H - 20);
      const line = hist.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
      chart = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;overflow:visible"><defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(146,238,196)" stop-opacity=".3"/><stop offset="1" stop-color="rgb(146,238,196)" stop-opacity="0"/></linearGradient></defs><path d="${line}L${X(hist.length - 1)} ${H}L${X(0)} ${H}Z" fill="url(#wg)"/><path d="${line}" fill="none" stroke="var(--tint)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(hist.length - 1)}" cy="${Y(last)}" r="11" fill="var(--ink)"/></svg>`;
    }
    const big = "font-size:100px;font-weight:500;letter-spacing:-.04em;line-height:1", u = "font-size:.46em;letter-spacing:0;color:var(--ink2)";
    const w = f.workout;
    const sleepBig = sleepHours != null
      ? `${Math.floor(sleepHours)}<small style="${u}">h </small>${String(Math.round((sleepHours - Math.floor(sleepHours)) * 60)).padStart(2, "0")}<small style="${u}">m</small>`
      : sleepScore != null ? `${Math.round(sleepScore)}<small style="${u}"> / 100</small>` : "—";
    const sleepLabel = sleepHours != null ? "Time in bed" : sleepScore != null ? "Sleep score" : "Sleep";
    return { dial, html: title("Fitness") +
      core(dial, ready == null ? "—" : Math.round(ready), 232, "Readiness") +
      glass(96, 186, 500, 730, `<div style="position:absolute;inset:44px 40px"><div class="k">Weight</div><b class="num" style="display:block;margin-top:12px;${big}">${last != null ? last.toFixed(1) : "—"}<small style="${u}"> ${last != null ? "lb" : ""}</small></b><div style="margin:44px 0 30px">${chart}</div>${hist.length ? `<div style="font-size:40px;font-weight:600;line-height:1.25">${hist.length < 2 ? "One reading so far" : Math.abs(diff) < .05 ? "Steady" : `${diff < 0 ? "Down" : "Up"} ${Math.abs(diff).toFixed(1)} lb`}<br><span style="color:var(--ink2);font-weight:500">over ${plural(hist.length, "reading", "readings")}</span></div>` : ""}</div>`) +
      glass(1324, 186, 500, 350, `<div style="position:absolute;inset:40px"><div class="k">${w.loggedToday ? "Logged today" : "This week"}</div><div class="fit" data-fit style="font-size:76px;font-weight:600;letter-spacing:-.03em;line-height:1.1;margin-top:14px">${esc(w.title || (w.goalPerWeek ? "Training" : "None yet"))}</div><div style="display:flex;gap:10px;margin-top:38px">${Array.from({ length: Math.max(w.goalPerWeek, 1) }, (_, i) => `<i style="flex:1;height:12px;border-radius:6px;background:${i < w.doneThisWeek ? "var(--tint)" : "rgba(220,235,255,.18)"}"></i>`).join("")}</div><div style="font-size:38px;font-weight:500;color:var(--ink2);margin-top:22px">${w.goalPerWeek ? `${w.doneThisWeek} of ${w.goalPerWeek} this week` : "No weekly goal yet"}</div></div>`) +
      glass(1324, 566, 500, 350, `<div style="position:absolute;inset:40px"><div class="k" style="display:flex;align-items:center;gap:18px">${sleepLabel} <i style="width:54px;height:10px;border-radius:5px;background:var(--ink)"></i></div><b class="num" style="display:block;margin-top:18px;${big}">${sleepBig}</b><div style="font-size:38px;font-weight:500;color:var(--ink2);margin-top:38px">${sleepScore != null && sleepHours != null ? `Score ${Math.round(sleepScore)}` : sleepScore == null && sleepHours == null ? "No sleep data yet" : "From last night"}</div></div>`) };
  } },

{ id: "cash", tint: [122,226,214], words: ["cash","budget","money","spending"],
  build() {
    const c = DATA.cash;
    const dial = { cx: 1356, cy: 540, r: 356, from: 225, sweep: 270, v: c ? ratio(Math.max(0, c.left), c.weeklyBudget) : 0, w: 26 };
    if (!c) return { dial, html: title("Cash") + core(dial, "—", 250, "no budget yet") +
      `<h1 class="t head" style="left:96px;top:190px;width:760px">Weekly cash will show here</h1>` +
      glass(96, 470, 700, 460, empty("No cash snapshot yet", 180)) };
    const $$ = n => `${n < 0 ? "minus " : ""}${esc(c.currency)}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
    const start = c.weekStart && /^\d{4}-\d{2}-\d{2}$/.test(c.weekStart) ? c.weekStart : "";
    const daysLeft = start ? Math.max(1, 7 - Math.round((today() - dateOf(start)) / DAY)) : 7 - (now().getDay() - c.weekStartsOn + 7) % 7;
    const even = c.weeklyBudget * daysLeft / 7, off = Math.round(c.left - even);
    const a = dial.from + dial.sweep * daysLeft / 7, [x0, y0] = pt(dial.cx, dial.cy, dial.r + 22, a), [x1, y1] = pt(dial.cx, dial.cy, dial.r + 54, a), [tx, ty] = pt(dial.cx, dial.cy, dial.r + 74, a);
    const marks = `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="#F6F9FF" stroke-width="7" stroke-linecap="round"/><text x="${tx}" y="${ty + 11}" text-anchor="${Math.abs(tx - dial.cx) < 40 ? "middle" : tx < dial.cx ? "end" : "start"}">Even pace</text>`;
    const resets = fmt(new Date(today().getTime() + daysLeft * DAY + DAY / 2), { weekday: "long" });
    const cats = c.categories.slice(0, 3);
    const catHtml = cats.length
      ? cats.map((k, i) => `<div style="position:absolute;left:52px;right:52px;top:${44 + i * 130}px"><div style="display:flex;justify-content:space-between;font-size:48px;font-weight:600;margin-bottom:16px"><span>${esc(k.label)}</span><span class="num">${$$(k.left)} left</span></div>${bar(ratio(k.left, k.budget))}</div>`).join("")
      : `<div style="position:absolute;left:52px;right:52px;top:56px"><div class="k">Spent this week</div><b class="num" style="display:block;margin-top:18px;font-size:92px;font-weight:500">${$$(c.weekSpent)}</b><div class="empty-copy" style="margin-top:28px">Category budgets are not tracked yet</div></div>`;
    return { dial, marks, html: title("Cash") +
      (c.left < 0 ? core(dial, $$(-c.left), 250, `over your ${$$(c.weeklyBudget)} budget`) : core(dial, $$(c.left), 250, `left of ${$$(c.weeklyBudget)}`, off >= 0 ? `${$$(off)} ahead of pace` : `${$$(-off)} behind pace`)) +
      `<h1 class="t head" style="left:96px;top:190px;width:760px">${c.left > 0 ? `${$$(Math.floor(c.left / daysLeft))} a day until ${resets}` : `Nothing left until ${resets}`}</h1>` +
      glass(96, 470, 700, 460, catHtml) };
  } },

{ id: "wrap", tint: [255,186,158], words: ["wrap up","wrap","summary","top three","top 3","priorities"],
  build() {
    const dial = { cx: 84, cy: 556, r: 416, from: 0, sweep: 180, v: 1, w: 8 };
    const ys = [306, 556, 806], top = DATA.top3.slice(0, 3); let marks = "", html = "";
    if (!top.length) {
      html = glass(280, 360, 1360, 360, `<div class="empty-copy" style="position:absolute;inset:0;display:grid;place-items:center">Nothing urgent is on the list</div>`);
    }
    top.forEach((t, i) => { const dx = Math.sqrt(dial.r ** 2 - (ys[i] - dial.cy) ** 2), x = dial.cx + dx, L = x + 92;
      marks += `<circle cx="${x}" cy="${ys[i]}" r="52" style="fill:#F6F9FF"/><text x="${x}" y="${ys[i] + 21}" text-anchor="middle" style="fill:#131B30;font-size:60px;font-weight:650">${i + 1}</text>`;
      html += glass(L, ys[i] - 108, 1824 - L, 216, `<div style="position:absolute;left:56px;right:48px;top:38px"><div class="fit" data-fit style="font-size:76px;font-weight:600;letter-spacing:-.025em;line-height:1.1">${esc(t.title)}</div><div class="fit" style="font-size:42px;font-weight:500;color:var(--ink2);margin-top:10px">${esc(t.why)}</div></div>`); });
    return { dial, marks, html: `<h2 class="t name" style="left:${Math.round(dial.cx + Math.sqrt(dial.r ** 2 - 250 ** 2) + 92)}px">Three things that matter today</h2>` + html };
  } },

{ id: "ambient", tint: [180,206,255], words: ["clock","ambient","idle"],
  build() {
    const z = zoneNow(), h = +z.time.slice(0, 2);
    const dial = { cx: 960, cy: 400, r: 286, from: 180, sweep: 360, v: mins(z.time) / 1440, w: 14 };
    const top = DATA.top3.slice(0, 3);
    const rows = top.map((t, i) => `<div class="row" style="top:${18 + i * 108}px;height:108px"><span style="width:64px;font-size:40px;color:var(--ink2)">${i + 1}</span><span class="fit" data-fit style="flex:1;min-width:0;font-size:46px;font-weight:600">${esc(t.title)}</span><span style="font-size:32px;color:var(--ink2);margin-left:24px">${esc(t.why)}</span></div>`).join("") || `<div class="empty-copy" style="position:absolute;inset:0;display:grid;place-items:center">A quiet morning</div>`;
    return { dial, html: core(dial, clock12(h, +z.time.slice(3)), 176, ampm(h), fmt(dateOf(z.day), { weekday: "long", month: "long", day: "numeric" })) + glass(310, 760, 1300, 250, rows) };
  } }
];

const CYCLE = SCENES.filter(s => s.id !== "ambient");
const scenesEl = $("scenes"), marksEl = $("marks"), railEl = $("rail");
scenesEl.innerHTML = SCENES.map(s => `<article class="scene" id="s_${s.id}" style="--tint:rgb(${s.tint})"></article>`).join("");
marksEl.innerHTML = SCENES.map((s, i) => `<g class="marks" data-i="${i}"></g>`).join("");
railEl.innerHTML = CYCLE.map(() => "<i><u></u></i>").join("");
let current = 0, ambient = false, morningCycle = false, cycleCount = 0;

function render() {
  SCENES.forEach((s, i) => {
    const el = scenesEl.children[i];
    let out; try { out = s.build(); }
    catch (err) { console.error(`Scene "${s.id}" could not be drawn.`, err);
      out = { dial: { cx: 960, cy: 510, r: 300, from: 0, sweep: 360, v: 0, w: 6 }, html: `<div class="t core" style="left:960px;top:510px"><span>No data for this scene</span></div>` }; }
    s.dial = out.dial; el.innerHTML = out.html; marksEl.children[i].innerHTML = out.marks || "";
    el.querySelectorAll(".glass").forEach(g => { const [x, y] = (g.dataset.c || "0,0").split(",").map(Number);
      g.style.setProperty("--spec", `${Math.atan2(s.dial.cy - y, s.dial.cx - x) * 180 / Math.PI + 90}deg`); });
  });
  fit(); tickClock();
  $("sample").hidden = !(DATA.missing && DATA.missing.length);
  $("sample").textContent = DATA.missing && DATA.missing.length ? "Some sections are empty" : "";
  aim();
}
function fit() {
  document.querySelectorAll("[data-fit]").forEach(el => { el.style.fontSize = el.dataset.size || (el.dataset.size = getComputedStyle(el).fontSize);
    const max = parseFloat(el.dataset.size); let n = max; while (el.scrollWidth > el.clientWidth + 1 && n > max * .72) el.style.fontSize = (n -= 2) + "px"; });
}
function tickClock() { const z = zoneNow(), h = +z.time.slice(0, 2); $("clock").textContent = `${clock12(h, +z.time.slice(3))} ${ampm(h)}`; }
let lastMinute = zoneNow().time;
setInterval(() => { const m = zoneNow().time; if (m !== lastMinute) { lastMinute = m; render(); } }, 1000);

const KEYS = ["cx","cy","r","from","sweep","v","w","v2","two","R","G","B"];
let pose = null, fromPose, toPose, t0 = 0, MOVE = 1300;
const poseOf = s => ({ v2: 0, ...s.dial, two: s.dial.v2 == null ? 0 : 1, R: s.tint[0], G: s.tint[1], B: s.tint[2] });
function aim() { toPose = poseOf(SCENES[current]); fromPose = pose ? { ...pose } : { ...toPose, v: 0, v2: 0 }; t0 = performance.now(); }
const ease = t => 1 - Math.pow(1 - t, 4);
function drawRing(p) {
  const tint = `rgb(${p.R | 0},${p.G | 0},${p.B | 0})`, set = (id, o) => { const e = $(id); for (const k in o) e.setAttribute(k, o[k]); };
  const lens = $("lens").style; lens.left = p.cx - p.r + "px"; lens.top = p.cy - p.r + "px"; lens.width = lens.height = p.r * 2 + "px";
  const tr = p.r - 34 - 30 * p.two; let td = "";
  for (let a = 0; a < 360; a += 5) { const [x0, y0] = pt(p.cx, p.cy, tr - 6, a), [x1, y1] = pt(p.cx, p.cy, tr + 6, a); td += `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`; }
  set("ticks", { d: td });
  set("orbitA", { cx: p.cx, cy: p.cy, r: p.r + 44 }); set("orbitB", { cx: p.cx, cy: p.cy, r: Math.max(1, p.r - 54 - 30 * p.two) });
  const arc = arcPath(p.cx, p.cy, p.r, p.from, p.sweep * p.v);
  set("track", { d: arcPath(p.cx, p.cy, p.r, p.from, p.sweep), "stroke-width": p.w });
  set("glow", { d: arc, stroke: tint, "stroke-width": p.w * 1.7 }); set("arc", { d: arc, stroke: tint, "stroke-width": p.w });
  const [hx, hy] = pt(p.cx, p.cy, p.r, p.from + p.sweep * p.v), show = p.v > .004 && p.w > 10;
  set("head", { cx: hx, cy: hy, r: Math.max(0, p.w * .24), opacity: show ? 1 : 0 });
  set("track2", { d: arcPath(p.cx, p.cy, p.r - 30, p.from, p.sweep), opacity: p.two });
  set("arc2", { d: arcPath(p.cx, p.cy, p.r - 30, p.from, p.sweep * p.v2), opacity: p.two });
}

const cv = $("ambient"), cx2 = cv.getContext("2d", { alpha: false });
let dawn = 1, scale = 1, offX = 0, offY = 0;
function blob(x, y, rx, ry, rot, rgb, a) {
  cx2.save(); cx2.translate(x, y); cx2.rotate(rot); cx2.scale(rx, ry);
  const g = cx2.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(.45, `rgba(${rgb},${a * .42})`); g.addColorStop(1, `rgba(${rgb},0)`);
  cx2.fillStyle = g; cx2.fillRect(-1, -1, 2, 2); cx2.restore();
}
function drawAmbient(t, p) {
  if (!p) return;
  const s = calm ? 0 : t / 1000, c = `${p.R | 0},${p.G | 0},${p.B | 0}`;
  cx2.globalCompositeOperation = "source-over";
  const g = cx2.createLinearGradient(0, 0, 60, 180);
  g.addColorStop(0, "#060B1B"); g.addColorStop(.55, "#0B1630"); g.addColorStop(1, "#14203F");
  cx2.fillStyle = g; cx2.fillRect(0, 0, 320, 180);
  cx2.globalCompositeOperation = "lighter";
  blob(90 + 40 * Math.sin(s * .047), 52 + 16 * Math.cos(s * .061), 170, 34, -.42 + .1 * Math.sin(s * .031), "52,96,190", .42);
  blob(240 + 36 * Math.cos(s * .041), 120 + 20 * Math.sin(s * .053), 180, 30, -.36 + .12 * Math.cos(s * .037), "70,72,186", .38);
  blob(190 + 60 * Math.sin(s * .029 + 2), 76 + 26 * Math.sin(s * .043 + 1), 120, 22, -.5 + .1 * Math.sin(s * .05), "40,140,176", .26);
  blob(150 + 50 * Math.sin(s * .019), 196, 240, 62, 0, "255,142,96", .26 * dawn);
  const sw = innerWidth / 320, sh = innerHeight / 180;
  blob((offX + p.cx * scale) / sw, (offY + p.cy * scale) / sh, (p.r + 330) * scale / sw, (p.r + 330) * scale / sh, 0, c, .3 * dawn);
}

let elapsed = 0, paused = false, prev = 0, lastAmbient = 0, startAt = 0, holdUntil = 0;
let frames = 0, slowMs = 0, judged = false;
function loop(t) {
  requestAnimationFrame(loop);
  const raw = t - (prev || t), dt = Math.min(raw, 250); prev = t;
  if (holdUntil) { const k = clamp((t - startAt) / (holdUntil - startAt)); dawn = k * k * (3 - 2 * k); $("dim").style.opacity = .93 * Math.pow(1 - k, 1.7); if (k >= 1) { holdUntil = 0; $("dim").style.opacity = 0; } }
  if (toPose) { const k = calm ? 1 : clamp((t - t0) / MOVE), e = ease(k); pose = pose || {}; for (const q of KEYS) pose[q] = mix(fromPose[q], toPose[q], e); drawRing(pose); if (k >= 1) toPose = null; }
  const lite = document.documentElement.classList.contains("lite");
  if (t - lastAmbient > (toPose || holdUntil ? 30 : lite ? 120 : 48)) { lastAmbient = t; drawAmbient(t, pose); }
  if (!paused && !holdUntil && !ambient) { elapsed += dt; if (elapsed >= settings.sceneSeconds * 1000) go(current + 1); }
  if (!ambient && railEl.children[current]) railEl.children[current].firstElementChild.style.transform = `translateX(${-101 + 101 * clamp(elapsed / (settings.sceneSeconds * 1000))}%)`;
  if (!judged && t - startAt > 2500 && !document.hidden && raw < 2000) { frames++; slowMs += raw; if (slowMs > 4000) { judged = true; if (settings.glass === "auto" && frames / slowMs * 1000 < 24) document.documentElement.classList.add("lite"); } }
}
if (settings.glass === "lite" || (settings.glass === "auto" && matchMedia("(prefers-reduced-transparency: reduce)").matches)) document.documentElement.classList.add("lite");

function showScene(i) {
  current = i; elapsed = 0; ambient = SCENES[current].id === "ambient";
  [...scenesEl.children].forEach((e, j) => { e.classList.toggle("on", j === current); e.setAttribute("aria-hidden", j !== current); });
  [...marksEl.children].forEach((e, j) => e.classList.toggle("on", j === current));
  [...railEl.children].forEach((e, j) => { e.classList.toggle("on", !ambient && j === current); e.firstElementChild.style.transform = `translateX(${!ambient && j < current ? 0 : -101}%)`; });
  $("clock").style.opacity = current ? 1 : 0;
  $("rail").style.opacity = ambient ? 0 : 1;
  aim();
}
function go(i) {
  if (ambient && i !== current) { morningCycle = false; }
  if (morningCycle && !ambient && i >= CYCLE.length) { cycleCount++; showScene(SCENES.findIndex(s => s.id === "ambient")); setPaused(true); return; }
  const n = CYCLE.length;
  const next = ((i % n) + n) % n;
  if (morningCycle && next === 0 && current === n - 1) { showScene(SCENES.findIndex(s => s.id === "ambient")); setPaused(true); return; }
  showScene(next);
}
function setPaused(v) { paused = v; document.body.classList.toggle("paused", v); }
function runMorning() { if (calm) { dawn = 1; } else { startAt = performance.now(); holdUntil = startAt + Math.max(.1, settings.morningSeconds) * 1000; dawn = 0; $("dim").style.opacity = .93; } morningCycle = true; showScene(0); }
function fullscreen() { document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.().catch(() => {}); }

const CODES = { 37: "ArrowLeft", 38: "ArrowUp", 39: "ArrowRight", 40: "ArrowDown", 13: "Enter", 32: " ", 19: "MediaPause", 413: "MediaPause", 415: "MediaPlay", 10252: "MediaPlayPause", 417: "ArrowRight", 412: "ArrowLeft" };
addEventListener("keydown", e => {
  if (locked || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key && e.key !== "Unidentified" ? e.key : CODES[e.keyCode];
  if (k === "Enter" && e.target.closest?.("button")) return;
  let used = true;
  if (/^Numpad[1-9]$/.test(e.code) && !/^[1-9]$/.test(k)) showScene(Math.min(+e.code.slice(-1), CYCLE.length) - 1);
  else if (k === "ArrowRight" || k === "ArrowDown" || k === "MediaTrackNext" || k === "MediaFastForward") { if (ambient) showScene(0); else go(current + 1); }
  else if (k === "ArrowLeft" || k === "ArrowUp" || k === "MediaTrackPrevious" || k === "MediaRewind") { if (ambient) showScene(CYCLE.length - 1); else go(current - 1); }
  else if (k === " " || k === "Spacebar" || k === "Enter" || k === "MediaPlayPause") { if (!e.repeat) setPaused(!paused); }
  else if (k === "MediaPause" || k === "MediaStop") setPaused(true);
  else if (k === "MediaPlay") setPaused(false);
  else if (/^[1-9]$/.test(k)) { if (+k <= CYCLE.length) showScene(+k - 1); }
  else if (/^f$/i.test(k)) fullscreen();
  else if (/^m$/i.test(k)) { setPaused(false); runMorning(); }
  else if (/^v$/i.test(k)) { if (!e.repeat) Voice.toggle(); }
  else used = false;
  if (used) e.preventDefault();
});
let idle; const wake = () => { document.body.classList.remove("idle"); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add("idle"), 2500); };
addEventListener("mousemove", wake); wake();

const NUM = { one: 1, two: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8 };
function command(text) {
  const s = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim()} `, count = s.trim().split(" ").length;
  const has = w => s.includes(` ${w} `);
  const asked = /^ (please |hey )?(show|open|go to|jump to|switch to|scene|take me to) /.test(s);
  if (count > (asked ? 7 : 3)) return null;
  for (const sc of CYCLE) for (const w of sc.words) if (has(w)) return () => showScene(CYCLE.indexOf(sc));
  if (asked && has("continue")) return () => showScene(3);
  if (has("next") || has("forward") || has("skip")) return () => go(ambient ? 0 : current + 1);
  if (has("previous") || has("back") || has("go back")) return () => go(ambient ? CYCLE.length - 1 : current - 1);
  if (has("pause") || has("stop") || has("hold") || has("wait")) return () => setPaused(true);
  if (has("play") || has("resume") || has("continue")) return () => setPaused(false);
  if (asked) { const m = s.match(/ (?:scene|number|show) (?:number )?([a-z]+|\d) /), n = m && (NUM[m[1]] || +m[1]); if (n >= 1 && n <= CYCLE.length) return () => showScene(n - 1); }
  return null;
}
const Voice = (() => {
  const API = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $("mic"), label = $("heard");
  let rec = null, want = false, quick = 0, began = 0, hide;
  if (!API) return { toggle() {} };
  mic.style.display = "flex";
  const say = (s, ms) => { label.textContent = s; clearTimeout(hide); if (ms) hide = setTimeout(() => label.textContent = want ? "" : "Press V", ms); };
  const state = s => mic.dataset.state = s;
  function off(gone) { want = false; state("off"); say("Press V"); try { rec?.abort(); } catch {} rec = null; if (gone) mic.style.display = "none"; }
  function listen() {
    if (!want) return;
    const r = rec = new API(); r.lang = "en-US"; r.continuous = true; r.interimResults = false; r.maxAlternatives = 4;
    r.onstart = () => { began = Date.now(); state("on"); };
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) { if (!e.results[i].isFinal) continue;
      for (const alt of e.results[i]) { const run = command(alt.transcript); if (run) { run(); say(alt.transcript.trim().slice(0, 18), 2000); break; } } } };
    r.onerror = e => { if (["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"].includes(e.error)) off(true); };
    r.onend = () => { if (!want || rec !== r) return; quick = Date.now() - began < 1500 ? quick + 1 : 0; if (quick > 4) return off(true); setTimeout(listen, 300 + quick * 700); };
    try { r.start(); } catch { off(true); }
  }
  const toggle = () => { if (mic.style.display === "none") return; if (want) return off(); want = true; quick = 0; say("Listening", 2200); listen(); };
  mic.addEventListener("click", () => { toggle(); mic.blur(); });
  return { toggle };
})();

function resize() { scale = Math.min(innerWidth / 1920, innerHeight / 1080); offX = (innerWidth - 1920 * scale) / 2; offY = (innerHeight - 1080 * scale) / 2;
  $("stage").style.cssText = `left:${offX}px;top:${offY}px;transform:scale(${scale})`; }
addEventListener("resize", resize); resize();

{ const n = document.createElement("canvas"); n.width = n.height = 192; const c = n.getContext("2d"), d = c.createImageData(192, 192);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 8; }
  c.putImageData(d, 0, 0); document.documentElement.style.setProperty("--noise", `url(${n.toDataURL()})`); }

const stayAwake = () => { if (!document.hidden) navigator.wakeLock?.request("screen").catch(() => {}); };
document.addEventListener("visibilitychange", () => { prev = 0; stayAwake(); if (document.visibilityState === "visible") loadAll(); }); stayAwake();

async function getJSON(path) {
  const r = await fetch(path, { cache: "no-store", credentials: "include" });
  if (r.status === 401) { const err = new Error("locked"); err.locked = true; throw err; }
  if (!r.ok) return null;
  return r.json();
}
async function loadWeather() {
  try {
    const u = "https://api.open-meteo.com/v1/forecast?latitude=43.6121&longitude=-116.3915&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&timezone=America%2FBoise&forecast_days=1";
    return TvData.weatherFrom(await (await fetch(u)).json());
  } catch { return null; }
}
function showLock() {
  locked = true; $("lock").hidden = false;
  $("lockgo").onclick = async () => {
    $("lockmsg").textContent = "Waiting for the passkey…";
    try {
      const opt = await fetch("api/passkey/login-options", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: "{}" });
      const o = await opt.json();
      const resp = await SimpleWebAuthnBrowser.startAuthentication({ optionsJSON: o });
      const ver = await fetch("api/passkey/login-verify", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ response: resp }) });
      if (!ver.ok) throw 0;
      locked = false; $("lock").hidden = true; loadAll();
    } catch { $("lockmsg").textContent = "Could not unlock. Use the same passkey as Life HUD."; }
  };
}
async function loadAll() {
  const today = zoneNow().day;
  const missing = [];
  let session = null;
  try { session = await (await fetch("api/session", { cache: "no-store", credentials: "include" })).json(); apiPresent = session && typeof session.session === "boolean"; }
  catch { apiPresent = false; }
  if (apiPresent && !session.session) { showLock(); return; }
  locked = false; $("lock").hidden = true;
  const weatherP = loadWeather();
  let missions = [], money = null, health = null, biometrics = null, occasions = [];
  if (apiPresent) {
    try {
      const raw = await getJSON("api/missions");
      missions = raw && Array.isArray(raw.missions) ? raw.missions.filter((m) => m && typeof m.title === "string" && m.title.trim()).map((m) => ({ title: m.title, due: m.due || "", done: m.done === true, overdue: m.overdue === true && m.done !== true, pin: m.pin || "", cat: m.cat || "", note: m.note || "", place: m.place || "", agent: m.agent || null })) : [];
      if (!raw) missing.push("missions");
    } catch (e) { if (e.locked) { showLock(); return; } missing.push("missions"); }
    try { money = cleanMoney(await getJSON("api/money")); if (!money) missing.push("money"); } catch (e) { if (e.locked) { showLock(); return; } missing.push("money"); }
    try { health = await getJSON("api/health?day=" + today); if (!health) missing.push("health"); } catch (e) { if (e.locked) { showLock(); return; } missing.push("health"); }
    try { biometrics = await getJSON("api/health?route=biometrics"); if (!biometrics) missing.push("biometrics"); } catch (e) { if (e.locked) { showLock(); return; } missing.push("biometrics"); }
    try { const o = await getJSON("api/missions?route=occasions"); occasions = o && Array.isArray(o.events) ? o.events : []; if (!occasions.length) missing.push("calendar"); } catch { missing.push("calendar"); }
  } else {
    missing.push("missions", "money", "health", "calendar");
  }
  const weather = await weatherP;
  if (!weather) missing.push("weather");
  DATA = TvData.build({ missions, money, health, biometrics, occasions, weather, missing, lib: { hWeek, hWeekNeed } }, today);
  render();
}

render(); document.fonts?.ready.then(fit);
startAt = performance.now();
if (params.get("scene") === "ambient") showScene(SCENES.findIndex(s => s.id === "ambient"));
else if (settings.morningMode && params.get("dawn") !== "0") runMorning();
else showScene(clamp((+params.get("scene") || 1) - 1, 0, CYCLE.length - 1) | 0);
requestAnimationFrame(loop);
if (settings.voiceOnLoad) Voice.toggle();
loadAll();
setInterval(() => { if (document.visibilityState === "visible" && !locked) loadAll(); }, 10 * 60 * 1000);

window.Dashboard = { update(d) { Object.assign(DATA, d); render(); }, go: n => showScene(n - 1), pause: () => setPaused(true), play: () => setPaused(false), morning: runMorning, command: t => { const run = command(t); run?.(); return !!run; }, get scene() { return SCENES[current].id; }, get paused() { return paused; }, reload: loadAll };
})();
