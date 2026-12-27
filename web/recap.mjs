// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
// The public feed and the browser's schedule may arrive at different times.
const titles = {
  done: "Сброс подтверждён", announced: "Новый анонс сброса",
  cancelled: "Анонс отменён", hint: "Появился намёк на сброс",
  quota: "Объявлено изменение квоты Codex"
};
const names = {week:"Еженедельный",short:"Пятичасовой"};
const validTime = n => Number.isSafeInteger(n) && n > 0 && n < 8640000000000000;
const storageKey = "radar.recap";

export function restore(raw) {
  try {
    const s = JSON.parse(raw);
    if (s?.v === 1 && Array.isArray(s.keys) && s.keys.every(k=>typeof k==="string") && Array.isArray(s.items) &&
        Number.isFinite(s.checked) && Number.isFinite(s.since) && s.dates && typeof s.dates==="object") {
      s.items = s.items.filter(i => i && typeof i.title === "string" && validTime(i.at) &&
        (!i.deadline || validTime(i.deadline))).slice(0,40);
      return s;
    }
  } catch { /* Start from a clean baseline when the local copy is damaged. */ }
  return {v:1, keys:[], checked:0, since:0, dates:{}, items:[]};
}

function collectFeed(state, report, now, add) {
  const checked = Date.parse(report?.attempted);
  if (!validTime(checked) || checked <= state.checked || !Array.isArray(report.posts)) return;
  const keys = new Set(state.keys);
  for (const post of report.posts) {
    const at = Date.parse(post.published);
    if (!validTime(at) || at > now || !Array.isArray(post.events) || !/^\d{1,22}$/.test(post.id)) continue;
    for (const e of post.events) {
      if (!e || !Object.hasOwn(titles,e.kind)) continue;
      const prefix = [post.id,e.kind,e.plan || ""].join("|")+"|";
      const key = prefix+(e.at || e.window?.join("/") || "");
      if (keys.has(key)) continue;
      keys.add(key);
      if (!state.checked) continue;
      const changed = e.kind === "announced" && state.keys.some(k=>k.startsWith(prefix));
      const title = changed ? "Изменился срок анонса" : titles[e.kind];
      const item = {kind:changed ? "changed" : e.kind, at:changed ? now : at,
        title:title+(e.plan ? " · "+e.plan : ""), detail:e.summary || "",
        author:post.author,postId:post.id};
      const deadline = Date.parse(e.at);
      if (e.kind === "announced" && validTime(deadline)) item.deadline = deadline;
      add(item);
    }
  }
  state.keys = [...keys].slice(-600);
  state.checked = checked;
}

// Manual edits are deliberate, so changing a date in the form isn't news.
export function updateRecap(state, report, settings, now, origin="check") {
  const add = item => state.items.push({...item,unread:true});
  collectFeed(state,report,now,add);
  for (const key of ["week","short"]) {
    const previous = state.dates[key] || 0;
    const next = settings[key] || 0;
    const name = names[key];
    if (origin === "manual" && !next) {
      state.items = state.items.filter(i=>i.personal!==key);
    } else if (previous > state.since && previous <= now && state.since) {
      add({kind:"expired",personal:key,at:previous,title:name+" таймер завершился",
        detail:"Наступил срок из личного расписания. Проверьте доступный остаток в Codex."});
    }
    if (origin === "codex" && state.since && next > now && next !== previous) {
      add({kind:previous ? "changed":"quota",personal:key,at:now,deadline:next,
        title:name+(previous ? " лимит · новый срок" : " лимит · добавлен таймер"),
        detail:"Срок получен из локального Codex при обновлении расписания."});
    }
    state.dates[key] = next;
  }
  // Sorting by the event time keeps late RSS entries on their actual dates.
  state.items = state.items.sort((a,b)=>b.at-a.at).slice(0,40);
  state.since = Math.max(now,state.since);
  return state;
}

export function createRecap() {
  let temporary = false;
  function read() {
    try { return restore(localStorage.getItem(storageKey)); }
    catch { temporary=true; return restore(null); }
  }
  let state = read();
  const first = !state.checked;
  function persist() {
    if (temporary) return;
    try { localStorage.setItem(storageKey,JSON.stringify(state)); }
    catch { temporary=true; }
  }
  return {
    get items() { return state.items; },
    get meta() { return {first,ready:!!state.checked,temporary}; },
    update(report,settings,now,origin) {
      if (!temporary) state=read();
      updateRecap(state,report,settings,now,origin);
      persist();
    },
    markRead() {
      if (!temporary) state=read();
      for (const item of state.items) item.unread=false;
      persist();
    },
    onStorage(event) {
      if (temporary || (event.key && event.key !== storageKey)) return false;
      state=read();
      return true;
    }
  };
}
