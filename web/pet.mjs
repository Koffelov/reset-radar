// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
const hero = document.querySelector("#hero");
const enabled = document.querySelector("#petEnabled");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const hover = matchMedia("(hover: hover)");
const phone = matchMedia("(max-width: 600px)");
const button = document.createElement("button");
button.id = "radarPet";
button.type = "button";
button.hidden = true;
function describe() {
  button.title = reduced.matches
    ? "Мини-робот Codex. Нажмите, чтобы помахать рукой"
    : "Мини-робот Codex. Нажмите, чтобы подпрыгнуть, или перетащите и бросьте";
  button.setAttribute("aria-label", button.title);
}
describe();
const canvas = document.createElement("canvas");
canvas.width = canvas.height = 26;
button.append(canvas);
hero.after(button);

const ctx = canvas.getContext("2d");
const ink = "#102453", blue = "#3580ff", shade = "#a3c4ff", white = "#ffffff";
function pixel(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// Draw in whole pixels, facing right. Hands swing opposite the feet.
function paint(time, mode, direction) {
  const air = ["jump", "drag", "throw", "return"].includes(mode);
  const run = mode === "run";
  const stride = run || mode === "walk" ? Math.sin(time * (run ? 19 : 11)) : 0;
  const bob = air || Math.abs(stride) > .72 || (!stride && Math.sin(time * 2) > .6) ? -1 : 0;
  ctx.clearRect(0, 0, 26, 26);
  ctx.save();
  if (direction < 0) {
    ctx.translate(26, 0);
    ctx.scale(-1, 1);
  }
  if (!air) pixel(5, 24, 17, 1, "#07183966");
  for (const side of [-1, 1]) {
    const swing = side * stride;
    const x = 11 + side * 3 + Math.round(swing * (run ? 4 : 2));
    const y = air && side < 0 ? 18 : 20 - Math.round(Math.max(0, -swing) * (run ? 3 : 1));
    pixel(12 + side * 2, 18 + bob, 3, 5, ink);
    pixel(x, y, 5, 4, ink);
    pixel(x + 1, y + 1, 3, 2, side > 0 ? white : shade);
    pixel(x + 1, y + 2, 3, 1, blue);
  }

  ctx.translate(0, bob);
  // The scarf trails behind the body.
  for (let i = 0; i < 4; i++) {
    const y = 16 + Math.round(Math.sin(time * 10 + i) - (air || run ? i * .6 : -i * .9));
    pixel(7 - i * 2, y - 1, 4, 4, ink);
    pixel(8 - i * 2, y, 3, 2, blue);
    pixel(8 - i * 2, y + 1, 2, 1, "#2750ed");
  }
  pixel(8, 15, 11, 6, ink);
  pixel(9, 17, 9, 3, shade);
  pixel(11, 17, 7, 3, white);
  pixel(13, 18, 3, 1, blue);
  pixel(8, 15, 11, 2, blue);
  for (const side of [-1, 1]) {
    const wave = side > 0 && (mode === "wave" || (mode === "idle" && time % 6 > 5));
    const x = 11 + side * (air || wave ? 9 : 6) - Math.round(side * stride * 3);
    const y = wave ? 12 + Math.round(Math.sin(time * 24)) : air ? 14 : 16 - Math.round(Math.abs(stride));
    if (wave || air) pixel(12 + side * 7, 15, 3, 3, ink);
    pixel(x, y, 5, 5, ink);
    pixel(x + 1, y + 1, 3, 3, white);
    pixel(x + 1, y + 3, 3, 1, shade);
  }

  const lamp = run ? 9 : 11;
  pixel(lamp + 1, 3, 2, 3, ink);
  pixel(lamp, 1, 4, 4, ink);
  pixel(lamp + 1, 2, 2, 2, Math.sin(time * 4) > 0 ? "#ffcb22" : "#ff9f19");
  pixel(lamp + 1, 2, 1, 1, "#fff9cd");
  pixel(7, 5, 14, 11, ink);
  pixel(5, 7, 18, 7, ink);
  pixel(3, 9, 22, 5, ink);
  pixel(4, 10, 20, 3, blue);
  pixel(4, 12, 20, 1, "#2750ed");
  pixel(7, 7, 14, 7, white);
  pixel(8, 6, 12, 9, white);
  pixel(7, 9, 2, 5, shade);
  pixel(8, 14, 11, 1, shade);
  pixel(10, 8, 10, 6, ink);
  pixel(9, 9, 12, 4, ink);
  const blink = time % 3.8 > 3.64;
  for (const x of [12, 17]) {
    pixel(x, blink ? 11 : 9, 2, blink ? 1 : 4, "#2ceaff");
    if (!blink) pixel(x, 9, 2, 1, white);
  }
  ctx.restore();
}

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const radius = 26;
let left, right, floor, home, x, y, vx, vy, drag, launch;
let frame, previous, time = 0, elapsed = 0, direction = 1, mode = "idle";

function enter(next) {
  if (next === "return") launch = {x, y};
  mode = button.dataset.mode = next;
  elapsed = 0;
}

function place() {
  const spin = mode === "throw" ? clamp(vx / 20, -35, 35) : 0;
  button.style.transform = `translate3d(${Math.round(x - radius)}px,${Math.round(y - radius)}px,0) rotate(${spin}deg)`;
  paint(reduced.matches ? 0 : time, mode, direction);
}

function settle() {
  if (drag && button.hasPointerCapture(drag.id)) button.releasePointerCapture(drag.id);
  drag = null;
  enter("idle");
  x = home;
  y = floor;
}

function move(dt) {
  time += dt;
  elapsed += dt;
  if (mode === "drag") return;
  if (mode === "throw") {
    vy += 1700 * dt;
    x += vx * dt;
    y += vy * dt;
    if (x < radius || x > innerWidth - radius) {
      x = clamp(x, radius, innerWidth - radius);
      vx *= -.63;
    }
    if (y < radius || y > innerHeight - radius) {
      y = clamp(y, radius, innerHeight - radius);
      vy *= -.48;
      vx *= .76;
      if (Math.abs(vy) < 160) enter("return");
    }
    if (elapsed > 1.65) enter("return");
    return;
  }
  if (mode === "return") {
    // Ease toward the current landing spot even if the page scrolls mid-flight.
    const t = Math.min(1, elapsed / .55);
    x = launch.x + (home - launch.x) * t;
    y = launch.y + (floor - launch.y) * t - 220 * t * (1 - t);
    if (t === 1) settle();
    return;
  }
  if (mode === "jump") {
    y = floor - 45 * Math.sin(Math.PI * elapsed / .45);
    if (elapsed >= .45) settle();
    return;
  }
  if (button.matches(":focus-visible") || (hover.matches && button.matches(":hover"))) {
    if (mode !== "idle") enter("idle");
    return;
  }
  if (mode === "idle" && elapsed > 1.3) {
    direction = home >= right - 1 ? -1 : 1;
    enter(direction > 0 ? "run" : "walk");
  }
  if (mode === "run" || mode === "walk") {
    home += direction * dt * (mode === "run" ? 114 : 54);
    if (home >= right || home <= left) enter("idle");
    x = home = clamp(home, left, right);
  }
}

function tick(now) {
  if (now - previous >= 30) {
    move(Math.min(.05, (now - previous) / 1000));
    place();
    previous = now;
  }
  frame = requestAnimationFrame(tick);
}

function refresh() {
  const box = hero.getBoundingClientRect();
  const mobile = phone.matches;
  const edge = hero.querySelector(".tile:last-child, .more")?.getBoundingClientRect().right ?? box.left;
  left = mobile ? box.left + 32 : Math.max(box.left + box.width * .35, edge + 30);
  right = Math.max(left, box.left + box.width * (mobile ? .41 : .615));
  floor = box.bottom - radius - 4;
  home = clamp(home ?? (left + right) / 2, left, right);
  const hide = !enabled.checked || document.hidden || !box.width || floor < 0 || floor > innerHeight + radius ||
    !!document.querySelector("dialog[open], #nav.open");
  if (hide || reduced.matches || button.hidden) settle();
  button.hidden = hide;
  if (hide || reduced.matches) {
    cancelAnimationFrame(frame);
    frame = null;
  } else if (!frame) {
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }
  if (["idle", "run", "walk"].includes(mode)) {
    x = home;
    y = floor;
    if (!hide) place();
  }
}

function track(e) {
  if (drag?.id !== e.pointerId) return;
  x = clamp(e.clientX + drag.dx, radius, innerWidth - radius);
  y = clamp(e.clientY + drag.dy, radius, innerHeight - radius);
  const samples = drag.samples;
  samples.push({x, y, t: e.timeStamp});
  while (samples.length > 1 && samples[0].t < e.timeStamp - 100) samples.shift();
  drag.moved ||= Math.hypot(x - home, y - floor) > 5;
  place();
}

button.addEventListener("pointerdown", e => {
  if (!e.isPrimary || e.button !== 0 || drag) return;
  button.setPointerCapture(e.pointerId);
  drag = {id: e.pointerId, dx: x - e.clientX, dy: y - e.clientY, samples: [{x, y, t: e.timeStamp}]};
  enter("drag");
  place();
});
button.addEventListener("pointermove", track);
button.addEventListener("pointerup", e => {
  if (drag?.id !== e.pointerId) return;
  track(e);
  const {moved, samples: [start]} = drag;
  drag = null;
  if (reduced.matches) {
    settle();
    place();
  } else if (moved) {
    const dt = Math.max(16, e.timeStamp - start.t) / 1000;
    vx = clamp((x - start.x) / dt, -1450, 1450);
    vy = clamp((y - start.y) / dt, -1250, 1250);
    enter("throw");
  } else enter("jump");
});
button.addEventListener("lostpointercapture", () => {
  if (drag) { settle(); place(); }
});
button.addEventListener("click", e => {
  if (reduced.matches) {
    paint(0, "wave", direction);
    setTimeout(() => { if (reduced.matches && mode === "idle") place(); }, 600);
  } else if (!e.detail) enter("jump");
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !button.hidden) { settle(); place(); }
});

try { enabled.checked = localStorage.getItem("radar.pet") !== "0"; } catch {}
enabled.addEventListener("change", () => {
  try { localStorage.setItem("radar.pet", enabled.checked ? "1" : "0"); } catch {}
  refresh();
});
window.addEventListener("storage", e => {
  if (e.key === "radar.pet" || e.key === null) {
    enabled.checked = e.newValue !== "0";
    refresh();
  }
});
window.addEventListener("scroll", refresh, {passive: true});
window.addEventListener("resize", refresh);
document.addEventListener("visibilitychange", refresh);
reduced.addEventListener("change", () => { describe(); refresh(); });
const observer = new MutationObserver(refresh);
for (const node of document.querySelectorAll("dialog, #forecastPage, #nav")) {
  observer.observe(node, {attributes: true, attributeFilter: ["open", "hidden", "class"]});
}
observer.observe(document.querySelector("#heroText"), {childList: true});
const size = new ResizeObserver(refresh);
size.observe(hero);
size.observe(document.body);
refresh();
