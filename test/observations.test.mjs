// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import test from "node:test";
import assert from "node:assert/strict";
import {DAY,HOUR,forecast,mainTimer,personal} from "../web/forecast.mjs";
import {imminent} from "../web/countdown.mjs";
import {estimate24} from "../web/gauge.mjs";
import {mergeObservation,readObservation} from "../web/observations.mjs";

const id="2137685978311720999", author="thsottiaux", zone="Asia/Vladivostok";
const at="2026-12-28T23:32:26Z", time=Date.parse(at), now=time+3*HOUR;
const iso=t=>new Date(t).toISOString();
const announcement={text:"Ship a reset by 4pm PST.",url:"https://x.com/"+author+"/status/"+id};
const data={apiVersion:"1",generatedAt:iso(now),sources:{record:"live"},resets:[{at,announcement}]};
const {record}=readObservation(data,now);
const empty={posts:[],attempted:iso(now-5*HOUR),sources:{}};
const observed=mergeObservation(empty,record,now);
const completed=observed.posts[0];
const promise={id:"2137714741552595054",author,published:"2026-12-29T00:58:05Z",
  events:[{kind:"announced",plan:"",at:null,window:["2026-12-29T08:00:00Z","2026-12-30T08:00:00Z"]}]};

test("the live measurement can fill a missing post without claiming RSS was refreshed",()=>{
  assert.equal(observed.attempted,empty.attempted);
  assert.equal(completed.published,"2026-12-28T23:03:48Z");
  assert.equal(completed.events[0].via,"LunarWerx");
  assert.equal(completed.events[0].at,at);
  assert.equal(completed.events[0].kind,"done");
  assert.ok(!JSON.stringify(observed).includes(announcement.text));
  assert.equal(mergeObservation(observed,record,now),observed);
  assert.equal(mergeObservation(empty,record,time-1),empty);
  assert.equal(mergeObservation(empty,record,time+7*DAY),empty);
  const excluded={...empty,excludedIds:[id]};
  assert.equal(mergeObservation(excluded,record,now),excluded);
});

test("bad snapshots, unrelated posts and restricted grants cannot start a general cycle",()=>{
  for (const bad of [{apiVersion:"2"},{sources:{record:"cached"}},{generatedAt:iso(now-11*60000)},
                     {generatedAt:iso(now+3*60000)},{resets:null}]) {
    assert.throws(()=>readObservation({...data,...bad},now));
  }
  for (const bad of [{text:"Banked reset"},{text:"Plus reset"},{text:"Reset for Pro"},
                     {text:"refund credits reset"},{text:"No relevant information"},
                     {url:"https://x.com/bystander/status/"+id},{url:announcement.url+"/fake"},
                     {url:"https://x.com/thsottiaux/status/1111111111111111111"}]) {
    const resets=[{at,announcement:{...announcement,...bad}}];
    assert.equal(readObservation({...data,resets},now).record,null);
  }
  const resets=[{at:iso(now+1),announcement},{at,announcement:null}];
  assert.equal(readObservation({...data,resets},now).record,null);
});

test("short messages qualify only when linked to a real measured reset",()=>{
  for (const text of ["It is time","Resetting limits now","Let's go! Reset!"]) {
    const resets=[{at,announcement:{...announcement,text}}];
    assert.equal(readObservation({...data,resets},now).record.at,at);
    assert.equal(readObservation({...data,resets:[{announcement:{...announcement,text}}]},now).record,null);
  }
});

test("a measured rollout without the word reset closes the promise before 6pm PST",()=>{
  const at="2026-12-30T01:42:00Z", now=Date.parse(at)+60000;
  const text="OK. We're going, will be propagated by 6pm PST.";
  const url="https://x.com/thsottiaux/status/2138086935554113935";
  const lookup=(announcement,stamp=at)=>readObservation({...data,generatedAt:iso(now),
    resets:[{at:stamp,announcement}]},now).record;
  assert.equal(lookup({url,text},null),null);
  assert.equal(lookup({url,text:"When is a good time?"}),null);
  assert.equal(lookup({url:url.replace(author,"OpenAI"),text}),null);
  const record=lookup({url,text});
  const updated=mergeObservation({...empty,posts:[promise,completed]},record,now);
  const model=forecast(updated.posts,now,zone);
  assert.equal(model.next,undefined);
  assert.deepEqual(model.days.get("2026-12-30").map(e=>e.kind),["done"]);
  assert.equal(model.signals.some(e=>e.window),false);
  assert.equal(mainTimer(model,[],now).time,Date.parse(at)+7*DAY);
  assert.equal(mergeObservation(updated,record,now),updated);
});

