/* Maps Life HUD feeds onto the morning dashboard. No sample values. */
(function (root) {
  const CLASS_CODES = ["ACCT 206", "ECON 201", "SCM 301", "MATH 160", "ENGL 102"];
  const CLASS_START = "2027-01-11";
  const SB5_DEADLINE = "2027-01-31";
  const SB5_START = "2027-01-01";
  const KIND = { work: "Work", campus: "Campus", dinner: "Dinner", game: "Game", casual: "Casual", travel: "Travel", formal: "Formal", active: "Active", studio: "Studio" };
  const WMO = {
    0: ["Clear", "sun"], 1: ["Mostly clear", "sun"], 2: ["Partly cloudy", "partly"], 3: ["Overcast", "cloud"],
    45: ["Fog", "fog"], 48: ["Fog", "fog"],
    51: ["Drizzle", "rain"], 53: ["Drizzle", "rain"], 55: ["Drizzle", "rain"],
    61: ["Rain", "rain"], 63: ["Rain", "rain"], 65: ["Rain", "rain"],
    71: ["Snow", "snow"], 73: ["Snow", "snow"], 75: ["Snow", "snow"], 77: ["Snow", "snow"],
    80: ["Rain showers", "rain"], 81: ["Rain showers", "rain"], 82: ["Rain showers", "rain"],
    85: ["Snow showers", "snow"], 86: ["Snow showers", "snow"],
    95: ["Thunderstorm", "rain"], 96: ["Thunderstorm", "rain"], 99: ["Thunderstorm", "rain"]
  };

  const textOf = (m) => [m && m.title, m && m.note, m && m.place, m && m.agent && m.agent.name].filter(Boolean).join(" ");
  const has = (m, re) => re.test(textOf(m));
  const classCode = (m) => CLASS_CODES.find((c) => textOf(m).toUpperCase().includes(c)) || "";
  const isSchool = (m) => m && (m.cat === "school" || m.pin === "School" || classCode(m));
  const isSb5 = (m) => has(m, /\bsb5\b/i);
  const isContio = (m) => has(m, /\bcontio\b/i) || (m && m.place && /contio/i.test(m.place));
  const tagOf = (m) => isSb5(m) ? "SB5" : isContio(m) ? "Contio" : isSchool(m) ? "School" : m && m.cat === "health" ? "Health" : m && m.cat === "money" ? "Cash" : "Life";

  function dueDay(due, today) {
    if (typeof due !== "string" || !due.trim()) return "";
    if (/^\d{4}-\d{2}-\d{2}/.test(due)) return due.slice(0, 10);
    if (/overdue|today/i.test(due)) return today;
    if (/tomorrow/i.test(due)) return addDay(today, 1);
    return "";
  }
  function addDay(day, n) {
    const [y, m, d] = day.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  }
  function parseDueTime(due) {
    const m = typeof due === "string" && due.match(/\b(\d{1,2}):(\d{2})\s*(AM|PM)?\b/i);
    if (!m) return "";
    let h = +m[1], min = m[2];
    const ap = (m[3] || "").toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    if (h > 23) return "";
    return String(h).padStart(2, "0") + ":" + min;
  }
  function hoursBetween(a, b) {
    const ms = Date.parse(b) - Date.parse(a);
    return Number.isFinite(ms) && ms > 0 ? ms / 36e5 : null;
  }
  function weatherFrom(j) {
    if (!j || !j.current || !j.daily) return null;
    const code = j.current.weather_code ?? j.daily.weather_code?.[0];
    const pair = WMO[code] || ["Weather", "cloud"];
    const temp = j.current.temperature_2m, high = j.daily.temperature_2m_max?.[0], low = j.daily.temperature_2m_min?.[0];
    if (![temp, high, low].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    return { temp, high, low, condition: pair[0], icon: pair[1] };
  }

  function eventsFrom(occasions, missions, today) {
    const rows = [];
    for (const e of Array.isArray(occasions) ? occasions : []) {
      if (!e || e.day !== today || typeof e.time !== "string") continue;
      rows.push({ start: e.time, end: "", title: KIND[e.kind] || "Event", source: "calendar" });
    }
    for (const m of Array.isArray(missions) ? missions : []) {
      const t = parseDueTime(m.due);
      if (!t || m.done) continue;
      const day = dueDay(m.due, today);
      if (day && day !== today) continue;
      if (!day && !/today|overdue|\d{1,2}:\d{2}/i.test(m.due || "")) continue;
      rows.push({ start: t, end: "", title: m.title, source: "mission" });
    }
    rows.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
    const seen = new Set(), out = [];
    for (const e of rows) {
      const k = e.start + "|" + e.title;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(e);
    }
    return out;
  }

  function schoolFrom(missions, today) {
    const list = Array.isArray(missions) ? missions : [];
    return CLASS_CODES.map((code) => {
      const mine = list.filter((m) => classCode(m) === code || (isSchool(m) && textOf(m).toUpperCase().includes(code.replace(" ", ""))));
      const open = mine.filter((m) => !m.done).map((m) => ({ title: m.title, due: dueDay(m.due, today) || m.due || "", overdue: !!m.overdue }));
      open.sort((a, b) => String(a.due).localeCompare(String(b.due)));
      return { code, done: mine.filter((m) => m.done).length, total: mine.length, tasks: open };
    });
  }

  function topFrom(missions, today) {
    const open = (Array.isArray(missions) ? missions : []).filter((m) => m && !m.done);
    const rank = (m) => (m.overdue ? 0 : dueDay(m.due, today) === today ? 1 : isSb5(m) ? 2 : isSchool(m) ? 3 : isContio(m) ? 4 : 5);
    return open.slice().sort((a, b) => rank(a) - rank(b)).slice(0, 3).map((m) => ({
      title: m.title,
      why: m.overdue ? "Overdue" : dueDay(m.due, today) === today ? "Due today" : m.due ? m.due : tagOf(m)
    }));
  }

  function fitnessFrom(health, bio, today, h) {
    const st = health && typeof health === "object" ? health : null;
    const days = st && st.oura && Array.isArray(st.oura.days) ? st.oura.days : [];
    const todayRow = days.find((d) => d && d.day === today) || [...days].reverse().find((d) => d && (d.readiness != null || d.sleep != null)) || null;
    const weigh = Array.isArray(bio && bio.weighIns) ? bio.weighIns.filter((w) => w && typeof w.weight_lb === "number") : [];
    const history = weigh.map((w) => w.weight_lb);
    const week = st && h && h.hWeek ? h.hWeek(st) : { strength: 0, cardio: 0 };
    const need = st && h && h.hWeekNeed ? h.hWeekNeed(st, st.weekStart) : { strengthNeed: 0, cardioNeed: 0 };
    const goal = (need.strengthNeed || 0) + (need.cardioNeed || 0);
    const done = (week.strength || 0) + (week.cardio || 0);
    const loggedToday = st && Array.isArray(st.log) ? st.log.filter((e) => e.day === today && (e.type === "strength" || e.type === "cardio")) : [];
    const sleepHours = todayRow && todayRow.bedtimeStart && todayRow.bedtimeEnd ? hoursBetween(todayRow.bedtimeStart, todayRow.bedtimeEnd) : null;
    return {
      live: !!(st || weigh.length || (bio && bio.entries && bio.entries.length)),
      workout: {
        title: loggedToday.length ? (loggedToday.some((e) => e.type === "cardio") && !loggedToday.some((e) => e.type === "strength") ? "Cardio" : "Strength") : "",
        time: "",
        doneThisWeek: done,
        goalPerWeek: goal,
        loggedToday: loggedToday.length > 0
      },
      weight: history.length ? { unit: "lb", history, latest: history.at(-1) } : null,
      sleep: todayRow && todayRow.sleep != null ? { score: todayRow.sleep, hours: sleepHours } : sleepHours != null ? { score: null, hours: sleepHours } : null,
      readiness: todayRow && typeof todayRow.readiness === "number" ? todayRow.readiness : null
    };
  }

  function cashFrom(money) {
    if (!money || typeof money.weekBudget !== "number" || typeof money.weekSpent !== "number") return null;
    const left = typeof money.weekLeft === "number" ? money.weekLeft : money.weekBudget - money.weekSpent;
    return {
      currency: "$",
      weeklyBudget: money.weekBudget,
      left,
      weekSpent: money.weekSpent,
      weekStart: money.weekStart || "",
      weekStartsOn: 1,
      categories: []
    };
  }

  function build(feeds, today) {
    const missions = Array.isArray(feeds.missions) ? feeds.missions : [];
    const sb5Items = missions.filter(isSb5);
    const contioItems = missions.filter(isContio);
    const open = (list) => list.filter((m) => !m.done);
    return {
      isSample: false,
      locked: !!feeds.locked,
      missing: feeds.missing || [],
      person: { name: "Sam" },
      weather: feeds.weather || null,
      events: eventsFrom(feeds.occasions, missions, today),
      todos: missions.map((m) => ({ title: m.title, tag: tagOf(m), done: !!m.done, due: m.due || "", overdue: !!m.overdue })),
      sb5: {
        goal: "First client by January 31",
        start: SB5_START,
        deadline: SB5_DEADLINE,
        pipeline: null,
        items: sb5Items,
        nextMove: open(sb5Items)[0] ? open(sb5Items)[0].title : "",
        hours: null
      },
      contio: {
        week: null,
        stages: [],
        posts: [],
        items: contioItems,
        role: "Head of Media"
      },
      school: {
        start: CLASS_START,
        classes: schoolFrom(missions, today),
        started: today >= CLASS_START
      },
      fitness: fitnessFrom(feeds.health, feeds.biometrics, today, feeds.lib),
      cash: cashFrom(feeds.money),
      top3: topFrom(missions, today)
    };
  }

  const api = { CLASS_CODES, CLASS_START, SB5_DEADLINE, weatherFrom, eventsFrom, schoolFrom, cashFrom, fitnessFrom, build, dueDay, parseDueTime, isSb5, isContio, isSchool };
  if (typeof module !== "undefined") module.exports = api;
  else Object.assign(root, { TvData: api });
})(typeof window !== "undefined" ? window : globalThis);
