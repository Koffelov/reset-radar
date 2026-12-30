// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {icon, pixel} from "./art.mjs";
import {forecast, parts, plus, day, HOUR, DAY, personal, mainTimer} from "./forecast.mjs?v=4";
import {cachedObservation, checkObservation, mergeObservation} from "./observations.mjs?v=3";
import {timerMarkup, weekMarkup, drawTime} from "./timer.mjs?v=2";
import {animateDigits} from "./transitions.mjs";
import {mountFinale, timeLeft} from "./countdown.mjs?v=2";
import {renderHistory} from "./insights.mjs?v=5";
import {estimate24, mountGauge} from "./gauge.mjs?v=5";
import {watchPresence} from "./presence.mjs?v=2";
import {createRecap} from "./recap.mjs?v=2";
import {renderRecap} from "./recap-view.mjs?v=2";

const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const authors = {
  thsottiaux: ["Tibo","T"],
  OpenAIDevs: ["OpenAI Developers","OD"],
  OpenAI: ["OpenAI","O"]
};
const labels = {
  done: "Состоялся", announced: "Анонсирован", hint:"Возможен",
  quiet:"Нет данных", elapsed:"Срок прошёл", cancelled:"Снят"
};
const zones = {
  "Europe/Kaliningrad":"Калининград", "Europe/Moscow":"Москва", "Europe/Samara":"Самара",
  "Asia/Yekaterinburg":"Екатеринбург", "Asia/Omsk":"Омск", "Asia/Novosibirsk":"Новосибирск",
  "Asia/Krasnoyarsk":"Красноярск", "Asia/Irkutsk":"Иркутск", "Asia/Yakutsk":"Якутск",
  "Asia/Vladivostok":"Владивосток", "Asia/Magadan":"Магадан", "Asia/Kamchatka":"Камчатка",
  "Europe/Minsk":"Минск", "Europe/Kiev":"Киев", "Europe/Kyiv":"Киев", "Asia/Almaty":"Алматы",
  "Asia/Tashkent":"Ташкент", "Asia/Dubai":"Дубай", "Europe/Berlin":"Берлин", "Europe/London":"Лондон",
  "Asia/Tokyo":"Токио", "America/New_York":"Нью-Йорк", "America/Los_Angeles":"Лос-Анджелес", UTC:"UTC"
};
const device = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const allowed = new Set([device, ...Object.keys(zones), ...(Intl.supportedValuesOf?.("timeZone") || [])]);
const city = z => zones[z] || z.split("/").pop().replaceAll("_", " ");
const read = k => { try { return localStorage.getItem("radar."+k); } catch { return null; } };
const save = (k,v) => { try { localStorage.setItem("radar."+k,v); } catch { toast("Сохранено только до закрытия страницы"); } };
let zone = allowed.has(read("zone")) ? read("zone") : device;
const readSettings = () => ({week:Number(read("week")) || 0, weekSynced:Number(read("weekSynced")) || 0,
  short:Number(read("short")) || 0});
let settings = readSettings();
let report = {posts:[],sources:{}}, model, times, lastDay, lastMinute, active = "all", toastId, loading = false;
let baseReport = report, observation = cachedObservation();
let lastCheck = 0, heroTarget, reading;
const drawGauge=mountGauge($("gauge"));
const finale=mountFinale();
const recap=createRecap();
let feedOffline=false;
const date = (ms, options = {day:"numeric",month:"long"}, z=zone) =>
  new Intl.DateTimeFormat("ru-RU",{...options,timeZone:z}).format(ms);
const clock = ms => parts(ms, zone).substring(11);
const stamp = ms => date(ms) + ", " + clock(ms);
function timerStamp(timer) {
  const seconds=new Date(timer.time).getUTCSeconds();
  return stamp(timer.time)+(seconds && !timer.estimated ? ":"+String(seconds).padStart(2,"0") : "");
}
const offset = (z, ms=Date.now()) => new Intl.DateTimeFormat("en",{timeZone:z,timeZoneName:"shortOffset"})
  .formatToParts(ms).find(x=>x.type==="timeZoneName").value.replace("GMT","UTC");