test("a pause survives merging the post, a cached measurement and an existing report",()=>{
  const text="Reset landed. Last one for a bit, enjoy!";
  const get=message=>readObservation({...data,resets:[{at,announcement:{...announcement,text:message}}]},now).record;
  const fromFeed=get(text);
  assert.equal(fromFeed.pause,true);
  const fromCache=JSON.parse(JSON.stringify(fromFeed));
  for (const report of [empty,observed]) {
    const updated=mergeObservation(report,fromCache,now);
    assert.equal(updated.posts[0].events[0].pause,true);
    assert.equal(updated.posts[0].events.length,1);
    assert.equal(mergeObservation(updated,fromFeed,now),updated);
  }
  const pending={...empty,posts:[{...completed,events:[{kind:"announced",at:iso(time+HOUR),pause:true}]}]};
  assert.equal(mergeObservation(pending,record,now).posts[0].events[0].pause,true);
  for (const message of ["Reset landed. Last one for a bit?", "Reset landed. Not the last one for a bit.",
    "Reset landed. Last one for a bit, maybe."]) assert.ok(!get(message).pause);
});

test("a measured early refill replaces its deadline once and preserves a later announcement",()=>{
  const early={kind:"announced",at:iso(time+HOUR)};
  const future={kind:"announced",at:iso(time+DAY)};
  const pending={...empty,posts:[{...completed,events:[early,future]}]};
  const done=mergeObservation(pending,record,now);
  assert.deepEqual(done.posts[0].events.map(e=>e.kind),["done","announced"]);
  assert.equal(forecast(done.posts,now,zone).next.time,time+DAY);
  const plus={...empty,posts:[{...completed,events:[{...early,plan:"Plus"}]}]};
  assert.equal(mergeObservation(plus,record,now),plus);
});

test("the most recent actual refill restarts a stale week and keeps a fresh Codex import",()=>{
  const latePost={author,id:"other",published:iso(now),events:[{kind:"done",at:iso(time-DAY)}]};
  const model=forecast([latePost,completed,promise],now,zone);
  assert.equal(model.reset.time,time);
  assert.equal(forecast([completed],time-1,zone).reset,undefined);
  for (const settings of [{},{week:time+6*DAY},{week:time+6*DAY,weekSynced:time-DAY}]) {
    const timers=personal(settings,now,model.reset);
    const timer=mainTimer(model,timers,now);
    assert.equal(timer.time,time+7*DAY);
    assert.equal(timer.publicEstimate,true);
    assert.equal(imminent(time+6*DAY-1000,model.next,timers),null);
    assert.equal(mainTimer(model,personal(settings,time+7*DAY,model.reset),time+7*DAY),null);
  }
  const fresh={week:time+6*DAY,weekSynced:now};
  const exact=mainTimer(model,personal(fresh,now,model.reset),now);
  assert.equal(exact.time,fresh.week);
  assert.equal(exact.estimated,false);
  assert.equal(personal({week:time+6*DAY},now,{...model.reset,plan:"Pro"}).length,1);
});

test("a day-only promise covers two local dates, never takes the timer, and closes on refill",()=>{
  const model=forecast([promise,completed],now,zone);
  assert.equal(model.next,undefined);
  assert.deepEqual(model.days.get("2026-12-29").map(e=>e.kind),["done","announced"]);
  assert.deepEqual(model.days.get("2026-12-30").map(e=>e.kind),["announced"]);
  const score=(m,t)=>estimate24(m,{[author]:{checked:iso(t),ok:true}},t).percent;
  assert.equal(score(model,now),50);
  const inside=Date.parse(promise.events[0].window[0])+HOUR;
  assert.equal(score(model,inside),90);
  for (const event of [{kind:"done"},{kind:"cancelled"},{kind:"announced",at:iso(inside+HOUR)}]) {
    const later={id:"reply",author,published:iso(inside),events:[event]};
    const updated=forecast([promise,completed,later],inside,zone);
    assert.ok(!updated.signals.some(e=>e.window));
    assert.ok(!updated.days.has("2026-12-30"));
  }
  const expired=forecast([promise],Date.parse(promise.events[0].window[1]),zone);
  assert.equal(expired.days.size,0);
  assert.equal(expired.next,undefined);
});
