// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
// All times from the feed and from Codex are instants. Only the view uses local days.
export const HOUR = 3600000, DAY = 24 * HOUR;
const formatters = new Map();
export function parts(ms, zone) {
  if (!formatters.has(zone)) {
    formatters.set(zone, new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }));
  }
  return formatters.get(zone).format(ms).replace(" ", "T");
}
export function localTime(value, zone) {
  // Reverse a datetime-local field without using the device's timezone.
  const utc = Date.parse(value + ":00Z");
  if (!Number.isFinite(utc)) return NaN;
  let ms = utc;
  for (let i = 0; i < 3; i++) ms += utc - Date.parse(parts(ms, zone) + ":00Z");
  return parts(ms, zone) === value ? ms : NaN;
}
export function day(ms, zone) { return parts(ms, zone).slice(0, 10); }
export function plus(date, n) {
  return new Date(Date.parse(date) + DAY * n).toISOString().slice(0, 10);
}

function compatible(a, b) {
  return !a.plan || !b.plan || a.plan === b.plan;
}
export function forecast(posts, now, zone) {
  const events = posts.flatMap(post => post.events.map(event => ({
    ...event, post, time: event.at ? Date.parse(event.at) : null,
    reported: Date.parse(post.published)
  }))).filter(e=>e.reported<=now && (e.kind!=="done" || (e.time ?? e.reported)<=now))
    .sort((a, b) => b.reported - a.reported);
  const days = new Map();
  const today = day(now, zone);
  const add = (event) => {
    const key = day(event.time, zone);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(event);
  };
  const deadlines = [], closed = new Set(), windows = [];
  // An announcement can precede the actual refill by hours.
  const occurred = e => e.kind==="done" ? e.time ?? e.reported : e.reported;
  for (const e of [...events].reverse().sort((a,b)=>occurred(a)-occurred(b))) {
    if (e.kind === "announced" && e.time) {
      // A newer announcement may correct an earlier deadline.
      for (const prev of deadlines) {
        if (compatible(prev, e) && Math.abs(e.time - prev.time) < 6 * HOUR) closed.add(prev);
      }
      deadlines.push(e);
    } else if (e.kind === "done" || e.kind === "cancelled") {
      const match = deadlines.findLast(d => !closed.has(d) && compatible(e, d) &&
        d.reported < occurred(e) && d.time > occurred(e) - 24 * HOUR &&
        (e.kind === "cancelled" || d.time < occurred(e) + 10 * HOUR));
      if (match) closed.add(match);
      add({...e, time: e.kind === "cancelled" && match ? match.time : e.time ?? e.reported});
    } else if (e.kind === "hint" && e.time) add(e);
    else if (["announced","hint"].includes(e.kind) && e.window) windows.push(e);
  }
  for (const e of windows) {
    const [start, end] = e.window.map(v => Date.parse(v));
    const inside = time => time>=start && time<end;
    const resolved = events.some(other=>other!==e && compatible(e,other) && (
      (other.kind==="done" && inside(occurred(other)) && occurred(other)>=e.reported) ||
      (other.reported>=e.reported && (other.kind==="cancelled" ||
        (other.kind==="announced" && inside(other.time))))));
    if (!(start<end && end>now) || resolved) {
      closed.add(e);
      continue;
    }
    // Both local dates refer to one Pacific day. Neither endpoint is a deadline.
    const from = Math.max(start,now);
    add({...e,time:from});
    if (day(from,zone)!==day(end-1,zone)) add({...e,time:end-1});
  }
  const visible = deadlines.filter(d => !closed.has(d)).sort((a,b) => a.time - b.time);
  for (const d of visible) add(d.time <= now ? {...d, kind: "elapsed"} : d);
  const next = visible.find(d => d.time > now);
  const recent = events.find(e => e.reported <= now && e.kind === "hint" && now - e.reported < 4 * DAY);
  // Extrapolate at most one day from an explicit multi-day proposal.
  // Never attach an hour, probability or timer to this inference.
  if (next && (recent?.series || recent?.post.id === "2136713824992731588") &&
      new Set(events.filter(e => e.kind === "done" && e.reported <= now && now - e.reported < 3 * DAY)
        .map(e => day(e.reported, "America/Los_Angeles"))).size >= 2 &&
      next.time - now < 2 * DAY && !days.has(day(next.time + DAY, zone))) {
    add({...recent, time: next.time + DAY, summary: "Два сброса уже прошли. Тибо предложил продолжить серию. Если она продлится ещё день, возможен и этот сброс. Прямого анонса нет."});
  }
  const rank = e => e.kind==="announced" && e.window ? 2 :
    ({announced:0, done:1, elapsed:3, cancelled:4, hint:5})[e.kind];
  for (const list of days.values()) list.sort((a,b) => rank(a)-rank(b) || a.time-b.time);
  const reset = events.filter(e=>e.kind==="done" && !e.plan).sort((a,b)=>occurred(b)-occurred(a))[0];
  const latest = events.find(e => !closed.has(e) && ["done","cancelled","hint","announced"].includes(e.kind));
  // Keep the gauge independent of calendar projections and expired hints.
  const signals = events.filter(e => !closed.has(e) && (e.kind !== "hint" ||
    e.time > now || Date.parse(e.window?.[1]) > now));
  return {today, days, signals, next, reset, latest: latest && now - latest.reported < DAY ? latest : null};
}

export function mainTimer({next, reset}, timers, now) {
  const week = timers.find(t => t.key === "week");
  if (next && (!week || week.estimated || next.time <= week.time)) return next;
  if (week) return week;
  // Only one approximate cycle after a general reset. Never save it as an account limit.
  if (reset) {
    const time = (reset.time ?? reset.reported) + 7 * DAY;
    if (time > now) return {key:"week", time, estimated:true, publicEstimate:true};
  }
  return null;
}

export function personal(settings, now, reset) {
  const result = [];
  if (settings.week) {
    const start = reset?.time ?? reset?.reported;
    // Legacy imports have no sync timestamp. Allow for staggered delivery of
    // the same reset before discarding an already-current personal deadline.
    const previousCycle = settings.weekSynced ? settings.weekSynced < start :
      settings.week - 7*DAY + HOUR < start;
    const outdated = reset?.kind==="done" && !reset.plan && start<=now &&
      start+7*DAY>settings.week && previousCycle;
    // An obsolete timer must not trigger the fullscreen countdown or repeat.
    // mainTimer supplies the single public estimate when this week is omitted.
    if (!outdated) {
      let time = settings.week;
      const estimated = time <= now;
      if (estimated) time += (1 + Math.floor((now - time) / (7 * DAY))) * 7 * DAY;
      result.push({time, estimated, label: "Еженедельный сброс", key: "week"});
    }
  }
  if (settings.short > now) result.push({time:settings.short, label:"Пятичасовой сброс", key:"short"});
  return result.sort((a,b) => a.time - b.time);
}
