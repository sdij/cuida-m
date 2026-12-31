(function () {
  var KEY = "cuida-m-theme";
  var root = document.documentElement;
  var listeners = [];
  var media = document.querySelector('meta[name="theme-color"]');

  function stored() {
    try { return localStorage.getItem(KEY); } catch (_) { return null; }
  }

  function current() {
    return root.dataset.theme === "dark" ? "dark" : "light";
  }

  function apply(theme) {
    var dark = theme === "dark";
    root.dataset.theme = dark ? "dark" : "light";
    if (media) media.setAttribute("content", dark ? "#112233" : "#FFFFFF");
    listeners.forEach(function (fn) { fn(dark); });
  }

  function set(theme, persist) {
    apply(theme);
    if (persist === false) return;
    try { localStorage.setItem(KEY, theme); } catch (_) {}
  }

  function syncButtons() {
    var dark = current() === "dark";
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(dark));
      btn.setAttribute("aria-label", dark ? "Activar modo claro" : "Activar modo oscuro");
      btn.setAttribute("title", dark ? "Modo claro" : "Modo oscuro");
    });
  }
  listeners.push(syncButtons);

  function bind() {
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        set(current() === "dark" ? "light" : "dark");
      });
    });
    syncButtons();
  }

  apply(stored() === "dark" ? "dark" : "light");

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  window.addEventListener("storage", function (event) {
    if (event.key !== KEY) return;
    apply(event.newValue === "dark" ? "dark" : "light");
  });
})();
