// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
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

const disappear = mosaic.slice().reverse().concat(Array(5).fill(mosaic[0]));
const appear = Array(5).fill(mosaic[0]).concat(mosaic);

export function animateDigits(el, previous, mode, speed=1, running) {
  if (mode==="still" || !el.animate) return;
  const digits = el.textContent;
  function layer(type, text) {
    const node = document.createElement("span");
    node.className = type;
    // Keep only the current value in the timer's text during the transition.
    if (type==="outgoing") node.dataset.digits = text;
    else node.textContent = text;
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
    running?.add(effect);
    effects.push(effect.finished.finally(() => running?.delete(effect)));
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
      play(old,{clipPath:disappear},420,"steps(13,end)");
      play(next,{clipPath:appear},420,"steps(13,end)");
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
