import test from "node:test";
import assert from "node:assert/strict";
import {restore, updateRecap} from "../web/recap.mjs";
import {forecast} from "../web/forecast.mjs";

const now = Date.parse("2026-12-27T00:00:00Z");
const iso = t => new Date(t).toISOString();
const post = (id,kind="announced",due=now+3600000) => ({
  id:String(id),author:"thsottiaux",published:iso(now-100000+id),
  events:[{kind,summary:"Сводка",at:kind==="announced"?iso(due):null}]
});
const feed = (time,...posts) => ({attempted:iso(time),posts});
const restart = state => restore(JSON.stringify(state));

test("the first successful feed seeds an empty journal, even after an outage",()=>{
  const state=restore(null);
  updateRecap(state,null,{},now);
  updateRecap(state,feed(now,post(1)),{},now);
  assert.deepEqual(state.items,[]);
  updateRecap(state,null,{},now+1);
  updateRecap(state,feed(now+2,post(1),post(2,"done")),{},now+2);
  assert.deepEqual(state.items,[]);
  updateRecap(state,feed(now+3,post(1),post(2,"done"),post(5,"quota")),{},now+3);
  assert.equal(state.items[0].kind,"quota");
  assert.equal(state.items[0].unread,true);
  state.items[0].unread=false;
  const again=restart(state);
  updateRecap(again,feed(now,post(4)),{},now+3);
  updateRecap(again,feed(now+4,post(1),post(2,"done")),{},now+4);
  assert.equal(again.items.length,1);
  assert.equal(again.items[0].unread,false);
});

test("the recap keeps the next announcement and skips the separate confirmation",()=>{
  const state=restore(null);
  updateRecap(state,feed(now),{},now);
  const event=post(2);
  event.events.push(post(2,"done").events[0]);
  updateRecap(state,feed(now+1,event),{},now+1);
  assert.deepEqual(state.items.map(x=>x.kind),["announced"]);
  event.events[0].at=iso(now+5000000);
  updateRecap(state,feed(now+2,event,post(3,"cancelled")),{},now+2);
  assert.equal(state.items[0].kind,"changed");
  assert.equal(state.items[0].deadline,now+5000000);
  assert.equal(state.items[1].kind,"cancelled");
  updateRecap(state,feed(now+3,post(3,"cancelled"),event),{},now+3);
  assert.equal(state.items.length,3);
});

test("a missed personal timer is reported once and is not a confirmed reset",()=>{
  const state=restore(null);
  const settings={week:now+1000,short:now+800};
  updateRecap(state,null,settings,now,"manual");
  assert.equal(state.items.length,0);
  updateRecap(state,null,settings,now+1050);
  const again=restart(state);
  updateRecap(again,null,settings,now+2000);
  assert.deepEqual(again.items.map(i=>i.kind),["expired","expired"]);
  updateRecap(again,null,{},now+2010,"manual");
  assert.deepEqual(again.items,[]);
});

test("only observed changes in imported timers count, not edits or repeats",()=>{
  const state=restore(null);
  updateRecap(state,null,{week:now+1000},now,"codex");
  updateRecap(state,null,{week:now+2000},now+1,"manual");
  assert.equal(state.items.length,0);
  const next={week:now+3000,short:now+300};
  updateRecap(state,null,next,now+2,"codex");
  updateRecap(state,null,next,now+3,"codex");
  assert.deepEqual(state.items.map(i=>i.kind),["changed","quota"]);
});

test("corrupted storage is recoverable and the journal is bounded",()=>{
  const state=restore("{bad");
  updateRecap(state,feed(now),{},now);
  updateRecap(state,feed(now+1,...Array.from({length:80},(_,i)=>post(i,"hint"))),{},now+1);
  assert.equal(state.items.length,40);
  assert.equal(state.items[0].postId,"79");
});

test("a public quota change is news, never a timed reset",()=>{
  const state=restore(null);
  updateRecap(state,feed(now),{},now);
  const current=feed(now+1,post(100,"quota"));
  updateRecap(state,current,{},now+1);
  assert.equal(state.items[0].kind,"quota");
  assert.equal(state.items[0].deadline,undefined);
  assert.equal(forecast(current.posts,now+1,"UTC").next,undefined);
});
