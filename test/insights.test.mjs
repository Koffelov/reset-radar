// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import test from "node:test";
import assert from "node:assert/strict";
import {historyModel, likelihoodModel, renderHistory, renderLikelihood} from "../web/insights.mjs";
import {plus, HOUR} from "../web/forecast.mjs";

const now = Date.parse("2026-12-31T12:00Z");
const at = "2026-12-31T18:00Z";
const post = (published,...events) => ({author:"OpenAI", id:"1", published, events});
const report = (...posts) => ({posts, sources:{OpenAI:{ok:true,checked:new Date(now).toISOString()}}});
const announced = post("2026-12-31T09:00Z", {kind:"announced", at, plan:"Plus"});

test("Only a dated announcement from a recently checked source receives a high rating", () => {
  const snapshot = report(announced);
  const local = likelihoodModel(snapshot,"Asia/Vladivostok",now);
  assert.deepEqual(local.map(d=>d.key),["2026-12-31","2027-01-01","2027-01-02"]);
  assert.deepEqual(local.map(d=>d.kind),["quiet","announced","quiet"]);
  assert.equal(local[1].title,"Высокая");
  assert.equal(likelihoodModel(snapshot,"UTC",now)[0].title,"Высокая");
  assert.notEqual(likelihoodModel(snapshot,"UTC",now+3*HOUR)[0].title,"Высокая");
  snapshot.sources.OpenAI.ok = false;
  assert.notEqual(likelihoodModel(snapshot,"UTC",now)[0].title,"Высокая");
});

test("A deadline that has passed, a cancellation and a confirmation each replace a prediction", () => {
  const elapsed = likelihoodModel(report(announced),"UTC",Date.parse(at))[0];
  assert.equal(elapsed.kind,"elapsed");
  for (const kind of ["cancelled","done"]) {
    const snapshot = report(announced,post("2026-12-31T11:00Z",{kind,plan:"Plus"}));
    assert.equal(likelihoodModel(snapshot,"UTC",now)[0].kind,kind);
    const history = historyModel(snapshot,"UTC",now);
    assert.deepEqual(history.events.map(e=>e.kind),[kind]);
    assert.equal(history.confirmed,kind==="done" ? 1 : 0);
  }
});

test("Hints and a window straddling midnight never count as completed or announced resets", () => {
  const snapshot = report(post("2026-12-31T09:00Z", {kind:"hint",window:["2026-12-31T22:00Z","2027-01-01T04:00Z"]}));
  const outlook = likelihoodModel(snapshot,"UTC",now);
  assert.deepEqual(outlook.map(d=>d.kind),["hint","hint","quiet"]);
  assert.ok(outlook.every(d=>d.title!=="Высокая"));
  const history = historyModel(snapshot,"UTC",now);
  assert.equal(history.events.length,0);
  assert.equal(history.nextDate,null);
  assert.equal(history.confirmed,0);
});

test("A passed deadline is archived without a pending state or a completed reset", () => {
  const after = Date.parse(at) + 1;
  const zone = "Asia/Vladivostok";
  const snapshot = report(announced);
  assert.equal(historyModel(snapshot,zone,after).confirmed,0);
  for (const render of [renderLikelihood,renderHistory]) {
    const root = {dataset:{}};
    render(root,snapshot,zone,after);
    assert.match(root.innerHTML,/Срок анонса прошёл/);
    assert.match(root.innerHTML,/до 04:00/);
    assert.doesNotMatch(root.innerHTML,/ждём|подтверж|сброс состоялся/iu);
    render(root,report(post(at,{kind:"done",plan:"Plus"})),zone,after);
    assert.match(root.innerHTML,/Сброс состоялся/);
    assert.doesNotMatch(root.innerHTML,/ждём|подтверж/iu);
  }
});

test("Only distinct local dates with confirmation posts are counted, including different plans on one day", () => {
  const snapshot = report(
    post("2026-12-30T20:00Z", {kind:"done",plan:"Pro"}),
    post("2026-12-31T02:00Z", {kind:"done",plan:"Plus"}),
    post("2026-12-31T13:00Z", {kind:"done"}),
    post("2026-12-31T10:00Z", {kind:"announced", at})
  );
  const utc = historyModel(snapshot,"UTC",now);
  assert.equal(utc.confirmed,2);
  assert.deepEqual(utc.events.map(e=>e.kind),["announced","done"]);
  const local = historyModel(snapshot,"Asia/Vladivostok",now);
  assert.equal(local.confirmed,1);
  assert.equal(local.events.length,2);
  assert.deepEqual(local.cells.at(-1).kinds,["done"]);
  assert.equal(local.nextDate,"2027-01-01");
  const next = historyModel(snapshot,"Asia/Vladivostok",now,local.nextDate);
  assert.equal(next.previousDate,local.selected);
  assert.equal(next.confirmed,0);
  assert.equal(next.nextDate,null);
});

test("Month navigation respects leap years, the 90-day local window and an empty report", () => {
  const date = Date.parse("2024-03-10T09:00Z");
  const march = historyModel(report(),"America/New_York",date);
  assert.equal(march.selected,"2024-03-10");
  assert.equal(march.previousDate,"2024-02-29");
  assert.equal(march.cells.filter(c=>!c.disabled).length,10);
  const feb = historyModel(report(),"America/New_York",date,march.previousDate);
  assert.equal(feb.cells.length,29);
  assert.equal(feb.nextDate,"2024-03-01");
  const first = plus(march.today,-89);
  const oldest = historyModel(report(),"America/New_York",date,first);
  assert.equal(oldest.previousDate,null);
  assert.equal(oldest.cells.find(c=>!c.disabled).key,first);
  assert.equal(historyModel(report(),"America/New_York",date,plus(first,-1)).selected,march.today);
});
