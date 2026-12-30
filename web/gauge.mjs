// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {DAY, HOUR} from "./forecast.mjs?v=4";
import {icon} from "./art.mjs";

// "For a bit" contains no duration. This is a soft adjustment to the
// historical baseline, strongest for one day, fading over the next two.
function pauseWeight(signals, now) {
  const pause=signals.find(e=>e.pause===true && e.post.author==="thsottiaux" &&
    !e.plan && ["done","announced","pause"].includes(e.kind));
  if (!pause) return 0;
  const start=Math.max(pause.reported,pause.time ?? pause.reported);
  const age=now-start;
  if (age<0 || age>=3*DAY) return 0;
  // A new announcement or an actual refill ends the pause immediately.
  // The refill described in the pause post itself must not cancel it.
  if (signals.some(e=>e.post!==pause.post && (
    (e.kind==="announced" && e.reported>pause.reported) ||
    (e.kind==="done" && (e.time ?? e.reported)>start)))) return 0;
  return Math.min(1,(3*DAY-age)/(2*DAY));
}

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
  const promise=signals.find(e=>e.kind==="announced" && e.window &&
    Date.parse(e.window[1])>now && Date.parse(e.window[0])<end);
  if (promise) {
    const within=Date.parse(promise.window[1])<=end;
    return {percent:within ? (fresh(promise) ? 90 : 70) : (fresh(promise) ? 50 : 35),
      reason:within ? "Сброс объявлен на ближайшие сутки без точного часа" :
        "Часть объявленного дня попадает в ближайшие 24 часа"};
  }
  // Only an explicit time or window contributes. Ignore undated speculation,
  // calendar extrapolations and leads resolved by a subsequent post.
  const weight=pauseWeight(signals,now);
  const hint=signals.find(e=>{
    if (e.kind!=="hint") return false;
    const overlaps=e.window ? Date.parse(e.window[1])>now && Date.parse(e.window[0])<end :
      e.time>now && e.time<=end;
    return overlaps && !signals.some(later=>later.reported>e.reported &&
      (["cancelled","done","announced"].includes(later.kind) || (weight && later.pause)) &&
      (!e.plan || !later.plan || later.plan===e.plan));
  });
  if (hint) return {percent:fresh(hint) ? 50 : 35,reason:"Есть намёк на сброс в ближайшие 24 часа"};

  // Compare equal 24-hour intervals, even when local days change length.
  const first=signals.findLast(e=>e.kind!=="pause")?.reported ?? now;
  const span=Math.min(28,Math.floor((now-first)/DAY));
  if (span<7) return {percent:null,reason:"Пока мало данных для оценки"};
  const hits=new Set();
  for (const e of signals) {
    const age=now-(e.time ?? e.reported);
    if (e.kind==="done" && age>=0 && age<span*DAY) hits.add(Math.floor(age/DAY));
  }
  // Laplace smoothing avoids certainty from a short run of days. Round to 5 pp.
  const mean=(hits.size+1)/(span+2);
  const percent=5*Math.round(20*mean);
  if (weight) {
    const adjusted=Math.max(1,Math.round(percent-0.30*percent*weight));
    if (adjusted<percent) {
      return {percent:adjusted,baseline:percent,
        reason:`Тибо упомянул паузу. Оценка по истории — ${percent}%`};
    }
  }
  // One standard deviation of the same Beta(k+1, n-k+1) model. This
  // illustrates sampling uncertainty, not the accuracy of the public feed.
  const sd=Math.sqrt(mean*(1-mean)/(span+3));
  const range=[mean-sd,mean+sd].map(p=>Math.round(100*p));
  return {percent,range,reason:`Сбросы отмечены в ${hits.size} из последних ${span} суток`};
}

// Coordinates use a 270° sweep centred on twelve o'clock.
const angle=p=>-135+2.7*p;
function point(p,r) {
  const rad=angle(p)*Math.PI/180;
  return [160+r*Math.sin(rad),160-r*Math.cos(rad)];
}
function arc(from,to) {
  return `M${point(from,110)} A110 110 0 ${to-from>200/3 ? 1 : 0} 1 ${point(to,110)}`;
}

