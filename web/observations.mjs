// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import {DAY, HOUR} from "./forecast.mjs?v=4";

const endpoint = "https://codex.lunarwerx.com/api/v1/resets?limit=6";
const interval = 300_000;
const key = "radar.observation";
const status = /^https:\/\/x\.com\/(thsottiaux|OpenAIDevs|OpenAI)\/status\/([1-9]\d{16,19})$/;
const limited = /\b(?:banked|saved|credits?|refunds?|manual(?:ly)?|pro|plus|free|business|enterprise|edu|team plan|for go|go (?:only|users|plan|limits?|reset)|except|excluding|subset|select(?:ed)? users|some users|test group)\b/i;
const resetMessage = /\breset(?:s|ting)?\b|^it(?: is|['’]s) time[!. ]*$/i;
// A measured refill can link to Tibo's rollout update rather than the promise.
const rollout = /^(?:ok[.!] )?we(?:['’]re| are) going[,!.] (?:it )?will be propagated by \d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*(?:pst|pdt|pt|utc)\b/i;
// This fallback only sees posts linked to a confirmed refill. Keep the pause
// flag with the public measurement, without storing the original tweet.
const pauseStatement = /(?:^|[.!;,]\s+)(?:(?:this|that|it)(?:['’]s| is| was) )?(?:(?:the |our )?(?:last|final) (?:one|(?:codex )?reset)|no more (?:codex )?resets) for (?:a (?:little )?(?:bit|while)|now|the time being)(?=$|[.!;,])/i;
const iso = time => new Date(time).toISOString().replace(".000Z","Z");

// Keep only the public status link and the observed refill time. The timestamp
// in the X ID identifies when the post appeared, not when limits were reset.
function validate(record, now) {
  const match = typeof record?.url === "string" && status.exec(record.url);
  const time = Date.parse(record?.at);
  if (!match || !(time <= now && time > now - 7*DAY)) return null;
  const [,author,id] = match;
  const published = Math.floor((Number(BigInt(id) >> 22n)+1288834974657)/1000)*1000;
  if (published > now || published < time-3*DAY || published > time+6*HOUR) return null;
  const pause = author==="thsottiaux" && record.pause===true;
  return {id,author,published:iso(published),at:iso(time),url:match[0], ...(pause ? {pause} : {})};
}

export function readObservation(data, now) {
  const checked = Date.parse(data?.generatedAt);
  if (data?.apiVersion !== "1" || data.sources?.record !== "live" ||
      !Array.isArray(data.resets) || !(checked > now-2*interval && checked <= now+60_000)) {
    throw Error("No recent live measurement");
  }
  for (const item of data.resets.slice(0,6)) {
    const {at,announcement} = item || {};
    const text = announcement?.text;
    if (typeof text !== "string" || limited.test(text) ||
        Date.parse(at) > checked) continue;
    const pause = pauseStatement.test(text) && !/\?|\b(?:not|if|might|maybe|perhaps|could|probably|unless)\b/i.test(text);
    const record = validate({at,url:announcement.url,pause},now);
    if (!record) continue;
    const tibo = record.author==="thsottiaux";
    if ((resetMessage.test(text) && (tibo || /\bcodex\b/i.test(text))) ||
        (tibo && rollout.test(text.trim()) && !text.includes("?"))) return {checked,record};
  }
  return {checked,record:null};
}

export async function fetchObservation() {
  const response = await fetch(endpoint, {credentials:"omit",referrerPolicy:"no-referrer",
    redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
  if (!response.ok) throw Error("Measurement service unavailable");
  return readObservation(await response.json(),Date.now());
}

export function mergeObservation(report, record, now) {
  const entry = validate(record,now);
  if (!entry || report.excludedIds?.includes(entry.id)) return report;
  const {id,author,published,at} = entry;
  const time = Date.parse(at);
  const post = report.posts.find(p=>p.id===id);
  if (post && (post.author!==author || post.events.some(e=>e.plan || e.kind==="cancelled"))) return report;
  const pause = author==="thsottiaux" && (entry.pause || post?.events.some(e=>e.pause===true));
  if (pause && post?.events.some(e=>e.kind==="done" && !e.pause && Math.abs(Date.parse(e.at || published)-time)<3*HOUR)) {
    const events=post.events.map(e=>e.kind==="done" ? {...e,pause:true} : e);
    return {...report,posts:report.posts.map(p=>p===post ? {...p,events} : p)};
  }
  // Prefer an existing public confirmation, including a separate follow-up.
  if (report.posts.some(p=>p.events.some(e=>e.kind==="done" && !e.plan &&
    Date.parse(e.at || p.published) >= time-3*HOUR && Date.parse(e.at || p.published) <= now))) return report;
  const events = (post?.events || []).filter(e=>{
    if (!["hint","announced"].includes(e.kind)) return true;
    if (e.window) return time < Date.parse(e.window[0]) || time >= Date.parse(e.window[1]);
    return e.at && Math.abs(Date.parse(e.at)-time)>12*HOUR;
  });
  events.unshift({kind:"done",at,plan:"",via:"LunarWerx", ...(pause ? {pause:true} : {}),
    summary:"LunarWerx зафиксировал внеплановый сброс лимитов Codex."+
      (pause ? " Тибо упомянул паузу после этого сброса." : "")});
  const posts = [{id,author,published,events}, ...report.posts.filter(p=>p.id!==id)];
  posts.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  return {...report,posts:posts.slice(0,120)};
}

let memory;
export function cachedObservation() {
  let state = memory;
  try { state = JSON.parse(localStorage.getItem(key)) || memory; } catch {}
  const now=Date.now();
  return {triedAt:Number(state?.triedAt)||0, checked:Number(state?.checked)||0,
    record:validate(state?.record,now)};
}
async function poll() {
  const previous = cachedObservation();
  const triedAt = Date.now();
  if (document.hidden || (triedAt>=previous.triedAt && triedAt-previous.triedAt<interval)) return previous;
  memory = {...previous,triedAt};
  try {
    const {checked,record} = await fetchObservation();
    memory = {triedAt,checked,record:record || previous.record};
  } catch { /* Preserve the previous public measurement during outages. */ }
  try { localStorage.setItem(key,JSON.stringify(memory)); } catch {}
  return memory;
}
export async function checkObservation() {
  if (navigator.locks) {
    try { return await navigator.locks.request(key,poll); } catch {}
  }
  return poll();
}
