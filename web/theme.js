// © 2026 Koffelov · Reset Radar · See LICENSE.md for terms.
// Apply the chosen palette before the stylesheet and hero image are loaded.
(() => {
  const scheme = window.matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const key = "radar.theme";
  const get = () => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  let mode = get();
  function paint() {
    const dark = mode === "dark" || (mode !== "light" && scheme.matches);
    root.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]').content = dark ? "#0e1529" : "#f6f8fc";
    const button = document.getElementById("theme");
    if (button) {
      const sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>';
      const moon = '<path d="M20.8 13.6A9 9 0 0 1 10.4 3.2a9 9 0 1 0 10.4 10.4Z"/>';
      button.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dark ? sun : moon}</svg>`;
      button.title = dark ? "Включить светлую тему" : "Включить тёмную тему";
      button.setAttribute("aria-label",button.title);
    }
    const auto = document.getElementById("autoTheme");
    if (auto) auto.checked = !mode;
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
  scheme.addEventListener("change", paint);
  window.addEventListener("storage", event => {
    if (!event.key || event.key === key) { mode = get(); paint(); }
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) { mode = get(); paint(); }
  });
  document.addEventListener("DOMContentLoaded", () => {
    paint();
    document.getElementById("theme").onclick = () => choose(root.dataset.theme === "dark" ? "light" : "dark");
    document.getElementById("autoTheme")?.addEventListener("change", ev => choose(ev.target.checked ? null : root.dataset.theme));
    document.getElementById("clearLocal")?.addEventListener("click", () => {
      const status = document.getElementById("clearStatus");
      try {
        for (const k of ["theme", "zone", "week", "short"]) localStorage.removeItem("radar."+k);
        mode = null;
        paint();
        status.textContent = "Настройки и личные даты удалены из этого браузера.";
      } catch {
        status.textContent = "Хранилище недоступно. Удалите данные сайта в настройках браузера.";
      }
    });
  });
})();
