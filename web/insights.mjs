// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {forecast, HOUR, parts, plus} from "./forecast.mjs";
import {icon, pixel} from "./art.mjs";

const dateFormat = options => new Intl.DateTimeFormat("ru-RU", {timeZone:"UTC", ...options});
const dayLabel = dateFormat({day:"numeric", month:"long"});
const monthLabel = dateFormat({month:"long"});
const shortDay = dateFormat({day:"numeric", month:"short"});
const plurals = new Intl.PluralRules("ru-RU");
const caption = {done:"Сброс подтверждён", announced:"Объявлен сброс", elapsed:"Срок прошёл",
  cancelled:"Сброс отменён", hint:"Сброс возможен", quiet:"Недостаточно данных"};
const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const clock = (ms,zone) => parts(ms,zone).slice(11);

function source(post) {
  if (!["thsottiaux","OpenAIDevs","OpenAI"].includes(post.author) || !/^\d{1,22}$/.test(post.id)) return "";
  return `<a class="rr-source" href="https://x.com/${post.author}/status/${post.id}" target="_blank" rel="noopener noreferrer">@${post.author} ${icon("arrow",14)}</a>`;
}

// Reuse the week view's reconciliation of corrections, cancellations and confirmations.
// Only an active, dated announcement can support a high rating.
export function likelihoodModel(report, zone, now) {
  const {today, days} = forecast(report.posts, now, zone);
  return [0,1,2].map(offset => {
    const key = plus(today,offset);
    const events = (days.get(key) || []).filter(e => e.kind !== "hint" || !e.at || e.time > now);
    const event = events[0];
    const kind = event?.kind || "quiet";
    const src = report.sources?.[event?.post.author];
    const age = now - Date.parse(src?.checked);
    const fresh = src?.ok && age >= 0 && age < 3*HOUR;
    const level = kind === "announced" ? (fresh ? "high" : "dated") : kind;
    const title = level === "high" ? "Высокая" : caption[kind];
    return {key, kind, events, title, level};
  });
}

function eventLine(e,zone) {
  if (e.kind === "announced") return `до ${clock(e.time,zone)}`;
  if (e.kind === "done") return `пост в ${clock(e.reported,zone)}`;
  if (e.kind === "elapsed") return "подтверждения пока нет";
  return "";
}

function signal(level) {
  return `<svg class="rr-signal" data-level="${level}" aria-hidden="true" viewBox="0 0 11 11" shape-rendering="crispEdges">
    <path d="M0 8h3v3H0z"/>
    <path d="M4 8h3v3H4z M4 4h3v3H4z"/>
    <path d="M8 8h3v3H8z M8 4h3v3H8z M8 0h3v3H8z"/>
  </svg>`;
}

function eventView(e, zone, outlook) {
  const line = [e.plan, eventLine(e,zone)].filter(Boolean).map(esc).join(" · ");
  const text = e.kind === "elapsed" ? `Анонсированный срок — ${clock(e.time,zone)}. Выполнение сброса не подтверждено.` : e.summary;
  const indicator = outlook && ["announced","hint"].includes(e.kind) ? signal(outlook.level) : pixel(e.kind);
  return `<div class="rr-event" data-status="${e.kind}">
    ${indicator}
    <div><h3>${outlook?.title || caption[e.kind]}${line ? ` <span>· ${line}</span>` : ""}</h3>
      <p>${esc(text)}</p>
      ${source(e.post)}
    </div>
  </div>`;
}

export function renderLikelihood(root, report, zone, now) {
  const days = likelihoodModel(report,zone,now);
  const preferred = days.find(d => d.kind === "announced") || days[0];
  const selected = days.find(d => d.key === root.dataset.outlook) || preferred;
  const labels = ["Сегодня","Завтра",shortDay.format(Date.parse(days[2].key)).replace(".","")];
  const explanation = root.dataset.explanation === "true";
  root.innerHTML = `<div class="rr-choice">
    <h2>Вероятность сброса</h2>
    <div class="rr-switch" role="group" aria-label="День прогноза">
      ${days.map((d,i)=>`<button data-outlook="${d.key}" aria-pressed="${d===selected}">${labels[i]}</button>`).join("")}
    </div>
  </div>
  <div class="rr-verdict" aria-live="polite">
    ${selected.events.length ? selected.events.map((e,i)=>eventView(e,zone,i===0 ? selected : null)).join("") :
      `<div class="rr-event">${signal("quiet")}<div><h3>${selected.title}</h3><p>На ${dayLabel.format(Date.parse(selected.key))} пока нет публичного анонса. Внеплановый сброс всё ещё возможен.</p></div></div>`}
  </div>
  <button class="rr-help" aria-controls="rr-method" aria-expanded="${explanation}">${icon("help",16)} Как оцениваем</button>
  <p id="rr-method" ${explanation ? "" : "hidden"}>Одна ступенька означает намёк, две — анонс со сроком. Полную шкалу показываем, если за последние три часа удалось проверить источник анонса. Для оценки в процентах данных недостаточно. Личное расписание на прогноз не влияет.</p>`;
  root.onclick = ev => {
    const help = ev.target.closest(".rr-help");
    if (help) {
      const method = root.querySelector("#rr-method");
      method.hidden = !method.hidden;
      root.dataset.explanation = String(!method.hidden);
      help.setAttribute("aria-expanded", root.dataset.explanation);
      return;
    }
    const button = ev.target.closest("button[data-outlook]");
    if (!button) return;
    root.dataset.outlook = button.dataset.outlook;
    renderLikelihood(root,report,zone,now);
    root.querySelector('button[aria-pressed="true"]').focus({preventScroll:true});
  };
}

