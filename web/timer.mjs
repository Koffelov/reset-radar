// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
const units = [
  ["час","часа","часов"],
  ["минута","минуты","минут"],
  ["секунда","секунды","секунд"]
];

export const timerMarkup = units.map((forms,i) =>
  `<div class="tile"><b id="t${i}">00</b><small>${forms[2]}</small></div>`
).join('<span class="colon" aria-hidden="true"></span>');

export function drawTime(container, seconds, animate) {
  const values = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60];
  container.querySelectorAll(".tile b").forEach((el,i) => {
    const value = values[i];
    const digits = String(value).padStart(2,"0");
    if (el.dataset.value === digits) return;
    const previous = el.dataset.value;
    el.dataset.value = digits;
    el.textContent = digits;
    const form = value%100>=11 && value%100<=14 ? 2 : value%10===1 ? 0 : value%10>=2 && value%10<=4 ? 1 : 2;
    el.nextElementSibling.textContent = units[i][form];
    if (previous) animate?.(el, previous);
  });
}
