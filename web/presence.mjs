// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
// Ephemeral NIP-01 events. No direct connections between visitors.
const relays = ["wss://relay.nostr.com", "wss://relay.ditto.pub"];
const kind = 26942;
const ttl = 60;
const now = () => Math.floor(Date.now()/1000);
const channelName = "reset-radar.presence-v1";
const storageKey = "radar.presence";

// Keep a short tombstone so a second relay cannot resurrect a departed visitor.
export function makeRoster(topic, self, verify) {
  const members = new Map();
  function receive(event, time) {
    if (event?.kind !== kind || event.pubkey === self || typeof event.pubkey !== "string" ||
        !["join","here","left"].includes(event.content) || !Number.isSafeInteger(event.created_at) ||
        event.created_at <= time-ttl || event.created_at > time+15 ||
        event.tags?.length !== 1 || event.tags[0]?.[0] !== "x" || event.tags[0]?.[1] !== topic) return false;
    const prev = members.get(event.pubkey);
    if (prev?.left || prev?.at > event.created_at ||
        (prev?.at === event.created_at && event.content !== "left") ||
        (!prev && members.size >= 4096) || !verify(event)) return false;
    members.set(event.pubkey,{at:event.created_at, left:event.content === "left", seen:Math.min(event.created_at,time)});
    return !prev && event.content === "join";
  }
  function count(time) {
    let n = 1;
    for (const [id, person] of members) {
      if (time - person.seen >= ttl) members.delete(id);
      else if (!person.left) n++;
    }
    return n;
  }
  return {receive, count};
}

async function connect(signal, publish) {
  const {generateSecretKey, getPublicKey, finalizeEvent, verifyEvent} = await import("./vendor/nostr-2.27.0.mjs");
  if (signal.aborted) return;
  const topic = location.hostname === "koffelov.github.io"
    ? "8aa0619f7d994d62a71a2b96140762039a7106df4a424db68416e06a213b261c"
    : "02d9f797485c4d48b4b73ae4119895ab716814af90164157907fb50b8e3fcb45";
  const key = generateSecretKey();
  const roster = makeRoster(topic, getPublicKey(key), verifyEvent);
  const started = now();
  const sockets = relays.map(url => ({url, retry:0, backoff:5}));
  let reply, lastPulse = 0, lastReply = 0, lastDisplay, changedAt = 0;
  let budget = 100;
  const event = content => finalizeEvent({kind, tags:[["x",topic]], content, created_at:now()},key);
  function send(slot, pkt) {
    if (slot.ws?.readyState !== WebSocket.OPEN) return;
    slot.pending = pkt.id;
    slot.ws.send(JSON.stringify(["EVENT",pkt]));
  }
  function broadcast(content) {
    const pkt = event(content);
    for (const slot of sockets) send(slot,pkt);
    lastPulse = now();
  }
  function display() {
    const time = now();
    const online = sockets.some(s => s.ws?.readyState === WebSocket.OPEN && time-s.ack < ttl);
    const value = online ? roster.count(time) : time-started >= 8 ? null : undefined;
    if (lastDisplay !== value || time-changedAt >= 4) {
      changedAt = time;
      lastDisplay = value;
      publish(value);
    }
  }
  function open(slot) {
    slot.retry = now() + slot.backoff;
    const ws = slot.ws = new WebSocket(slot.url);
    slot.created = now();
    slot.ack = 0;
    ws.onopen = () => {
      if (signal.aborted) return;
      ws.send(JSON.stringify(["REQ","live",{kinds:[kind],"#x":[topic],limit:0}]));
      send(slot,event("join"));
      lastPulse = now();
    };
    ws.onmessage = ({data}) => {
      if (typeof data !== "string" || data.length > 1024) return;
      try {
        const [type,id,payload] = JSON.parse(data);
        if (signal.aborted) {
          if (type === "OK" && id === slot.pending) ws.close();
          return;
        }
        if (type === "OK" && id === slot.pending && payload === true) {
          slot.ack = now();
          slot.backoff = 5;
          display();
        } else if (type === "CLOSED" && id === "live") {
          ws.close();
        } else if (type === "EVENT" && id === "live" && budget > 0) {
          budget--;
          const hello = roster.receive(payload, now());
          // A newcomer can learn who is already here without waiting for the next pulse.
          if (hello && !reply) {
            reply = setTimeout(() => {
              reply = null;
              lastReply = now();
              broadcast("here");
            }, Math.max(0, 5-(now()-lastReply))*1000 + 300 + Math.random()*800);
          }
          display();
        }
      } catch { /* Discard unrecognized relay data. */ }
    };
    ws.onclose = () => {
      if (signal.aborted) return;
      slot.ws = null;
      slot.retry = now()+slot.backoff;
      slot.backoff = Math.min(120, slot.backoff*2);
      display();
    };
  }
  function tick() {
    budget = 100;
    for (const slot of sockets) {
      if (!slot.ws && slot.retry <= now()) {
        try { open(slot); } catch { slot.retry = now()+60; }
      } else if (slot.ws && now() - (slot.ack || slot.created) >= (slot.ack ? ttl : 15)) {
        slot.ws.close();
      }
    }
    if (now()-lastPulse >= 25 && sockets.some(s=>s.ws?.readyState === WebSocket.OPEN)) broadcast("here");
    display();
  }
  tick();
  const interval = setInterval(tick, 1000);
  await new Promise(resolve => signal.addEventListener("abort",resolve,{once:true}));
  clearInterval(interval);
  clearTimeout(reply);
  broadcast("left");
  // Give the relay a chance to confirm receipt before closing the socket.
  for (const {ws} of sockets) {
    if (ws?.readyState === WebSocket.OPEN) setTimeout(() => ws.close(), 1500);
    else ws?.close();
  }
}

