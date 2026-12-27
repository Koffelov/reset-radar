// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {timerMarkup, drawTime} from "./timer.mjs";
import {animateDigits} from "./transitions.mjs";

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

function transition(el, previous, mode) {
  if (!paused) animateDigits(el, previous, mode, speed, running);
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
