import "./brand-logo.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Redirección compatible de enlaces compartidos heredados (#tab=..., #torig=..., etc.) hacia el panel.
const LEGACY_HASH_KEYS = ["tab", "torig", "tdest", "tday", "tseason", "tdate", "tmanual", "ttime", "tdur", "tmargin", "sorig", "scase", "spref", "sdate", "sday", "smanual", "corig", "cphase", "cgrade", "cpref", "calone"];
if (location.hash.length > 1) {
  const params = new URLSearchParams(location.hash.slice(1));
  if (LEGACY_HASH_KEYS.some((k) => params.has(k))) {
    location.replace(`panel/${location.hash}`);
  }
}

// Menú hamburguesa accesible en móvil (mantiene visible logo y botón Acceso).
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

// Carga de frescura de datos desde manifest.json (sin bloquear la experiencia visual).
const LAYER_LABELS = { transporte: "Transporte", salud: "Salud", cuidados: "Cuidados", "cam-festivos": "Festivos" };
async function loadFreshness() {
  const freshness = $("freshness");
  const sources = $("sources");
  if (!freshness) return;
  try {
    const res = await fetch("data/current/manifest.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const m = await res.json();
    const L = m?.layers ?? {};
    const D = m?.datasets ?? {};
    const stale = [
      ...Object.entries(L),
      ...Object.entries(D),
    ].filter(([, v]) => v?.stale).map(([k, v]) => `${LAYER_LABELS[k] ?? k}${v.staleReason ? ` (${v.staleReason})` : ""}`);

    let html = `Datos actualizados: Transporte ${esc(L.transporte?.checkedOn ?? "sin fecha")} · Salud ${esc(L.salud?.cut ?? "sin fecha")} · Cuidados ${esc(L.cuidados?.cut ?? "sin fecha")} · Festivos ${esc(D["cam-festivos"]?.checkedOn ?? "sin fecha")}`;
    if (stale.length) {
      html += `<br><strong>Actualización pendiente:</strong> ${esc(stale.join("; "))}. Se muestra la última versión verificada.`;
    }
    freshness.innerHTML = html;
    freshness.classList.toggle("warn", stale.length > 0);
    if (sources) {
      sources.textContent = `Fuentes: ${L.transporte?.source ?? "?"}; ${L.salud?.source ?? "?"}; ${L.cuidados?.source ?? "?"}; festivos: ${D["cam-festivos"]?.source ?? "?"}. Versión de datos ${m.version}.`;
    }
  } catch (e) {
    const detail = e?.message ? ` (${esc(e.message)})` : "";
    freshness.innerHTML = `No se pudieron cargar las fechas de los datos${detail}. <button type="button" id="retry-load">Reintentar</button>`;
    freshness.classList.add("warn");
    const retry = $("retry-load");
    if (retry) retry.addEventListener("click", () => { retry.disabled = true; void loadFreshness(); });
  }
}
void loadFreshness();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
