// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import test from "node:test";
import assert from "node:assert/strict";
import {DAY,HOUR,forecast} from "../web/forecast.mjs";
import {estimate24} from "../web/gauge.mjs";

const now=Date.parse("2026-03-08T06:00:00Z");
const iso=t=>new Date(t).toISOString();
const post=(published,kind,properties={})=>({
  author:"OpenAI",published:iso(published),events:[{kind,...properties}]
});
const announcement=due=>post(now-2*HOUR,"announced",{at:iso(due)});
function result(posts,{t=now,zone="UTC",checked=t,ok=true}={}) {
  return estimate24(forecast(posts,t,zone),{OpenAI:{ok,checked:iso(checked)}},t);
}

test("the rolling 24-hour window ignores local midnight and daylight saving",()=>{
  for (const zone of ["America/New_York","Asia/Vladivostok","UTC"]) {
    assert.equal(result([announcement(now+1)],{zone}).percent,90);
    assert.equal(result([announcement(now+DAY)],{zone}).percent,90);
    assert.equal(result([announcement(now+DAY+1)],{zone}).percent,null);
    assert.equal(result([announcement(now)],{zone}).percent,null);
  }
});

test("corrections, cancellations, completed resets and stale sources change the forecast",()=>{
  const first=announcement(now+3*HOUR);
  assert.equal(result([first],{ok:false}).percent,70);
  assert.equal(result([first],{checked:now-3*HOUR}).percent,70);
  for(const kind of ["cancelled","done"]) {
    assert.equal(result([first,post(now-HOUR,kind)]).percent,null);
  }
  const corrected=post(now-HOUR,"announced",{at:iso(now+25*HOUR)});
  assert.equal(result([announcement(now+23*HOUR),corrected]).percent,null);
  assert.equal(result([announcement(now+25*HOUR)],{t:now+HOUR}).percent,90);
});

test("only explicit hint windows that overlap the next 24 hours affect the reading",()=>{
  const window=(a,b)=>post(now-HOUR,"hint",{window:[iso(now+a),iso(now+b)]});
  const hint=window(DAY-1,DAY+HOUR);
  assert.equal(result([hint]).percent,50);
  assert.equal(result([hint],{ok:false}).percent,35);
  assert.equal(result([window(-HOUR,1)]).percent,50);
  assert.equal(result([window(-HOUR,0)]).percent,null);
  assert.equal(result([window(DAY,DAY+HOUR)]).percent,null);
  assert.equal(result([hint,post(now,"cancelled")]).percent,null);
  assert.equal(result([post(now,"hint",{series:true})]).percent,null);
  assert.equal(result([post(now+1,"hint",{at:iso(now+HOUR)})]).percent,null);
});

test("the history estimate groups duplicate reports and stays stable on refresh",()=>{
  const posts=[post(now-8*DAY,"quota"),post(now-HOUR,"done"),post(now-2*HOUR,"done"),
    post(now-DAY,"done"),post(now+HOUR,"done")];
  const estimate=result(posts);
  assert.equal(estimate.percent,30);
  assert.deepEqual(estimate.range,[16,44]);
  assert.deepEqual(result([...posts].reverse(),{zone:"Asia/Vladivostok"}),estimate);
  assert.equal(result([],{}).percent,null);
  assert.equal(result([post(now-6*DAY,"done")]).percent,null);
  assert.equal(result([post(now-90*DAY,"done"),post(now-29*DAY,"done")]).percent,5);
});

const history=[post(now-18*DAY,"quota"),...[1,2,3,4,5].map(d=>post(now-d*DAY,"done"))];
const tibo=(published,kind="done",extra={})=>({
  ...post(published,kind,{pause:true,...extra}),author:"thsottiaux"
});

test("the last reset remains a real refill while a pause softens only the 24h reading",()=>{
  const posts=[...history,tibo(now-5*60000,"done",{at:iso(now)})];
  const original=[...history,post(now-5*60000,"done",{at:iso(now)})];
  const estimate=result(posts);
  assert.equal(estimate.baseline,result(original).percent);
  assert.equal(estimate.baseline,35);
  assert.equal(estimate.percent,25);
  assert.equal(estimate.range,undefined);
  assert.match(estimate.reason,/Тибо.*паузу.*35%/);
  assert.equal(forecast(posts,now,"UTC").reset.time,now);
  assert.deepEqual(result([...posts].reverse(),{zone:"Asia/Vladivostok",ok:false}),estimate);
  assert.equal(result(posts,{t:now+DAY}).percent,25);
  const halfway=result(posts,{t:now+2*DAY});
  assert.equal(halfway.percent,Math.round(halfway.baseline*0.85));
  assert.deepEqual(result(posts,{t:now+3*DAY}),result(original,{t:now+3*DAY}));
});

test("a later reset or announcement supersedes the pause without restarting any timer",()=>{
  const pause=tibo(now-HOUR,"pause");
  assert.equal(result([...history,pause]).baseline,30);
  assert.equal(forecast([pause],now,"UTC").reset,undefined);
  assert.equal(forecast([pause],now,"UTC").days.size,0);
  assert.equal(result([pause]).percent,null);
  assert.equal(result([...history,pause,post(now,"announced",{at:iso(now+HOUR)})]).percent,90);
  for (const newer of [post(now,"announced",{at:iso(now+2*DAY)}),post(now,"done"),
    post(now-HOUR*2,"done",{at:iso(now)})]) {
    assert.deepEqual(result([...history,pause,newer]),result([...history,newer]));
  }
  const low=result([post(now-28*DAY,"quota"),pause]);
  assert.ok(low.percent>0 && low.percent<low.baseline);
});

test("future, plan-specific and unrelated pause claims never suppress the baseline",()=>{
  for (const other of [tibo(now+HOUR,"pause"),tibo(now,"pause",{plan:"Plus"}),
    post(now,"pause",{pause:true}),tibo(now,"quota")]) {
    assert.deepEqual(result([...history,other]),result(history));
  }
  const upcoming=tibo(now,"announced",{at:iso(now+HOUR)});
  assert.equal(result([...history,upcoming]).percent,70);
});

test("the dial shows a model range only for estimates from recorded intervals",()=>{
  assert.equal(result([]).range,undefined);
  assert.equal(result([announcement(now+HOUR)]).range,undefined);
  assert.equal(result([post(now-HOUR,"hint",{at:iso(now+HOUR)})]).range,undefined);
  for (let n=7;n<=28;n++) {
    const observed=[post(now-n*DAY,"quota")];
    for (let count=0;count<=n;count++) {
      const {percent,range:[lo,hi]}=result(observed);
      assert.ok(0<=lo && lo<=percent && percent<=hi && hi<=100);
      observed.push(post(now-count*DAY-HOUR,"done"));
    }
  }
});
