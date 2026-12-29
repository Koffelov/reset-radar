// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
// Apply the chosen palette before the stylesheet and hero image are loaded.
(() => {
  const root = document.documentElement;
  const key = "radar.theme";
  const zoneKey = "radar.zone";
  const get = name => {
    try { return localStorage.getItem(name); } catch { return null; }
  };
  const preference = () => {
    const saved = get(key);
    return saved === "dark" || saved === "light" ? saved : null;
  };
  let mode = preference();
  let zone = get(zoneKey);

  function cityHour() {
    const now = new Date();
    if (zone && zone !== "auto") {
      try {
        const clock = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23"
        });
        const [h,m] = clock.format(now).split(":").map(Number);
        return h + m/60;
      } catch { /* Invalid stored zone. Use the device clock. */ }
    }
    return now.getHours() + now.getMinutes()/60;
  }

  function paint() {
    const hour = cityHour();
    const dark = mode ? mode === "dark" : hour < 6 || hour >= 19;
    const scene = dark ? (hour >= 19 && hour < 21 ? "dusk" : "night") :
      hour >= 6 && hour < 9 ? "dawn" : hour >= 17 && hour < 19 ? "sunset" : "day";
    root.dataset.theme = dark ? "dark" : "light";
    root.dataset.scene = scene;
    // Keep the sun above the clouds, even when light mode is forced at night.
    const daylight = hour >= 6 && hour < 19 ? (hour-6)/13 : .5;
    root.style.setProperty("--sun-x", (45 + 5.5*daylight).toFixed(2) + "%");
    root.style.setProperty("--sun-y", (23 - 13*Math.sin(Math.PI*daylight)).toFixed(2) + "%");
    document.querySelector('meta[name="theme-color"]').content = dark ? "#0e1529" : "#f6f8fc";
    const button = document.getElementById("theme");
    if (button && button.dataset.palette !== root.dataset.theme) {
      button.dataset.palette = root.dataset.theme;
      const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>';
      const moon = '<path d="M20.8 13.6A9 9 0 0 1 10.4 3.2a9 9 0 1 0 10.4 10.4Z"/>';
      button.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dark ? sun : moon}</svg>`;
      button.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
      button.setAttribute("aria-label",button.title);
    }
    for (const auto of document.querySelectorAll("[data-auto-theme]")) {
      if (auto.id !== "cityTheme" || !document.getElementById("zoneModal")?.open) auto.checked = !mode;
    }
  }
  function choose(value) {
    mode = value;
    try {
      if (value) localStorage.setItem(key,value);
      else localStorage.removeItem(key);
    } catch { /* The toggle still works for this page. */ }
    paint();
  }
  paint();
  function nextMinute() {
    setTimeout(() => {
      if (!document.hidden) paint();
      nextMinute();
    }, 60000 - Date.now()%60000);
  }
  nextMinute();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) paint(); });
  window.addEventListener("radar:zone", event => {
    zone = event.detail;
    paint();
  });
  window.addEventListener("storage", event => {
    if (!event.key || event.key === key) mode = preference();
    if (!event.key || event.key === zoneKey) zone = get(zoneKey);
    if (!event.key || event.key === key || event.key === zoneKey) paint();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) {
      mode = preference();
      zone = get(zoneKey);
      paint();
    }
  });
  document.addEventListener("DOMContentLoaded", () => {
    paint();
    document.getElementById("theme").onclick = () => choose(root.dataset.theme === "dark" ? "light" : "dark");
    document.getElementById("autoTheme")?.addEventListener("change", ev => choose(ev.target.checked ? null : root.dataset.theme));
    document.getElementById("clearLocal")?.addEventListener("click", () => {
      const status = document.getElementById("clearStatus");
      try {
        for (const k of ["theme", "zone", "week", "weekSynced", "short", "observation", "pet", "presence", "recap"]) localStorage.removeItem("radar."+k);
        mode = null;
        zone = null;
        paint();
        status.textContent = "Настройки и личные даты удалены из этого браузера.";
      } catch {
        status.textContent = "Хранилище недоступно. Удалите данные сайта в настройках браузера.";
      }
    });
  });
})();
