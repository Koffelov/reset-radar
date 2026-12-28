// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import test from "node:test";
import assert from "node:assert/strict";
import {timeLeft, imminent} from "../web/countdown.mjs";
import { DAY, HOUR, day, forecast, localTime, parts, personal, plus, mainTimer } from "../web/forecast.mjs";
import {drawTime} from "../web/timer.mjs";

const now = Date.parse("2026-12-27T02:39:00Z");
const deadline = Date.parse("2026-12-28T00:00:00Z");

test("countdown starts exactly ten seconds before the deadline, including late arrivals", () => {
  const item={kind:"announced",time:deadline};
  assert.equal(imminent(deadline-10001,item,[]),null);
  for (const [delta,value] of [[10000,10],[9001,10],[9000,9],[2610,3],[10,1]]) {
    assert.deepEqual(imminent(deadline-delta,item,[]),{time:deadline,type:"public"});
    assert.equal(timeLeft(deadline,deadline-delta),value);
  }
  assert.equal(imminent(deadline,item,[]),null);
  assert.equal(timeLeft(deadline,deadline+1500),0);
});

test("uncertain or cancelled events and dismissed timers never reopen", () => {
  const time=now+2000;
  for (const kind of ["done","hint","cancelled","elapsed"]) {
    assert.equal(imminent(now,{kind,time},[{key:"week",time,estimated:true}]),null);
  }
  assert.equal(imminent(now,{kind:"announced",time},[{key:"short",time}],new Set([time])),null);
});

test("exact personal deadlines run without public data, and coincident dates share a timer", () => {
  const time=now+7000;
  const week={key:"week",time,estimated:false};
  const short={key:"short",time:now+3000};
  assert.deepEqual(imminent(now,null,[week]),{time,type:"week"});
  assert.deepEqual(imminent(now,null,[week,short]),{time:short.time,type:"short"});
  assert.deepEqual(imminent(now,{kind:"announced",time},[week]),{time,type:"multiple"});
  assert.equal(imminent(time+1,null,[week,short]),null);
});
const pacific = "America/Los_Angeles", east = "Asia/Vladivostok";
const iso = t => new Date(t).toISOString();
const event = (kind, at = null, plan = "") => ({kind, at: at === null ? null : iso(at), plan});
const post = (id, t, ...events) => ({id, author: "thsottiaux", published: iso(t), events});
const selected = (list, time = now, zone = "UTC") => forecast(list, time, zone);

// Model two announcements and their confirmations without relying on a live, rolling feed.
const announcements = [
  post("2136995950824673692", Date.parse("2026-12-27T01:21:52Z"),
    event("done", null, "Plus"), event("announced", deadline)),
  post("2136595292728484104", Date.parse("2026-12-25T22:49:48Z"),
    event("done"), event("announced", deadline - DAY)),
];
const series = post("2136713824992731588", Date.parse("2026-12-26T06:40:48Z"), event("hint"));

test("the same California deadline moves to the correct day and hour for each viewer", () => {
  for (const [zone, today, expected] of [
    [pacific, "2026-12-26", "2026-12-27T16:00"],
    [east, "2026-12-27", "2026-12-28T10:00"],
    ["Europe/Moscow", "2026-12-27", "2026-12-28T03:00"],
    ["Asia/Kathmandu", "2026-12-27", "2026-12-28T05:45"],
    ["UTC", "2026-12-27", "2026-12-28T00:00"],
  ]) {
    const result = selected(announcements, now, zone);
    assert.equal(result.today, today);
    assert.equal(parts(result.next.time, zone), expected);
    assert.equal(localTime(expected, zone), deadline);
    assert.equal(result.days.get(plus(today, 1))[0].kind, "announced");
    assert.equal(result.days.get(today)[0].plan, "Plus");
  }
});

test("calendar dates cross leap days, year boundaries and Pacific daylight saving", () => {
  assert.equal(plus("2028-02-28", 1), "2028-02-29");
  assert.equal(plus("2027-01-01", -1), "2026-12-31");
  const midnight = value => localTime(value + "T00:00", pacific);
  assert.equal(midnight("2026-03-09") - midnight("2026-03-08"), 23 * HOUR);
  assert.equal(midnight("2026-11-02") - midnight("2026-11-01"), 25 * HOUR);
  assert.ok(Number.isNaN(localTime("2026-03-08T02:30", pacific)));
  assert.ok(Number.isNaN(localTime("2026-02-29T12:00", "UTC")));
  assert.ok(Number.isNaN(localTime("", east)));
});

test("five-hour personal window disappears exactly at its deadline and never repeats", () => {
  const settings = {short: now + 5 * HOUR};
  assert.deepEqual(personal({}, now), []);
  assert.equal(personal(settings, settings.short - 1)[0].time, settings.short);
  assert.deepEqual(personal(settings, settings.short), []);
  assert.deepEqual(personal(settings, settings.short + 10 * HOUR), []);
});

test("weekly timer only becomes an estimate after reaching the entered time", () => {
  const settings = {week: now, short: now + 2 * HOUR};
  const before = personal(settings, now - 1);
  assert.deepEqual(before.map(x => x.key), ["week", "short"]);
  assert.equal(before[0].estimated, false);
  const after = personal(settings, now);
  assert.deepEqual(after.map(x => x.key), ["short", "week"]);
  assert.equal(after[1].estimated, true);
  assert.equal(after[1].time, now + 7 * DAY);
  for (const offset of [7 * DAY, 13 * DAY, 14 * DAY - 1]) {
    assert.equal(personal(settings, now + offset)[0].time, now + 14 * DAY);
  }
  assert.equal(personal(settings, now + 14 * DAY)[0].time, now + 21 * DAY);
  assert.equal(settings.week, now);
});