// Only one visible tab in this browser profile talks to relays. Other visible
// tabs receive just the count. Releasing the lock hands off to the next tab.
export function watchPresence(show) {
  const checkbox = document.getElementById("presenceEnabled");
  const read = () => {
    try { return localStorage.getItem(storageKey) !== "0"; } catch { return true; }
  };
  checkbox.checked = read();
  let active;
  function refresh() {
    if (!checkbox.checked || document.hidden || ["#history","#recap"].includes(location.hash) || !navigator.onLine) {
      active?.abort();
      active = null;
      show(checkbox.checked ? null : false);
      return;
    }
    if (active) return;
    if (!navigator.locks || !window.BroadcastChannel || !window.WebSocket) return show(null);
    const controller = active = new AbortController();
    const {signal} = controller;
    const bus = new BroadcastChannel(channelName);
    let leader = false, current;
    function publish(value) {
      if (signal.aborted) return;
      show(current = value);
      bus.postMessage(value);
    }
    show(undefined);
    bus.onmessage = ({data}) => {
      if (leader && data === "count?") publish(current);
      else if (!leader && (data === null || Number.isInteger(data) && data > 0)) show(data);
    };
    bus.postMessage("count?");
    signal.addEventListener("abort", () => bus.close(), {once:true});
    navigator.locks.request(channelName,{signal},async () => {
      if (signal.aborted) return;
      leader = true;
      await connect(signal,publish);
    }).catch(() => { if (!signal.aborted) show(null); });
  }
  checkbox.addEventListener("change", () => {
    try { localStorage.setItem(storageKey, checkbox.checked ? "1" : "0"); } catch {}
    refresh();
  });
  window.addEventListener("storage", e => {
    if (!e.key || e.key === storageKey) { checkbox.checked = read(); refresh(); }
  });
  window.addEventListener("pagehide", () => { active?.abort(); active = null; });
  for (const name of ["pageshow","online","offline","hashchange"]) window.addEventListener(name,refresh);
  document.addEventListener("visibilitychange",refresh);
  refresh();
}
