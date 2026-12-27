// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {timerMarkup, drawTime} from "./timer.mjs";

const choices = [
  ["fade", "Плавно", "Мягкая смена цифр"],
  ["pulse", "Пульс", "Лёгкое увеличение"],
  ["pixels", "Пиксели", "Сборка из квадратиков"],
  ["turn", "Поворот", "Как монета на ребре"],
  ["scan", "Сканер", "Луч слева направо"],
  ["still", "Без анимации", "Мгновенная смена"]
];
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,"0");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let paused = reduced.matches, speed = 1, selected;
let seconds = 12*3600+3, remaining = 1000, started, task;
const running = new Set();

// Each step reveals another group of cells in the same 12 × 8 grid.
// Joining the rectangles at the origin lets the browser clip the real font.
const mosaic = Array.from({length:9}, (_,step) => {
  const points = ["0% 0%"];
  for (let y=0;y<8;y++) for (let x=0;x<12;x++) {
    if (((x*3+y*5+x*y*2)%8) >= step) continue;
    const left = x*100/12, right = (x+1)*100/12;
    const top = y*100/8, bottom = (y+1)*100/8;
    points.push(`${left}% ${top}%`,`${right}% ${top}%`,`${right}% ${bottom}%`,`${left}% ${bottom}%`,`${left}% ${top}%`,"0% 0%");
  }
  return points.length===1 ? "inset(50%)" : "polygon("+points.join(",")+")";
});

function transition(el, previous, mode) {
  if (mode==="still" || paused) return;
  const digits = el.textContent;
  function layer(type, text) {
    const node = document.createElement("span");
    node.className = type;
    node.textContent = text;
    if (type!=="incoming") node.setAttribute("aria-hidden","true");
    el.append(node);
    return node;
  }
  el.replaceChildren();
  const next = layer("incoming",digits);
  const old = mode==="pulse" ? null : layer("outgoing",previous);
  const effects = [];
  function play(node, frames, duration, easing="ease-in-out") {
    const effect = node.animate(frames,{duration,easing,fill:"both"});
    effect.playbackRate = speed;
    running.add(effect);
    effects.push(effect.finished.finally(() => running.delete(effect)));
  }
  switch (mode) {
    case "fade":
      play(old,{opacity:[1,0]},340);
      play(next,{opacity:[0,1]},340);
      break;
    case "pulse":
      play(next,[
        {transform:"scale(.78)"}, {transform:"scale(1.14)",offset:.39},
        {transform:"scale(.97)",offset:.75}, {transform:"scale(1)"}
      ],370,"cubic-bezier(.25,.6,.45,1)");
      break;
    case "pixels":
      play(old,{clipPath:mosaic.slice().reverse().concat(Array(5).fill(mosaic[0]))},420,"steps(13,end)");
      play(next,{clipPath:Array(5).fill(mosaic[0]).concat(mosaic)},420,"steps(13,end)");
      break;
    case "turn":
      play(old,{transform:["rotateY(0deg)","rotateY(90deg)","rotateY(90deg)"]},390);
      play(next,{transform:["rotateY(-90deg)","rotateY(-90deg)","rotateY(0deg)"]},390);
      break;
    case "scan":
      play(old,{clipPath:["inset(0 0 0 0)","inset(0 0 0 100%)"]},410);
      play(next,{clipPath:["inset(0 100% 0 0)","inset(0 0 0 0)"]},410);
      play(layer("beam",""),[
        {left:"0%",opacity:0},{opacity:1,offset:.16},{opacity:1,offset:.84},{left:"100%",opacity:0}
      ],410);
      break;
  }
  Promise.allSettled(effects).then(() => {
    if (next.parentNode===el) el.textContent = digits;
  });
}

$("count").innerHTML = timerMarkup;
const buttons = choices.map(([key,title,detail],index) => {
  const button = document.createElement("button");
  button.className = "choice";
  button.innerHTML = `<span class="miniClock" aria-hidden="true"><span class="sampleDigits"></span></span>
    <span><strong><span>${pad(index+1)}</span>${title}</strong><small>${detail}</small></span>`;
  button.onclick = () => {
    history.replaceState(null,"","#"+key);
    select(index);
  };
  $("choices").append(button);
  return button;
});
function select(index) {
  selected = choices[index][0];
  $("number").textContent = pad(index+1);
  $("name").textContent = choices[index][1];
  buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(i===index)));
  const el = $("t2");
  if (el.dataset.value) {
    el.textContent = el.dataset.value;
    transition(el,pad((seconds+1)%60),selected);
  }
}
function readHash() {
  const index = choices.findIndex(([key]) => "#"+key===location.hash);
  select(index<0 ? 0 : index);
}
window.addEventListener("hashchange",readHash);
window.addEventListener("keydown",ev => {
  if (!ev.ctrlKey && !ev.altKey && !ev.metaKey && /^[1-6]$/.test(ev.key)) buttons[Number(ev.key)-1].click();
});

function render() {
  drawTime($("count"),seconds,(el,old)=>transition(el,old,selected));
  buttons.forEach((button,i) => {
    const el = button.querySelector(".sampleDigits");
    const previous = el.dataset.value;
    el.textContent = el.dataset.value = pad(seconds%60);
    if (previous) transition(el,previous,choices[i][0]);
  });
}
function schedule() {
  if (paused || document.hidden) return;
  started = performance.now();
  task = setTimeout(() => {
    seconds = seconds>0 ? seconds-1 : 12*3600;
    render();
    remaining = 1000;
    schedule();
  },remaining/speed);
}
function playback(stop,rate) {
  if (task!==undefined) {
    clearTimeout(task);
    task = undefined;
    remaining = Math.max(0,remaining-(performance.now()-started)*speed);
  }
  paused = stop;
  speed = rate;
  for (const effect of running) {
    effect.updatePlaybackRate(speed);
    if (paused || document.hidden) effect.pause();
    else effect.play();
  }
  document.body.classList.toggle("paused",paused);
  $("pause").title = paused ? "Продолжить" : "Пауза";
  $("pause").setAttribute("aria-label",$("pause").title);
  document.querySelectorAll("[data-rate]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.rate)===speed)));
  schedule();
}
$("pause").onclick = () => playback(!paused,speed);
document.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>playback(paused,Number(b.dataset.rate)));
document.addEventListener("visibilitychange",()=>playback(paused,speed));
reduced.addEventListener("change",e=>{ if(e.matches) playback(true,speed); });
readHash();
render();
playback(paused,speed);
