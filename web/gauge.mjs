// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {DAY, HOUR} from "./forecast.mjs?v=3";
import {icon} from "./art.mjs";

// Heuristic for public resets across plans. A personal timer is never evidence.
export function estimate24({signals,next}, sources, now) {
  const end=now+DAY;
  const fresh=e=>{
    const source=sources[e.post.author];
    const age=now-Date.parse(source?.checked);
    return source?.ok && age>=0 && age<3*HOUR;
  };
  if (next && next.time>now && next.time<=end) {
    const plan=next.plan ? " · "+next.plan : "";
    return {percent:fresh(next) ? 90 : 70, reason:"Есть анонс на ближайшие 24 часа"+plan};
  }
  // Only an explicit time or window contributes. Ignore undated speculation,
  // calendar extrapolations and leads resolved by a subsequent post.
  const hint=signals.find(e=>{
    if (e.kind!=="hint") return false;
    const overlaps=e.window ? Date.parse(e.window[1])>now && Date.parse(e.window[0])<end :
      e.time>now && e.time<=end;
    return overlaps && !signals.some(later=>later.reported>e.reported &&
      ["cancelled","done","announced"].includes(later.kind) &&
      (!e.plan || !later.plan || later.plan===e.plan));
  });
  if (hint) return {percent:fresh(hint) ? 50 : 35,reason:"Есть намёк на сброс в ближайшие 24 часа"};

  // Compare equal 24-hour intervals, even when local days change length.
  const first=signals.at(-1)?.reported ?? now;
  const span=Math.min(28,Math.floor((now-first)/DAY));
  if (span<7) return {percent:null,reason:"Пока мало данных для оценки"};
  const hits=new Set();
  for (const e of signals) {
    const age=now-(e.time ?? e.reported);
    if (e.kind==="done" && age>=0 && age<span*DAY) hits.add(Math.floor(age/DAY));
  }
  // Laplace smoothing avoids certainty from a short run of days. Round to 5 pp.
  const percent=5*Math.round(20*(hits.size+1)/(span+2));
  return {percent,reason:`Сбросы отмечены в ${hits.size} из последних ${span} суток`};
}

function scale() {
  const ticks=Array.from({length:25},(_,i)=>{
    const angle=-105+i*210/24;
    const big=i%6===0;
    const color=i<9 ? "blue" : i<17 ? "cyan" : "mint";
    return `<path class="${color}" d="M62 4v${big ? 11 : 8}" transform="rotate(${angle} 62 43)"/>`;
  });
  return `<svg class="dial" viewBox="0 0 124 72" aria-hidden="true">
    <g class="scale">${ticks.join("")}</g>
    <g class="needle"><path d="M60 43 61.2 17 62 14 62.8 17 64 43Z"/></g>
    <circle class="hub" cx="62" cy="43" r="4.3"/><circle class="pin" cx="62" cy="43" r="1.7"/>
    <text x="62" y="69" text-anchor="middle">—</text>
  </svg>`;
}

export function mountGauge(button) {
  button.innerHTML=scale()+'<span class="dial-label">Шанс сброса · 24 ч</span>'+
    '<i class="dial-reload" aria-hidden="true">'+icon("refresh",14)+'</i>';
  const value=button.querySelector("text");
  const ticks=button.querySelectorAll(".scale path");
  return ({percent,reason},stale)=>{
    const empty=percent===null;
    const label=empty ? "—" : percent+"%";
    const title=(empty ? "" : "Оценка на 24 часа — "+label+". ")+reason+"."+
      (stale ? " Данные могут устареть." : "")+" Нажмите, чтобы обновить.";
    button.title=title;
    button.setAttribute("aria-label","Обновить шанс внепланового сброса. "+title);
    button.classList.toggle("no-reading",empty);
    button.classList.toggle("stale",stale);
    button.style.setProperty("--angle",(-105+2.1*(percent ?? 0))+"deg");
    value.textContent=label;
    ticks.forEach((tick,i)=>tick.classList.toggle("filled",!empty && i<Math.round(25*percent/100)));
  };
}