test("the public deadline gives way to the weekly timer immediately", () => {
  assert.equal(selected(announcements, deadline - 1).next.kind, "announced");
  const elapsed = selected(announcements, deadline);
  assert.equal(elapsed.next, undefined);
  const timers = personal({week:deadline + 4*DAY}, deadline);
  assert.equal(mainTimer(elapsed,timers,deadline),timers[0]);
  assert.equal(elapsed.days.get("2026-12-28")[0].kind, "elapsed");
  const confirmed = selected([...announcements, post("done", deadline + HOUR, event("done"))], deadline + HOUR);
  assert.deepEqual(confirmed.days.get("2026-12-28").map(e => e.kind), ["done"]);
});

test("a general reset provides one approximate week based on the event, never a private date", () => {
  const at = deadline + HOUR;
  const model = selected([post("general", at, event("done",deadline))], at);
  const target = mainTimer(model, [], at);
  assert.equal(target.time, deadline + 7*DAY);
  assert.equal(parts(target.time,east),"2027-01-04T10:00");
  assert.equal(target.estimated,true);
  assert.equal(imminent(target.time-3000,model.next,[]),null);
  assert.equal(mainTimer(model,[],target.time),null);
  const week = personal({week:at+6*DAY},at);
  assert.equal(mainTimer(model,week,at),week[0]);
  for (const e of [event("done",deadline,"Plus"),event("announced",deadline),event("hint")]) {
    assert.equal(mainTimer(selected([post("other",at,e)],at),[],at),null);
  }
});

test("an earlier announcement takes the main timer without erasing the weekly deadline", () => {
  const model = selected(announcements);
  const week = personal({week:deadline + DAY}, now);
  assert.equal(mainTimer(model,week,now),model.next);
  assert.equal(week[0].time,deadline + DAY);
  const earlier = personal({week:deadline - HOUR}, now);
  assert.equal(mainTimer(model,earlier,now),earlier[0]);
});

test("weekly digits split days and hours, short countdowns still show total hours", () => {
  const nodes=Array.from({length:4},()=>({dataset:{},nextElementSibling:{}}));
  const container={querySelectorAll:()=>nodes};
  drawTime(container,7*86400-1);
  assert.deepEqual(nodes.map(n=>n.textContent),["06","23","59","59"]);
  assert.deepEqual(nodes.map(n=>n.nextElementSibling.textContent),["дней","часа","минут","секунд"]);
  drawTime(container,86400);
  assert.equal(nodes[0].nextElementSibling.textContent,"день");
  drawTime(container,2*86400);
  assert.equal(nodes[0].nextElementSibling.textContent,"дня");
  nodes.shift();
  drawTime(container,2*86400);
  assert.equal(nodes[0].textContent,"48");
});

test("a correction supersedes the earlier announcement and cancellation removes the timer", () => {
  const changed = [
    post("correction", now - HOUR, event("announced", deadline + HOUR)),
    post("first", now - 2 * HOUR, event("announced", deadline)),
  ];
  assert.equal(selected(changed).next.time, deadline + HOUR);
  const cancelled = selected([...changed, post("cancel", now, event("cancelled"))]);
  assert.equal(cancelled.next, undefined);
  assert.deepEqual(cancelled.days.get(day(deadline, "UTC")).map(e => e.kind), ["cancelled"]);
});

test("cancelling one plan leaves the other plan's deadline intact", () => {
  const result = selected([
    post("plus", now - 2 * HOUR, event("announced", deadline, "Plus")),
    post("pro", now - HOUR, event("announced", deadline, "Pro")),
    post("cancel", now, event("cancelled", null, "Plus")),
  ]);
  assert.equal(result.next.plan, "Pro");
  assert.deepEqual(result.days.get("2026-12-28").map(e => e.kind), ["announced", "cancelled"]);
});

test("a historical hint supplies at most one speculative day and no additional timer", () => {
  const result = selected([...announcements, series]);
  assert.equal(result.next.time, deadline);
  const [hint] = result.days.get("2026-12-29");
  assert.equal(hint.kind, "hint");
  assert.equal(hint.at, null);
  assert.equal(result.days.has("2026-12-30"), false);
  assert.equal(selected(announcements).days.has("2026-12-29"), false);
  assert.equal(selected([...announcements, series], deadline).days.has("2026-12-29"), false);
});

test("future posts and multiple reports of one day's reset cannot create a series", () => {
  const posts = [announcements[0], series];
  for (const extra of [
    post("future", now + DAY, event("done")),
    post("same-california-day", now - 4 * HOUR, event("done")),
    post("expired", now - 3 * DAY, event("done")),
  ]) {
    const result = selected([...posts, extra]);
    assert.equal(result.next.time, deadline);
    assert.equal(result.days.has("2026-12-29"), false, extra.id);
  }
});

test("no posts, distant future posts and expired hints never start a countdown", () => {
  const result = selected([
    post("old", now - DAY, event("hint")),
    post("future", now + DAY, event("announced", now + 2 * DAY)),
  ]);
  assert.deepEqual(result, selected([]));
  assert.equal(result.days.size, 0);
  assert.equal(result.latest, null);
  assert.equal(result.next, undefined);
});

test("a day-only signal can cross midnight but never starts a countdown", () => {
  const window = ["2026-12-27T08:00:00Z", "2026-12-28T08:00:00Z"];
  const hints = [post("h", now, {...event("hint"), window})];
  const local = selected(hints, now, east);
  assert.deepEqual([...local.days.keys()], ["2026-12-27", "2026-12-28"]);
  assert.equal(local.next, undefined);
  assert.equal(selected(hints, now, pacific).days.size, 1);
  assert.equal(selected(hints, Date.parse(window[1]), east).days.size, 0);
});