const startOfMonth = key => key.slice(0,7) + "-01";
const prevMonth = key => startOfMonth(plus(startOfMonth(key),-1));
const nextMonth = key => startOfMonth(plus(startOfMonth(key),31));

export function historyModel(report, zone, now, requested) {
  const {today, days} = forecast(report.posts, now, zone);
  const first = plus(today,-89);
  const tracked = new Map();
  for (const [key, events] of days) {
    const records = events.filter(e => e.kind !== "hint");
    if (key >= first && records.length) tracked.set(key,records);
  }
  const keys = [...tracked.keys()].sort();
  const last = keys.at(-1) > today ? keys.at(-1) : today;
  const mostRecent = keys.findLast(k => k <= today) || keys[0] || today;
  const selected = requested >= first && requested <= last ? requested : mostRecent;
  const start = startOfMonth(selected);
  const next = nextMonth(start);
  const cells = [];
  for (let key=start; key<next; key=plus(key,1)) {
    const kinds = [...new Set((tracked.get(key) || []).map(e => e.kind))];
    cells.push({key, kinds, disabled:key<first || key>last});
  }
  // Prefer a day with a record when navigating, even in a sparsely populated month.
  const prev = prevMonth(start);
  const previousDate = first < start ? keys.findLast(k => k >= prev && k < start) || plus(start,-1) : null;
  const nextDate = last >= next ? keys.find(k => k >= next && k < nextMonth(next)) || next : null;
  const confirmed = cells.filter(c => c.kinds.includes("done")).length;
  return {today, first, last, selected, cells, confirmed, previousDate, nextDate, events:tracked.get(selected) || []};
}

const legend = {done:"Подтверждён", announced:"Анонс", elapsed:"Срок прошёл", cancelled:"Отмена"};
const mark = kind => `<i data-status="${kind}" aria-hidden="true"></i>`;
function calendarCell({key,kinds,disabled}, model) {
  const label = [dayLabel.format(Date.parse(key)), ...kinds.map(k=>legend[k])].join(", ");
  return `<button data-date="${key}" aria-label="${label}" aria-pressed="${key===model.selected}"
    ${key===model.today ? 'aria-current="date"' : ""} ${disabled ? "disabled" : ""} tabindex="${key===model.selected?0:-1}">
    ${Number(key.slice(-2))}<span>${kinds.map(mark).join("")}</span>
  </button>`;
}

export function renderHistory(root, report, zone, now) {
  const model = historyModel(report,zone,now,root.dataset.selected);
  const {selected, cells, previousDate, nextDate, events, confirmed} = model;
  const label = monthLabel.format(Date.parse(selected));
  const offset = (new Date(cells[0].key).getUTCDay()+6)%7;
  const statuses = new Set(cells.flatMap(c=>c.kinds));
  const unit = {one:"день",few:"дня",many:"дней"}[plurals.select(confirmed)];
  root.innerHTML = `<div class="rr-calendar">
    <div class="rr-month">
      <button data-date="${previousDate || ""}" aria-label="Предыдущий месяц" ${previousDate?"":"disabled"}>${icon("right")}</button>
      <h2>${label[0].toUpperCase()+label.slice(1)} ${selected.slice(0,4)}</h2>
      <button data-date="${nextDate || ""}" aria-label="Следующий месяц" ${nextDate?"":"disabled"}>${icon("right")}</button>
    </div>
    <div class="rr-grid" role="group" aria-label="Даты сбросов. Для навигации используйте стрелки">
      ${["Пн","Вт","Ср","Чт","Пт","Сб","Вс"].map(d=>`<span>${d}</span>`).join("")}
      ${"<span></span>".repeat(offset)}
      ${cells.map(c=>calendarCell(c,model)).join("")}
    </div>
    <div class="rr-legend">${Object.entries(legend).filter(([k])=>k==="done" || k==="announced" || statuses.has(k))
      .map(([k,v])=>`<span>${mark(k)}${v}</span>`).join("")}</div>
  </div>
  <div class="rr-records" aria-live="polite">
    <div class="rr-date"><h2>${dayLabel.format(Date.parse(selected))}</h2>
      <button data-date="${model.today}" ${model.today===selected?"disabled":""}>${icon("calendar",16)} Сегодня</button>
    </div>
    <div>${events.length ? events.map(e=>eventView(e,zone)).join("") :
      `<div class="rr-event">${pixel("quiet")}<div><h3>Нет записей</h3><p>В доступных постах нет подтверждений или анонсов на этот день.</p></div></div>`}</div>
    <div class="rr-total"><strong>${confirmed}</strong><div>${unit} с подтверждённым сбросом<p>За месяц по найденным постам в X.</p></div></div>
  </div>`;
  function select(key) {
    if (!key || key===selected && root.dataset.selected===key) return;
    root.dataset.selected = key;
    renderHistory(root,report,zone,now);
    root.querySelector('.rr-grid [aria-pressed="true"]').focus({preventScroll:true});
  }
  root.onclick = ev => select(ev.target.closest("button[data-date]")?.dataset.date);
  root.onkeydown = ev => {
    const delta = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7}[ev.key];
    if (!delta || !ev.target.closest(".rr-grid")) return;
    ev.preventDefault();
    const key = plus(selected,delta);
    if (key >= model.first && key <= model.last) select(key);
  };
}