const link = (post, text="Пост в X") => `<a class="source" href="https://x.com/${esc(post.author)}/status/${esc(post.id)}" target="_blank" rel="noopener">${text} ${icon("arrow",15)}</a>`;
function toast(text,duration=3200) {
  $("toast").textContent=text;
  $("toast").hidden=false;
  clearTimeout(toastId);
  toastId=setTimeout(()=>$("toast").hidden=true,duration);
}
function setDates(week, short, origin="manual") {
  settings = {week, short, weekSynced:week && origin==="codex" ? Date.now() : 0};
  if (week || short) {
    save("weekSynced",settings.weekSynced);
    save("week",week);
    save("short",short);
  } else {
    try {
      localStorage.removeItem("radar.week");
      localStorage.removeItem("radar.weekSynced");
      localStorage.removeItem("radar.short");
    } catch { toast("Хранилище браузера недоступно"); }
  }
  recap.update(null,settings,Date.now(),origin);
}
function applyFragment() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("week") && !params.has("short")) return;
  const now=Date.now();
  function valid(key, len) {
    const n=Number(params.get(key))*1000;
    return n > now && n <= now+len+60000 && Number.isSafeInteger(n) ? n : 0;
  }
  const week=valid("week",7*DAY), short=valid("short",5*HOUR);
  if (week || short) {
    setDates(week,short,"codex");
    toast("Личные даты Codex сохранены в этом браузере");
  } else toast("Срок из ссылки истёк. Обновите личные даты.");
  history.replaceState(null,"",location.pathname);
}
function showZone() {
  window.dispatchEvent(new CustomEvent("radar:zone",{detail:zone}));
  $("zoneBtn").innerHTML=`${icon("globe",19)} <span class="city">${esc(city(zone))}</span><span class="utc">${offset(zone)}</span>${icon("down",15)}`;
  $("zoneBtn").title=city(zone)+" · "+offset(zone);
}
function zoneOptions() {
  const list=[...allowed].filter(z=>z!==device && (z!=="Europe/Kyiv" || !allowed.has("Europe/Kiev")));
  $("zone").replaceChildren(new Option("Авто · "+city(device)+" ("+offset(device)+")", "auto"));
  for (const z of list) {
    try { $("zone").add(new Option(`${city(z)} · ${offset(z)}`,z)); } catch {}
  }
  $("zone").value = zone===device ? "auto" : zone;
  $("cityTheme").checked = $("autoTheme").checked;
}
function showModal(id) {
  if (id==="zoneModal") zoneOptions();
  document.querySelector("dialog[open]")?.close();
  $(id).showModal();
}
const audience = document.createElement("span");
audience.className = "kicker waiters";
audience.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 4 5v1"/></svg><span><span class="right-now">Сейчас </span>ждут</span><strong>…</strong>';
const presenceVerb = audience.querySelector(".right-now").nextSibling;
watchPresence(value => {
  audience.hidden = value === false;
  presenceVerb.data = value % 10 === 1 && value % 100 !== 11 ? "ждёт" : "ждут";
  audience.lastElementChild.textContent = value === undefined ? "…" : value || "—";
  audience.title = value === null ? "Счётчик временно недоступен" : "Сколько браузеров сейчас показывают прогноз, включая ваш. Число приблизительное.";
});
function hero(now) {
  const {today,latest} = model;
  const next=mainTimer(model,times,now);
  heroTarget=next;
  let body, timer, label="Лимиты Codex";
  if(next?.key==="week") {
    label=next.estimated ? "Codex · Оценка" : "Мой лимит Codex";
    body=`<h1 class="weekly-title">Недельный <em>сброс</em></h1>
      <p class="when">${icon("calendar",20)} ${timerStamp(next)} <span>·</span> ${offset(zone,next.time)}</p>`;
    timer=`<div id="count" class="weekly" role="timer" aria-label="До недельного сброса">${weekMarkup}</div>`;
  } else if(next) {
    const target=day(next.time,zone);
    const title=target===today ? "сегодня" : target===plus(today,1) ? "завтра" : date(next.time);
    label += next.plan ? " · "+esc(next.plan) : " · Анонс";
    body=`<h1>Ресет <em>${title}</em></h1>
      <p class="when">${icon("calendar",20)} ${date(next.time)}, до ${clock(next.time)} <span>·</span> ${offset(zone,next.time)}</p>`;
    timer=`<div id="count" role="timer" aria-label="До указанного срока">
        ${timerMarkup}
      </div>`;
  } else {
    let title="Пока без анонса", copy="Команда OpenAI пока не назвала дату следующего сброса.";
    if (latest?.kind==="announced" && latest.window) { title="Сброс анонсирован"; copy=latest.summary; }
    else if (!report.attempted) { title="Нет свежих данных"; copy="Попробуйте обновить сводку. Личный календарь доступен и без неё."; }
    else if(latest?.kind==="done") { title="Ресет состоялся"; copy=latest.summary+" Нового срока пока нет."; }
    else if(latest?.kind==="hint") { title="Ресет возможен"; copy=latest.summary; }
    else if(latest?.kind==="cancelled") { title="Планы изменились"; copy=latest.summary; }
    body=`<h1 class="long">${title}</h1><p class="copy">${esc(copy)}</p>`;
    timer=`<button class="more" data-open="about">Как устроен прогноз ${icon("right",16)}</button>`;
  }
  $("timerSlot").innerHTML=timer;
  $("heroIntro").innerHTML=`<div class="hero-meta"><div class="kicker"><i></i>${label}</div></div>${body}`;
  $("heroIntro").firstElementChild.append(audience);
  updateTimer(now);
}
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
function showPixels(el, previous) {
  animateDigits(el, previous, "pixels");
}
function updateTimer(now) {
  const count = $("count");
  if (!heroTarget || !count) return;
  const animate = !reducedMotion.matches && !$("forecastPage").hidden && !$("finale").open;
  drawTime(count,timeLeft(heroTarget.time,now),animate ? showPixels : undefined);
}
function updateGauge(now) {
  reading=estimate24(model,report.sources,now);
  const stale=feedOffline || Object.values(report.sources).some(src=>
    !src.ok || !(now-Date.parse(src.checked)<3*HOUR));
  drawGauge(reading,stale);
}
const shortMonths = ["янв","фев","мар","апр","мая","июн","июл","авг","сен","окт","ноя","дек"];
const weekdays = ["Вс","Пн","Вт","Ср","Чт","Пт","Сб"];
function localItems(key) { return times.filter(t=>day(t.time,zone)===key); }
function week() {
  $("days").innerHTML=Array.from({length:7},(_,i)=>{
    const key=plus(model.today,i);
    const d=new Date(key);
    const head=i===0?"Сегодня":i===1?"Завтра":weekdays[d.getUTCDay()];
    const a=model.days.get(key)?.[0];
    const kind=a?.kind || "quiet";
    const local=localItems(key);
    return `<button class="day ${kind}" data-day="${key}" aria-haspopup="dialog">
      ${local.length ? '<span class="localmark" aria-label="Личный сброс">'+icon("clock",14)+'</span>' : ""}
      <b>${head}</b><span class="daydate">${d.getUTCDate()} ${shortMonths[d.getUTCMonth()]}</span>
      <span class="sprite">${pixel(kind)}</span><strong>${local.length && !a ? "По графику" : a?.kind==="done" && a.plan && a.plan.length<6 ? "Сброс "+esc(a.plan) : labels[kind]}</strong>
    </button>`;
  }).join("");
}
function details(key) {
  const items=model.days.get(key)||[];
  const local=localItems(key);
  let title=date(Date.parse(key),{weekday:"long",day:"numeric",month:"long"},"UTC");
  $("detail").innerHTML=`<h2 id="dayTitle">${title[0].toUpperCase()+title.slice(1)}</h2>` +
    items.map(e=>`<div class="explain"><div>${pixel(e.kind)}</div><div><h3>${labels[e.kind]}${e.kind==="announced" ? (e.at ? " · до "+clock(e.time) : " · без точного часа") : e.via ? " · замер в "+clock(e.time) : ""}</h3>
      <p>${e.kind==="elapsed"?"Сброс планировали провести до "+clock(e.time)+".":esc(e.summary)}</p>
      ${e.window ? '<p>Возможное окно по местному времени — с '+stamp(Date.parse(e.window[0]))+' до '+stamp(Date.parse(e.window[1]))+'.</p>' : ''}
      ${link(e.post,"Открыть пост")}</div></div>`).join("") +
    (!items.length ? '<p>На этот день пока нет публичного анонса. Это не исключает внеплановый сброс.</p>' : "") +
    local.map(t=>`<p><strong>${t.label} · ${clock(t.time)}</strong><br>${t.estimated?"Предварительно по недельному циклу":"Из личного расписания"}</p>`).join("");
  showModal("dayModal");
}
function avatar(handle) {
  const url=report.sources[handle]?.avatar;
  const valid=typeof url==="string" && /^https:\/\/pbs\.twimg\.com\/profile_images\/[0-9]{1,20}\/[A-Za-z0-9_-]{1,64}_normal\.(?:jpg|png)$/.test(url);
  const image=valid ? `<img alt="" width="40" height="40" referrerpolicy="no-referrer" crossorigin="anonymous" decoding="async" src="${url}" srcset="${url.replace(/_normal\./,"_bigger.")} 1.5x">` : "";
  return `<span aria-hidden="true" class="avatar av-${handle}">${authors[handle][1]}${image}</span>`;
}
function feed(historyPage) {
  const entries = historyPage ? report.posts.filter(p=>active==="all" || p.events.some(e=>e.kind===active)) : report.posts.slice(0,3);
  $("posts").innerHTML=entries.map(p=>{
    const author=esc(authors[p.author][0]);
    const summaries=p.events.filter(e=>!historyPage || active==="all" || e.kind===active).map(e=>{
      const at=e.at ? Date.parse(e.at) : null;
      let note="";
      if (e.kind==="announced" && at) note=` Срок — ${date(at)}, до ${clock(at)}.`;
      if (e.kind==="announced" && e.window) {
        const [start,end]=e.window.map(value=>Date.parse(value));
        const done=model.signals.find(d=>d.kind==="done" && (!d.plan || d.plan===e.plan) &&
          (d.time ?? d.reported)>=start && (d.time ?? d.reported)<end);
        if (done) return "Обещанный сброс зафиксирован "+stamp(done.time ?? done.reported)+".";
        note=` В вашем часовом поясе — с ${stamp(start)} до ${stamp(end)}.`;
      }
      if (e.kind==="done" && e.via && at) note=` Время замера — ${stamp(at)}.`;
      return esc(e.summary)+note;
    }).join(" ");
    return `<article>
      <div class="postHead">${avatar(p.author)}<div class="by"><b>${author}</b><span>@${esc(p.author)}</span></div>
        <span class="posted">${stamp(Date.parse(p.published))}</span></div>
      <p>${summaries}</p>${link(p,"Читать в X")}
    </article>`;
  }).join("") || '<div class="empty">В этой категории пока нет постов.</div>';
}
function sources(now) {
  const list=Object.keys(authors);
  const live=observation.checked && Math.abs(now-observation.checked)<10*60000;
  $("sources").innerHTML=list.map(handle=>{
    const src=report.sources[handle];
    const ok=src?.ok && now-Date.parse(src.checked)<3*HOUR;
    const desc=src?.checked?"Проверено "+stamp(Date.parse(src.checked))+" · "+src.via:"Нет данных";
    return `<a href="https://x.com/${handle}" target="_blank" rel="noopener" title="${esc(desc)}">
      ${avatar(handle)}<div><b>${authors[handle][0]}</b><span>@${handle}</span></div>
      <i class="state ${ok?"ok":""}" aria-label="${ok?"Доступен":"Задержка"}"></i>${icon("arrow",16)}</a>`;
  }).join("") + `<a href="https://codex.lunarwerx.com/" target="_blank" rel="noopener noreferrer">
    <span class="avatar" aria-hidden="true">${icon("clock",21)}</span>
    <div><b>LunarWerx</b><span>${live ? "Замеры на "+clock(observation.checked) : "Замеры сбросов"}</span></div>
    <i class="state ${live?"ok":""}" aria-label="${live?"Доступен":"Нет свежего замера"}"></i>${icon("arrow",16)}</a>`;
  const last = Date.parse(report.attempted);
  const stale=list.filter(handle=>!report.sources[handle]?.ok);
  $("checked").textContent=last ? "Проверено "+(day(last,zone)===day(now,zone)?"в "+clock(last):stamp(last)) : "Обновить";
  const issue=!last ? (loading ? "" : "Сводка недоступна. Попробуйте обновить данные.") :
    now-last>3*HOUR ? `Последняя проверка X — ${stamp(last)}. ${live ? "Замеры LunarWerx обновлены в "+clock(observation.checked)+"." : "Новая сводка задерживается. Через минуту проверим снова."}` :
    stale.length ? "Не удалось обновить "+stale.map(h=>"@"+h).join(", ")+". Сохранены предыдущие данные." : "";
  $("warning").textContent=issue;
  $("warning").hidden=!issue;
}
function showRecap() {
  const unread=recap.items.filter(item=>item.unread);
  $("newCount").textContent=unread.length;
  $("newCount").hidden=$("recapPrompt").hidden=!unread.length;
  $("mobileNav").classList.toggle("has-news",!!unread.length);
  $("recapHighlight").textContent=unread.length ? unread[0].title+(unread.length>1 ? " · ещё "+(unread.length-1) : "") : "";
  if (!$("recapPage").hidden) renderRecap($("recapPage"),recap.items,zone,{...recap.meta,offline:feedOffline});
}
function route() {
  const historyPage=location.hash==="#history";
  const news=location.hash==="#recap";
  $("forecastPage").hidden=historyPage || news;
  $("recapPage").hidden=!news;
  $("sourceFeed").hidden=news;
  showRecap();
  $("historyPage").hidden=!historyPage;
  $("all").hidden=historyPage;
  if (historyPage) renderHistory($("resetHistory"),report,zone,Date.now());
  $("nav").querySelectorAll("a").forEach(a=>{
    if (a.hash===(historyPage?"#history":news?"#recap":"#forecast")) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-kind]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.kind===active));
  feed(historyPage);
}
function render() {
  const now=Date.now();
  report=mergeObservation(baseReport,observation.record,now);
  model=forecast(report.posts,now,zone);
  times=personal(settings,now,model.reset);
  const staleWeek=settings.week && !times.some(t=>t.key==="week");
  recap.update(report,staleWeek ? {...settings,week:0} : settings,now);
  lastMinute=Math.floor(now/60000);
  lastDay=model.today;
  showZone();
  hero(now);
  $("removeDates").hidden=!settings.week && !settings.short;
  finale.sync(now,model.next,times);
  week();
  updateGauge(now);
  sources(now);
  route();
}
function explainGauge(offline=false) {
  if (!reading) return;
  const range=reading.range ? ` (${reading.range[0]}–${reading.range[1]}%)` : "";
  const prefix=reading.percent===null ? "" : "Оценка "+reading.percent+"%"+range+". ";
  const checked=Date.parse(report.attempted);
  const when=checked && (day(checked,zone)===day(Date.now(),zone) ? clock(checked) : stamp(checked));
  const status=offline ? " Не удалось обновить сводку." : when ? " Сводка за "+when+"." : "";
  toast(prefix+reading.reason+"."+status,reading.baseline ? 5500 : 4000);
}
async function refresh(trigger="auto") {
  if (loading) {
    if (trigger==="gauge") explainGauge();
    return;
  }
  const manual=trigger!=="auto";
  loading=true;
  $("reload").classList.add("spin");
  $("gauge").setAttribute("aria-busy","true");
  if (manual && !reducedMotion.matches) {
    $("gauge").querySelector(".dial-reload").animate(
      [{transform:"rotate(0)"},{transform:"rotate(360deg)"}],{duration:540,easing:"ease-in-out"});
    if(trigger==="gauge") {
      $("gauge").querySelector(".dial-tap").animate(
        [0,5,-3,1.5,-.5,0].map(deg=>({transform:`rotate(${deg}deg)`})),
        {duration:640,easing:"ease-out"});
    }
  }
  const before=observation.record?.at;
  const measurement=checkObservation().then(value=>{
    const newCheck=value.checked!==observation.checked;
    const pauseChanged=value.record?.pause!==observation.record?.pause;
    observation=value;
    if (observation.record?.at!==before || pauseChanged) render();
    else if (newCheck && baseReport.attempted) sources(Date.now());
  });
  try {
    const revision=manual ? Date.now() : Math.floor(Date.now()/60000);
    const response=await fetch("./data.json?rev="+revision,{cache:"no-store",signal:AbortSignal.timeout(12000)});
    if(!response.ok) throw Error();
    const incoming=await response.json();
    if(incoming.schema!==1 || !Array.isArray(incoming.posts) || !incoming.sources || !Number.isFinite(Date.parse(incoming.attempted))) throw Error();
    const changed=!baseReport.attempted || incoming.attempted>baseReport.attempted;
    if(!baseReport.attempted || incoming.attempted >= baseReport.attempted) baseReport=incoming;
    feedOffline=false;
    render();
    await measurement;
    if (trigger==="gauge") explainGauge();
    else if(manual) toast(changed || observation.record?.at!==before ? "Сводка обновлена":"Новых данных пока нет");
  } catch {
    feedOffline=true;
    await measurement;
    render();
    if (trigger==="gauge") explainGauge(true);
    else if (manual) toast("Не удалось обновить сводку. Проверьте подключение.");
    $("warning").textContent=report.attempted || observation.record ? "Сводка из X недоступна. Показываем последние данные." : "Не удалось загрузить прогноз. Проверьте подключение и нажмите «Обновить».";
    $("warning").hidden=false;
  } finally {
    lastCheck=Date.now();
    loading=false;
    $("gauge").removeAttribute("aria-busy");
    setTimeout(()=>$("reload").classList.remove("spin"),450);
  }
}
function tick() {
  const now=Date.now();
  if (document.hidden) return;
  if (location.hash==="#demo") {
    history.replaceState(null,"",location.pathname);
    finale.preview();
  }
  const delayed=report.attempted && now-Date.parse(report.attempted)>3*HOUR;
  if (now-lastCheck>(delayed ? 1 : 5)*60000) refresh();
  if(!model) {
    if (settings.week || settings.short) render();
    return;
  }
  if (heroTarget?.time<=now || model.next?.time<=now || day(now,zone)!==lastDay || times.some(t=>t.time<=now) ||
      model.signals.some(e=>e.window && Date.parse(e.window[1])<=now)) render();
  else if (Math.floor(now/60000)!==lastMinute) {
    lastMinute=Math.floor(now/60000);
    updateGauge(now);
    if (report.attempted && now-Date.parse(report.attempted)>3*HOUR) sources(now);
  }
  updateTimer(now);
  finale.sync(now,model.next,times);
}
function menu(show) {
  $("nav").classList.toggle("open",show);
  $("mobileNav").setAttribute("aria-expanded",show);
  $("mobileNav").innerHTML=icon(show?"close":"menu",20);
}
document.querySelectorAll("[data-icon]").forEach(el=>el.innerHTML=icon(el.dataset.icon));
$("legend").innerHTML=[
  ["announced","Анонсирован","Автор объявил сброс. Таймер включается, если указан точный срок."],
  ["done","Состоялся","О сбросе сообщил автор или его зафиксировали при проверке лимитов. Время обновления на вашем аккаунте может отличаться."],
  ["hint","Возможен","В посте есть намёк на сброс или продолжение серии. Точное время неизвестно."],
  ["quiet","Нет данных","Постов с указанием на этот день пока нет."]
].map(([kind,title,desc])=>`<div class="explain"><div>${pixel(kind)}</div><div><h3>${title}</h3><p>${desc}</p></div></div>`).join("");
$("applyZone").onclick=()=>{
  const value=$("zone").value;
  if ($("cityTheme").checked !== $("autoTheme").checked) {
    $("autoTheme").checked = $("cityTheme").checked;
    $("autoTheme").dispatchEvent(new Event("change"));
  }
  zone=value==="auto"?device:value;
  save("zone",value);
  $("zoneModal").close();
  render();
};
$("removeDates").onclick=()=>{
  setDates(0,0);
  $("about").close();
  render();
  toast("Личные даты удалены");
};
$("gauge").onclick=()=>refresh("gauge");
$("reload").onclick=()=>refresh("calendar");
// On a high-density screen retry the standard thumbnail before showing initials.
document.addEventListener("error",event=>{
  const img=event.target;
  if (!img.matches?.(".avatar img")) return;
  if (img.hasAttribute("srcset") && img.currentSrc!==img.src) img.removeAttribute("srcset");
  else img.remove();
},true);
document.addEventListener("click",ev=>{
  const target=ev.target;
  const btn=target.closest("button");
  if (btn?.id==="mobileNav") return menu(!$("nav").classList.contains("open"));
  if ($("nav").classList.contains("open")) menu(false);
  if(target.tagName==="DIALOG") {
    const r=target.getBoundingClientRect();
    if(ev.clientX<r.left || ev.clientX>r.right || ev.clientY<r.top || ev.clientY>r.bottom) target.close();
  }
  if (!btn) return;
  if (btn.id==="readRecap") {
    recap.markRead();
    showRecap();
    toast("Все изменения отмечены как прочитанные");
  }
  if (btn.hasAttribute("data-close")) btn.closest("dialog").close();
  if (btn.dataset.open) showModal(btn.dataset.open);
  if (btn.dataset.day) details(btn.dataset.day);
  if (btn.dataset.kind) { active=btn.dataset.kind; route(); }
});
window.addEventListener("keydown",ev=>{if(ev.key==="Escape") menu(false);});
window.addEventListener("hashchange",()=>{
  if (location.hash==="#demo") {
    tick();
    route();
    return;
  }
  applyFragment();
  active="all";
  render();
  window.scrollTo(0,0);
});
document.addEventListener("visibilitychange",tick);
applyFragment();
function syncSettings() {
  settings = readSettings();
  zone = allowed.has(read("zone")) ? read("zone") : device;
  if (model) render();
}
window.addEventListener("storage", event => {
  if (recap.onStorage(event)) showRecap();
  if (!event.key || ["radar.week","radar.weekSynced","radar.short","radar.zone"].includes(event.key)) syncSettings();
  if (event.key==="radar.observation") {
    observation=cachedObservation();
    if (model) render();
  }
});
window.addEventListener("pageshow",event => { if (event.persisted) syncSettings(); });
$("expandWeek").onclick=()=>{
  const expanded=$("forecastRow").classList.toggle("expanded");
  $("expandWeek").setAttribute("aria-expanded",expanded);
  $("expandWeek").innerHTML=icon(expanded?"close":"calendar",16)+(expanded?"Свернуть":"Все 7 дней");
  if (!expanded) $("forecastRow").scrollLeft=0;
};
showZone();
if (location.hash==="#recap") route();
tick();
function nextTick() {
  setTimeout(()=>{tick(); nextTick();},1008-Date.now()%1000);
}
nextTick();
