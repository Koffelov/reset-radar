// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {icon, pixel} from "./art.mjs";

const escape = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const authors = new Set(["thsottiaux","OpenAIDevs","OpenAI"]);
const badges = {quota:"clock",changed:"refresh",expired:"clock",cancelled:"close"};

function badge(kind) {
  if (["announced","done","hint"].includes(kind)) return pixel(kind);
  const name = Object.hasOwn(badges,kind) ? badges[kind] : "calendar";
  return `<span class="recap-badge recap-${name}">${icon(name,22)}</span>`;
}

// Open mailbox with a raised flag, drawn on the same pixel grid as the forecast sprites.
const mailbox = `<svg width="112" height="80" viewBox="0 0 56 40" shape-rendering="crispEdges" aria-hidden="true">
  <path fill="var(--soft)" d="M7 36h39v2H7zM3 32h6v2H3zm44-4h5v2h-5z"/>
  <path fill="#183065" d="M26 25h8v11h-8zM13 10h29v2h3v3h2v13H7V15h2v-3h4z"/>
  <path fill="#83b6ff" d="M28 28h4v8h-4zM15 12h26v2h2v2h2v10H22V15h-2v-2h-5z"/>
  <path fill="#3c74fb" d="M22 16h23v10H22zM28 28h4v3h-4z"/>
  <path fill="#183065" d="M30 4h12v8h-8v8h-4z"/><path fill="#ff737f" d="M32 6h8v4h-8z"/>
  <path fill="#183065" d="M3 18h17v12H3z"/><path fill="#fff" d="M5 20h13v8H5z"/>
  <path fill="#83b6ff" d="M5 20h3v2H5zm3 2h2v2H8zm2 2h3v2h-3zm3-2h2v2h-2zm2-2h3v2h-3z"/>
  <path fill="#ffb02c" d="M48 4h2v3h3v2h-3v3h-2V9h-3V7h3zM6 4h2v2h2v2H8v2H6V8H4V6h2zM21 2h2v2h-2z"/>
</svg>`;

function emptyMessage(meta) {
  if (meta.offline) return ["Не удалось загрузить сводку","Когда связь восстановится, проверим, что изменилось."];
  if (!meta.ready) return ["Загружаем сводку","Проверяем, появились ли новости о лимитах."];
  if (meta.first) return ["Начинаем отслеживать изменения","При следующей проверке сравним данные с первой сводкой. Более ранние анонсы и сбросы есть в истории."];
  return ["Пока без изменений","Здесь появятся новые анонсы, подтверждения и изменения сроков."];
}

export function renderRecap(root,items,zone,meta) {
  const date = new Intl.DateTimeFormat("ru-RU",{timeZone:zone,day:"numeric",month:"long",year:"numeric"});
  const time = new Intl.DateTimeFormat("ru-RU",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  const unread = items.some(item=>item.unread);
  let group = "";
  const cards = items.map(item=>{
    const stamp = date.format(item.at);
    const heading = stamp === group ? "" : `<h2>${stamp}</h2>`;
    group = stamp;
    const source = authors.has(item.author) && /^\d{1,22}$/.test(item.postId) ?
      `<a href="https://x.com/${item.author}/status/${item.postId}" target="_blank" rel="noopener noreferrer">@${item.author} ${icon("arrow",14)}</a>` : "";
    const deadline = Number.isFinite(item.deadline) ?
      `<span>Срок · ${date.format(item.deadline)}, ${time.format(item.deadline)}</span>` : "";
    return `${heading}<article class="recap-item${item.unread ? " recap-unread" : ""}">
      ${badge(item.kind)}
      <div class="recap-body">
        <div class="recap-stamp"><time datetime="${new Date(item.at).toISOString()}">${time.format(item.at)}</time>${item.unread ? "<b>Новое</b>" : ""}</div>
        <h3>${escape(item.title)}</h3>
        ${item.detail ? `<p>${escape(item.detail)}</p>` : ""}
        ${deadline || source ? `<div class="recap-links">${deadline}${source}</div>` : ""}
      </div>
    </article>`;
  }).join("");
  const [title,detail] = emptyMessage(meta);
  root.innerHTML = `<div class="recap-head">
    <div><h1>Пока вас не было</h1>
      <p>${meta.temporary ? "Изменения за время работы этой вкладки." : "Изменения с первого посещения в этом браузере."}</p>
    </div>
    <div class="recap-actions">
      <a href="#history">${icon("calendar",17)} История сбросов</a>
      ${unread ? '<button id="readRecap" type="button">Прочитать всё</button>' : ""}
    </div>
  </div>
  ${meta.temporary ? '<p class="recap-note" role="status">Хранилище браузера недоступно. После перезагрузки страницы записи могут исчезнуть.</p>' : ""}
  ${meta.offline && cards ? '<p class="recap-note" role="status">Не удалось обновить сводку. Показываем сохранённые записи.</p>' : ""}
  ${cards || `<div class="recap-empty" role="status">${mailbox}<h2>${title}</h2><p>${detail}</p></div>`}`;
}