function scale() {
  const ticks=Array.from({length:41},(_,i)=>{
    const main=i%10===0;
    const length=main ? 14 : i%2===0 ? 9 : 6;
    return `<path d="M160 26v${length}" stroke-width="${main?4:i%2===0?2.9:2}" transform="rotate(${angle(i*2.5)} 160 160)"/>`;
  });
  return `<svg class="dial" viewBox="0 0 320 320" aria-hidden="true">
    <defs>
      <linearGradient id="brass" x2="78%" y2="100%">
        <stop stop-color="#ffedbd"/><stop offset=".23" stop-color="#e6ba71"/>
        <stop offset=".5" stop-color="#ba8139"/><stop offset=".7" stop-color="#ffe4a3"/>
        <stop offset="1" stop-color="#9f6323"/>
      </linearGradient>
      <linearGradient id="bezel" x2="60%" y2="96%">
        <stop stop-color="#c88a37"/><stop offset=".32" stop-color="#ffe3a2"/>
        <stop offset=".61" stop-color="#d19b49"/><stop offset=".92" stop-color="#ad722e"/>
        <stop offset="1" stop-color="#cf9139"/>
      </linearGradient>
      <linearGradient id="lip" x2="34%" y2="100%">
        <stop stop-color="#754317"/><stop offset=".35" stop-color="#b77c33"/>
        <stop offset=".8" stop-color="#f8d894"/><stop offset="1" stop-color="#fff0ba"/>
      </linearGradient>
      <radialGradient id="enamel" cx="47%" cy="36%" r="65%">
        <stop stop-color="var(--face)"/><stop offset=".73" stop-color="var(--face-mid)"/>
        <stop offset="1" stop-color="var(--face-edge)"/>
      </radialGradient>
      <radialGradient id="cap" cx="35%" cy="27%" r="74%">
        <stop stop-color="#fff1bc"/><stop offset=".4" stop-color="#eabf77"/>
        <stop offset=".77" stop-color="#d29440"/><stop offset="1" stop-color="#945319"/>
      </radialGradient>
      <pattern id="bands" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(42)">
        <rect width="10" height="10" fill="var(--band)"/>
        <rect width="4" height="10" fill="var(--stripe)"/>
      </pattern>
      <linearGradient id="glass" x2="0" y2="100%">
        <stop stop-color="white" stop-opacity=".85"/><stop offset="1" stop-color="white" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <circle cx="160" cy="160" r="158.5" stroke="#996024" stroke-width="1.5" fill="url(#brass)"/>
    <circle cx="160" cy="160" r="155" stroke="#ffe0a2" stroke-width=".8" fill="url(#bezel)"/>
    <circle cx="160" cy="160" r="145" stroke="#9c6528" stroke-opacity=".5" fill="url(#lip)"/>
    <circle cx="160" cy="160" r="140" fill="url(#enamel)"/>
    <g class="scale" stroke="currentColor" stroke-linecap="round">${ticks.join("")}</g>
    <g fill="none">
      <path d="${arc(0,100)}" stroke="var(--track)" stroke-width="15"/>
      <path class="signal" stroke="var(--stripe)" stroke-width="15"/>
      <circle class="baseline" r="8" fill="var(--face)" stroke="var(--bounds)" stroke-width="5" visibility="hidden"/>
      <g class="band">
        <path stroke="var(--stripe)" stroke-width="17"/>
        <path stroke="url(#bands)" stroke-width="14"/>
      </g>
    </g>
    <g class="dial-type" text-anchor="middle">
      <text class="dial-value" x="160" y="239">—</text>
      <g class="legends">
        <text class="half" x="160" y="89">50</text>
        <text x="104" y="271">0</text><text x="211" y="271">100</text>
      </g>
    </g>
    <g class="mechanism">
      <g class="needle">
        <g class="dial-tap">
          <path d="M160 42 166 177a6 6 0 1 1-12 0Z" fill="var(--hand)"/>
        </g>
      </g>
      <circle cx="160" cy="160" r="14" fill="url(#cap)" stroke="#87541e"/>
      <circle cx="160" cy="160" r="3.3" fill="#88501e" stroke="#ffdfa1" stroke-width=".8"/>
    </g>
    <path class="glint" fill="url(#glass)" d="M36 139Q50 44 154 29Q85 51 36 139Z"/>
  </svg>`;
}

export function mountGauge(button) {
  button.innerHTML='<span class="dial-label">Шанс за 24 ч<i class="dial-reload" aria-hidden="true">'+
    icon("refresh",14)+'</i></span>'+scale();
  const value=button.querySelector(".dial-value");
  const strokes=button.querySelectorAll(".band path");
  const signal=button.querySelector(".signal");
  const marker=button.querySelector(".baseline");
  return ({percent,range,reason,baseline},stale)=>{
    const empty=percent===null;
    const label=empty ? "—" : percent+"%";
    const interval=range ? ` Разброс по истории — ${range[0]}–${range[1]}%.` : "";
    const title=(empty ? "" : "Оценка на 24 часа — "+label+". ")+reason+"."+interval+
      (stale ? " Данные могут устареть." : "")+" Нажмите, чтобы обновить.";
    button.title=title;
    button.setAttribute("aria-label","Обновить шанс внепланового сброса. "+title);
    button.classList.toggle("no-reading",empty);
    button.classList.toggle("stale",stale);
    button.style.setProperty("--angle",angle(percent ?? 0)+"deg");
    value.textContent=label;
    marker.setAttribute("visibility",baseline ? "visible" : "hidden");
    if (baseline) {
      const [x,y]=point(baseline,110);
      marker.setAttribute("cx",x);
      marker.setAttribute("cy",y);
    }
    button.querySelector(".half").style.visibility=
      Math.abs(percent-50)<10 ? "hidden" : "visible";
    signal.setAttribute("d",empty || range ? "" : arc(0,percent));
    for (const stroke of strokes) stroke.setAttribute("d",range ? arc(...range) : "");
  };
}
