import "./brand-logo.js";

const $ = (id) => document.getElementById(id);

// Redirección compatible de enlaces compartidos heredados (#tab=..., #torig=..., etc.) hacia el panel.
const LEGACY_HASH_KEYS = ["tab", "torig", "tdest", "tday", "tseason", "tdate", "tmanual", "ttime", "tdur", "tmargin", "sorig", "scase", "spref", "sdate", "sday", "smanual", "corig", "cphase", "cgrade", "cpref", "calone"];
if (location.hash.length > 1) {
  const params = new URLSearchParams(location.hash.slice(1));
  if (LEGACY_HASH_KEYS.some((k) => params.has(k))) {
    location.replace(`panel/${location.hash}`);
  }
}

// Menú hamburguesa accesible en móvil (mantiene visible el logo).
function initMobileNav() {
  const toggle = $("nav-toggle");
  const nav = $("header-nav");
  if (!toggle || !nav) return;

  const closeMenu = ({ focusToggle = false } = {}) => {
    nav.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Abrir menú de navegación");
    if (focusToggle) toggle.focus();
  };

  toggle.addEventListener("click", () => {
    const open = !nav.classList.contains("is-open");
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Cerrar menú de navegación" : "Abrir menú de navegación");
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => closeMenu());
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("is-open")) {
      closeMenu({ focusToggle: true });
    }
  });

  document.addEventListener("click", (event) => {
    if (!nav.classList.contains("is-open")) return;
    if (nav.contains(event.target) || toggle.contains(event.target)) return;
    closeMenu();
  });

  const mq = window.matchMedia("(min-width: 961px)");
  const onChange = () => { if (mq.matches) closeMenu(); };
  if (mq.addEventListener) mq.addEventListener("change", onChange);
}
initMobileNav();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
