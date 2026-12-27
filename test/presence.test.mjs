import test from "node:test";
import assert from "node:assert/strict";
import {makeRoster} from "../web/presence.mjs";
import {finalizeEvent, generateSecretKey, getPublicKey, verifyEvent} from "../web/vendor/nostr-2.27.0.mjs";

const topic = "test";
const me = generateSecretKey(), other = generateSecretKey();
const event = (content, created_at, key = other) => finalizeEvent({
  kind:26942, content, created_at, tags:[["x",topic]]
},key);
const roster = () => makeRoster(topic,getPublicKey(me),verifyEvent);

test("two relays and our own echo do not inflate presence", () => {
  const members = roster();
  const join = event("join",100);
  assert.equal(members.receive(event("join",100,me),100),false);
  assert.equal(members.receive(join,100),true);
  assert.equal(members.receive(join,103),false);
  assert.equal(members.count(104),2);
  members.receive(event("here",124),124);
  assert.equal(members.count(183),2);
  assert.equal(members.count(184),1);
});

test("departure supersedes a delayed pulse, including a same-second packet", () => {
  const members = roster();
  members.receive(event("join",100),100);
  members.receive(event("here",107),107);
  members.receive(event("left",107),107);
  members.receive(event("here",107),108);
  members.receive(event("join",100),110);
  assert.equal(members.count(111),1);
});

test("only current verified signals for this channel count", () => {
  const members = roster();
  // Serialize just like a relay. The signing library caches verification on local objects.
  const valid = JSON.parse(JSON.stringify(event("join",100)));
  for (const packet of [null, {}, event("join",39), event("join",200), event("other",100),
      {...valid, tags:[["x","elsewhere"]]}, {...valid,kind:1}, {...valid,content:"here"}]) {
    assert.equal(members.receive(packet,100),false);
  }
  assert.equal(members.count(100),1);
  members.receive(valid,100);
  assert.equal(members.count(100),2);
});
