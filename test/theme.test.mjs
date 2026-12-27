// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Script} from "node:vm";

const script = new Script(readFileSync(new URL("../web/theme.js",import.meta.url),"utf8"));
const time = hhmm => Date.parse(`2026-12-27T${hhmm}Z`);

function load(saved = {}) {
  let now = time("09:00"), tick;
  // The device clock is UTC regardless of the machine running the tests.
  class Clock extends Date {
    constructor() { super(now); }
    static now() { return now; }
    getHours() { return this.getUTCHours(); }
    getMinutes() { return this.getUTCMinutes(); }
  }
  const window = new EventTarget(), document = new EventTarget();
  const dataset = {};
  const autoTheme = new EventTarget(), cityTheme = {id:"cityTheme"}, clearLocal = new EventTarget();
  const theme = {dataset:{}, setAttribute() {}};
  document.documentElement = {dataset,style:{setProperty() {}}};
  document.getElementById = id => ({theme,autoTheme,cityTheme,clearLocal,clearStatus:{}})[id];
  document.querySelector = () => ({});
  document.querySelectorAll = selector => selector === "[data-auto-theme]" ? [autoTheme,cityTheme] : [];
  const localStorage = {
    getItem: key => saved[key] ?? null,
    setItem: (key,value) => saved[key] = value,
    removeItem: key => delete saved[key]
  };
  script.runInNewContext({window,document,localStorage,Date:Clock,setTimeout: fn => tick = fn});
  document.dispatchEvent(new Event("DOMContentLoaded"));
  return {
    dataset, theme, autoTheme, cityTheme, clearLocal,
    at(hhmm) { now = time(hhmm); tick(); },
    zone(detail) { window.dispatchEvent(Object.assign(new Event("radar:zone"),{detail})); }
  };
}

test("Automatic theme changes at the local minute of each scene boundary", () => {
  const page = load({"radar.zone":"UTC"});
  for (const [hhmm,theme,scene] of [
    ["05:59","dark","night"], ["06:00","light","dawn"], ["08:59","light","dawn"],
    ["09:00","light","day"], ["16:59","light","day"], ["17:00","light","sunset"],
    ["18:59","light","sunset"], ["19:00","dark","dusk"], ["20:59","dark","dusk"],
    ["21:00","dark","night"]
  ]) {
    page.at(hhmm);
    assert.deepEqual(page.dataset,{theme,scene},hhmm);
  }
});

test("The selected city updates the scene and a manual override survives reload", () => {
  const saved = {"radar.zone":"Asia/Vladivostok"};
  const page = load(saved);
  assert.equal(page.dataset.scene,"dusk");
  page.zone("Europe/Moscow");
  assert.equal(page.dataset.scene,"day");
  page.zone("Asia/Vladivostok");
  page.theme.onclick();
  assert.equal(saved["radar.theme"],"light");
  const next = load(saved);
  assert.equal(next.dataset.theme,"light");
  assert.equal(next.autoTheme.checked,false);
  assert.equal(next.cityTheme.checked,false);
  next.autoTheme.checked = true;
  next.autoTheme.dispatchEvent(new Event("change"));
  assert.equal(next.cityTheme.checked,true);
  assert.equal(next.dataset.theme,"dark");
  assert.equal(saved["radar.theme"],undefined);
});

test("Reset clears all preferences and the local recap and returns to device time", () => {
  const saved = {
    "radar.zone":"Asia/Vladivostok", "radar.theme":"dark", "radar.pet":"off",
    "radar.presence":"off", "radar.recap":"{}", other:"keep"
  };
  const page = load(saved);
  page.clearLocal.dispatchEvent(new Event("click"));
  assert.deepEqual(saved,{other:"keep"});
  assert.equal(page.autoTheme.checked,true);
  assert.deepEqual(page.dataset,{theme:"light",scene:"day"});
});
