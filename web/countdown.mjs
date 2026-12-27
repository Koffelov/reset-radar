// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
const LAST = 10000;
const END_CARD = 3500;

export function timeLeft(deadline, now) {
  return Math.max(0, Math.ceil((deadline-now)/1000));
}

// The schedule is absolute. A throttled tab never has to replay old seconds.
export function imminent(now, announcement, timers, dismissed = new Set()) {
  const due = timers.filter(t => !t.estimated).map(t => ({...t, type:t.key}));
  if (announcement?.kind === "announced") due.push({time:announcement.time, type:"public"});
  const next = due.filter(t => t.time > now && t.time-now <= LAST && !dismissed.has(t.time))
    .sort((a,b) => a.time-b.time);
  if (!next.length) return null;
  const {time} = next[0];
  const types = next.filter(t=>t.time===time).map(t=>t.type);
  return {time, type:types.length > 1 ? "multiple" : types[0]};
}

const names = {
  public: "До объявленного срока",
  week: "До недельного сброса",
  short: "До пятичасового сброса",
  multiple: "До сбросов Codex",
  preview: "До сброса Codex"
};

export function mountFinale() {
  const get = id => document.getElementById(id);
  const box=get("finale"), stage=get("stage"), number=get("finalNumber");
  const title=get("finalTitle"), status=get("finalStatus"), screen=get("theatre");
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  const dismissed=new Set();
  let active=null, last=null, previewEnd=0, wake=0;
  const bars = Array.from({length:10},()=>get("power").appendChild(document.createElement("i")));

  // A repeatable scatter of pixel stars, generated only when the scene is first shown.
  function sky() {
    const layer=stage.querySelector(".starlight");
    if (layer.childElementCount) return;
    for (let i=0;i<70;i++) {
      const star=document.createElement("i");
      star.style.left=(i*61.79 % 100)+"%";
      star.style.top=((i*i*7.39 + i*11.1) % 84)+"%";
      star.style.animationDelay=-(i%11)*.36+"s";
      layer.append(star);
    }
  }
  function burst() {
    if (reduce.matches) return;
    for(let i=0;i<34;i++) {
      const particle=document.createElement("i");
      particle.className="spark";
      stage.append(particle);
      const angle=i*Math.PI*2/34;
      const r=22+(i*13%31);
      const x=Math.round(Math.cos(angle)*r), y=Math.round(Math.sin(angle)*r);
      const flight=particle.animate([
        {transform:"translate(-50%,-50%) scale(.6)",opacity:0},
        {opacity:1,offset:.14},
        {transform:`translate(${x}vmin,${y-5}vmin) rotate(180deg)`,opacity:1,offset:.66},
        {transform:`translate(${x*1.22}vmin,${y*1.22+9}vmin) rotate(315deg) scale(.4)`,opacity:0}
      ],{duration:950+(i%5)*75, easing:"cubic-bezier(.12,.65,.32,1)"});
      flight.onfinish=()=>particle.remove();
    }
  }
  function paint(now) {
    if (!active) return;
    const seconds=timeLeft(active.time,now);
    if (last===seconds) return;
    last=seconds;
    number.textContent=seconds;
    bars.forEach((bar,i)=>bar.classList.toggle("charged",i<seconds));
    stage.classList.toggle("urgent",seconds<=3);
    if (!reduce.matches) {
      number.getAnimations().forEach(anim=>anim.cancel());
      number.animate([
        {transform:"scale(.65) translateY(-.08em)",opacity:.4},
        {transform:"scale(1.065) translateY(.015em)",opacity:1,offset:.6},
        {transform:"scale(1)",opacity:1}
      ], {duration:430,easing:"cubic-bezier(.18,.77,.38,1)"});
    }
    if(seconds===0) {
      stage.classList.add("zero");
      title.textContent=active.type==="preview"?"Демо завершено":"Время вышло";
      status.textContent=active.type==="preview" ? "Расписание не изменилось" :
        active.type==="public" ? "Ждём подтверждения сброса" : "Проверьте лимиты в Codex";
      burst();
    }
  }
  function stop(skip=false) {
    clearTimeout(wake);
    if (skip && active && active.type!=="preview") dismissed.add(active.time);
    active=null;
    previewEnd=0;
    if(document.fullscreenElement===stage) document.exitFullscreen().catch(()=>{});
    if(box.open) box.close();
    stage.querySelectorAll(".spark").forEach(p=>p.remove());
  }
  function open(target,now) {
    active=target;
    last=null;
    sky();
    stage.classList.remove("zero","urgent");
    get("demoMark").hidden=target.type!=="preview";
    title.textContent=names[target.type];
    status.textContent=target.type==="preview"?"Предпросмотр последних 10 секунд":"";
    if(!box.open) box.showModal();
    paint(now);
  }

  // Wake precisely on each visible change, including a demo started mid-second.
  function step() {
    clearTimeout(wake);
    if(!active || document.hidden) return;
    const now=Date.now(), ms=active.time-now;
    if (ms<=-END_CARD) return stop();
    paint(now);
    wake=setTimeout(step,ms>0 ? (ms-1)%1000+2 : ms+END_CARD+1);
  }
  function sync(now,announcement,timers) {
    if (document.hidden) return;
    const real=imminent(now,announcement,timers,dismissed);
    if (real) previewEnd=0;
    const target=real || (previewEnd>now ? {type:"preview",time:previewEnd} : null);
    if(target) {
      if(active?.time!==target.time || active?.type!==target.type) open(target,now);
    } else if(active && (active.time>now || now-active.time>=END_CARD)) {
      // A correction, cancellation or account edit invalidated a live target.
      stop();
    }
    step();
  }
  function preview() {
    if(active || document.hidden) return;
    const now=Date.now();
    previewEnd=now+LAST;
    open({type:"preview",time:previewEnd},now);
    step();
  }
  get("skip").onclick=()=>stop(true);
  box.addEventListener("cancel",event=>{event.preventDefault();stop(true);});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden) stop();
  });
  screen.hidden=!document.fullscreenEnabled || !stage.requestFullscreen;
  screen.onclick=async ()=>{
    try {
      if(document.fullscreenElement===stage) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch { screen.hidden=true; }
  };
  document.addEventListener("fullscreenchange",()=>{
    const expanded=document.fullscreenElement===stage;
    screen.title=expanded?"Выйти из полноэкранного режима":"Развернуть на весь экран";
    screen.setAttribute("aria-label",screen.title);
    screen.querySelector("path").setAttribute("d",expanded?
      "M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5":"M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5");
  });
  return {sync,preview};
}
