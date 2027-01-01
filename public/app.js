import "./brand-logo.js";
import { planTransport, rankHealth, carePlan, fmt } from "./src/calc.mjs";
import { SHARE_FIELDS, DEFAULT_TRANSPORT_CONTROLS, DEFAULT_CONTROLS, buildShareParams, applyShareParams, buildShareText, buildHealthShareText, readShareTab, VERDICT_LABELS, CONFIDENCE_LABELS, shareWindowLabel } from "./src/share.mjs";
const BASE = document.body?.dataset?.base ?? "";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function mountBrandLogos() {
  document.querySelectorAll("[data-brand-logo]").forEach((container) => {
    const images = [...container.querySelectorAll(".brand-img")];
    if (!images.length) return;
    let failed = 0;
    const fail = () => {
      failed += 1;
      if (failed >= images.length) container.classList.add("brand--fallback");
    };
    images.forEach((img) => {
      if (img.complete && img.naturalWidth === 0) fail();
      else img.addEventListener("error", fail, { once: true });
    });
  });
}
mountBrandLogos();
const safeUrl = (value) => {
  const s = String(value ?? "");
  return /^https?:\/\//i.test(s) ? s : "";
};
const telHref = (phone) => String(phone ?? "").replace(/[^\d+]/g, "");
const link = (url, text) => {
  const safe = safeUrl(url);
  return safe ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : "";
};
const eur = (n) => Number(n).toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
const noticeMeta = (notice) => {
  if (!notice) return "";
  const source = link(notice.url, notice.source);
  return `${source ? `Fuente: ${source} · ` : ""}datos a ${esc(notice.dataDate)} · vigente desde ${esc(notice.validFrom)}.`;
};
const noticeBlock = (notice) => notice ? `${esc(notice.text)} <span class="note">${noticeMeta(notice)}</span>` : "";
const LAYERS = ["manifest", "transporte", "salud", "cuidados", "datasets/cam-festivos"];
const DATASET_ID = "cam-festivos";
const LAYER_LABELS = { manifest: "Manifiesto", transporte: "Transporte", salud: "Salud", cuidados: "Cuidados",
  "datasets/cam-festivos": "Festivos" };
const DAY_LABELS = { laborable: "laborable", sabado: "sábado", domingo: "domingo/festivo" };
const dayLabel = (type) => DAY_LABELS[type] ?? type;
const holidayNote = (info) => info?.holidayName ? ` (${info.holidayName})` : "";
const TAB_REQUIREMENTS = { transporte: ["transporte", "salud"], salud: ["transporte", "salud"], cuidados: ["transporte", "cuidados"] };
const TAB_OUT = { transporte: "t-out", salud: "s-out", cuidados: "c-out" };
let data = {};
let layerErrors = {};

const VERDICT_CLASS = {
  "llegas-y-vuelves": "verdict-ok",
  "ida-verificada": "verdict-warn",
  "ida-parcial": "verdict-warn",
  "sin-vuelta": "verdict-warn",
  "por-verificar": "verdict-warn",
  "no-llegas": "verdict-bad",
};
const verdictLabel = (v, labels) => esc(labels[v] ?? v);
const REASON_LABELS = { "sin-corredor": "no hay corredor con horarios verificados para este trayecto",
  "sin-servicio-dia": "no hay expediciones verificadas para ese día y temporada",
  "sin-conexion": "no hay salida de la 224 tras llegar al intercambiador" };
const HEALTH_CONFIDENCE = {
  verificado: ["Viaje verificado", "ok"],
  parcial: ["Viaje parcial: llegada estimada", "warn"],
  estimado: ["Viaje estimado: sin horario verificado", "warn"],
  "por-verificar": ["Viaje por verificar", "warn"],
};
const HEALTH_PREFERENCE_TEXT = {
  equilibrio: "Ordenados por equilibrio entre espera y viaje.",
  espera: "Ordenados priorizando la menor espera.",
  viaje: "Ordenados priorizando el viaje más corto.",
};
const healthChip = (label, tone) => `<span class="health-chip health-chip--${esc(tone)}">${esc(label)}</span>`;
const infoChip = (label, tone = "neutral") => `<span class="info-chip${tone === "neutral" ? "" : ` info-chip--${esc(tone)}`}">${esc(label)}</span>`;
const verdictTone = (verdict) => VERDICT_CLASS[verdict] === "verdict-ok" ? "ok" : VERDICT_CLASS[verdict] === "verdict-bad" ? "bad" : "warn";

// --- Enlace compartible (parámetros en el hash, nunca en el servidor) ---
function clearHash() {
  history.replaceState(null, "", location.pathname + location.search);
}

function controlValue(id) {
  const el = $(id);
  return el.type === "checkbox" ? (el.checked ? "1" : "0") : el.value;
}

function selectedLabel(id) {
  const el = $(id);
  return el.selectedOptions?.[0]?.textContent ?? el.options?.[el.selectedIndex]?.textContent ?? el.value;
}

function currentTab() {
  return tabs.find((tab) => tab.classList.contains("active"))?.dataset.tab ?? "transporte";
}

function readHashParams() {
  return new URLSearchParams(location.hash.slice(1));
}

function syncHashFromControls() {
  const values = Object.fromEntries(SHARE_FIELDS.map(([, id]) => [id, controlValue(id)]));
  const params = buildShareParams(values);
  params.set("tab", currentTab());
  history.replaceState(null, "", `#${params.toString()}`);
}

function applyControlsFromHash(params = readHashParams()) {
  if (![...params.keys()].length) return null;
  const applied = applyShareParams(params, (id) => $(id));
  return applied.length ? applied : null;
}

const shareUrl = () => `${location.origin}${location.pathname}`;

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function bindShareButtons(linkId, textId, textFor) {
  const linkBtn = $(linkId);
  const textBtn = $(textId);
  if (!linkBtn || !textBtn) return;
  linkBtn.addEventListener("click", async () => {
    const ok = await copyToClipboard(location.href);
    linkBtn.textContent = ok ? "Enlace copiado" : "No se pudo copiar";
  });
  textBtn.addEventListener("click", async () => {
    const ok = await copyToClipboard(textFor());
    textBtn.textContent = ok ? "Texto copiado" : "No se pudo copiar";
  });
}

function missingLayers(names) {
  return names.filter((name) => !data?.[name]);
}

function layerErrorDetail(name) {
  return `${name}.json${layerErrors[name] ? ` (${layerErrors[name]})` : ""}`;
}

function requireData(...names) {
  const missing = missingLayers(names);
  if (missing.length) throw new Error(`No se pudieron cargar los datos necesarios: ${missing.map(layerErrorDetail).join(", ")}.`);
  return data;
}

function numberInput(id, label, min, max) {
  const raw = $(id).value.trim();
  if (raw === "") throw new Error(`Indica ${label}.`);
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) throw new Error(`${label} debe ser un número mayor o igual que ${min}.`);
  if (value > max) throw new Error(`${label} no puede superar ${max}.`);
  return value;
}

async function fetchLayer(name) {
  try {
    const r = await fetch(`${BASE}data/current/${name}.json`, { cache: "no-cache" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const parsed = await r.json().catch(() => { throw new Error("JSON inválido"); });
    return { name, ok: true, data: parsed };
  } catch (e) {
    return { name, ok: false, error: e?.message ?? "error de red" };
  }
}

function populateUi() {
  const transporte = data.transporte;
  const salud = data.salud;
  const originOptions = transporte
    ? Object.entries(transporte.origins ?? {}).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join("")
    : "";
  for (const id of ["t-origin", "s-origin", "c-origin"]) $(id).innerHTML = originOptions;
  const hospitals = salud
    ? Object.entries(salud.hospitals ?? {}).map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join("")
    : "";
  const inter = transporte
    ? Object.entries(transporte.interchanges ?? {})
      .filter(([k]) => !["hospital", "escorial"].includes(k))
      .map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join("")
    : "";
  $("t-dest").innerHTML = (hospitals ? `<optgroup label="Hospitales">${hospitals}</optgroup>` : "")
    + (inter ? `<optgroup label="Intercambiadores y estaciones">${inter}</optgroup>` : "");
  if ([...$("t-dest").options].some((o) => o.value === "fjd")) $("t-dest").value = "fjd";
  const caseGroups = [["consulta", "Consultas externas"], ["prueba", "Pruebas diagnósticas y terapéuticas"], ["cirugia", "Cirugías"]];
  $("s-case").innerHTML = salud
    ? caseGroups.map(([type, label]) => {
      const options = Object.entries(salud.cases ?? {})
        .filter(([, v]) => v?.type === type)
        .map(([k, v]) => `<option value="${esc(k)}">${esc(v.name)}</option>`).join("");
      return options ? `<optgroup label="${esc(label)}">${options}</optgroup>` : "";
    }).join("")
    : "";
  if ([...$("s-case").options].some((o) => o.value === DEFAULT_CONTROLS["s-case"])) $("s-case").value = DEFAULT_CONTROLS["s-case"];
  $("s-legal").innerHTML = salud ? noticeBlock(salud.notices?.guarantee180) : "";
  const L = data.manifest?.layers;
  const D = data.manifest?.datasets;
  $("sources").textContent = L
    ? `Fuentes: ${L.transporte?.source ?? "?"}; ${L.salud?.source ?? "?"}; ${L.cuidados?.source ?? "?"}; festivos: ${D?.[DATASET_ID]?.source ?? "?"}. Versión de datos ${data.manifest.version}.`
    : "Fuentes no disponibles hasta cargar el manifiesto.";
}

function renderFreshness() {
  const L = data.manifest?.layers;
  const D = data.manifest?.datasets;
  const stale = [
    ...(L ? Object.entries(L) : []),
    ...(D ? Object.entries(D) : []),
  ].filter(([, v]) => v?.stale).map(([k, v]) => [LAYER_LABELS[k] ?? k, v]);
  const staleText = stale.map(([k, v]) => `${k}${v.staleReason ? ` (${v.staleReason})` : ""}`).join("; ");
  let html = L
    ? `Datos: Transporte ${esc(L.transporte?.checkedOn ?? "sin fecha")} · Salud corte ${esc(L.salud?.cut ?? "sin fecha")} · Cuidados ${esc(L.cuidados?.cut ?? "sin fecha")} · Festivos ${esc(D?.[DATASET_ID]?.checkedOn ?? "sin fecha")}`
    : "Manifiesto de datos no disponible.";
  if (stale.length) html += `<br><strong>Actualización pendiente:</strong> ${esc(staleText)}. Se muestra la última versión verificada.`;
  const failed = Object.entries(layerErrors);
  if (failed.length) {
    html += `<br><strong>No se pudieron cargar:</strong> ${failed.map(([n, e]) => `${esc(LAYER_LABELS[n] ?? n)} (${esc(e)})`).join("; ")}. Las capas disponibles siguen funcionando. <button type="button" id="retry-load">Reintentar</button>`;
  }
  $("freshness").innerHTML = html;
  $("freshness").classList.toggle("warn", stale.length > 0 || failed.length > 0);
  const retry = $("retry-load");
  if (retry) retry.addEventListener("click", () => { retry.disabled = true; start(); });
}

function syncDayControls(prefix) {
  const tab = prefix === "t" ? "transporte" : "salud";
  const blocked = missingLayers(TAB_REQUIREMENTS[tab]).length > 0;
  const date = $(`${prefix}-date`).value;
  const manual = $(`${prefix}-manual`).checked;
  $(`${prefix}-day`).disabled = blocked || Boolean(date && !manual);
  if (prefix === "t") $("t-season").disabled = blocked || Boolean(date);
}

function applyLayerAvailability() {
  for (const [tab, required] of Object.entries(TAB_REQUIREMENTS)) {
    const missing = missingLayers(required);
    const section = $(`tab-${tab}`);
    section.querySelectorAll("button, select, input").forEach((el) => { el.disabled = missing.length > 0; });
    const out = $(TAB_OUT[tab]);
    if (missing.length) {
      out.dataset.blocked = "1";
      out.className = "out";
      out.innerHTML = `<p class="warn">${esc(LAYER_LABELS[tab] ?? tab)} no está disponible: faltan ${missing.map(layerErrorDetail).map(esc).join(" y ")}. El resto de capas sigue funcionando.</p>`;
    } else if (out.dataset.blocked === "1") {
      out.dataset.blocked = "0";
      out.className = "out";
      out.innerHTML = "";
    }
  }
  syncDayControls("t");
  syncDayControls("s");
}

async function load() {
  const results = await Promise.all(LAYERS.map(fetchLayer));
  data = {};
  layerErrors = {};
  for (const result of results) {
    if (!result.ok) layerErrors[result.name] = result.error;
    else if (result.name === "datasets/cam-festivos") data.festivos = result.data;
    else data[result.name] = result.data;
  }
  populateUi();
  renderFreshness();
  applyLayerAvailability();
}

const tabs = [...document.querySelectorAll(".tab")];
function selectTab(selected, focus = false) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    $(`tab-${tab.dataset.tab}`).hidden = !active;
  }
  const label = $("app-current-label");
  if (label) label.textContent = selected.textContent.trim();
  if (focus) selected.focus();
}
tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    selectTab(tab);
    if (location.hash) syncHashFromControls();
  });
  tab.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(tab);
    let next = null;
    if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
    else if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
    else if (event.key === "Home") next = tabs[0];
    else if (event.key === "End") next = tabs[tabs.length - 1];
    if (next) {
      event.preventDefault();
      selectTab(next, true);
      if (location.hash) syncHashFromControls();
    }
  });
});
selectTab(tabs[0]);

const appView = $("app-view");

function openApp(tabName = currentTab(), { focus = true } = {}) {
  const tab = tabs.find((item) => item.dataset.tab === tabName) ?? tabs[0];
  if (!tab) return;
  if (appView) appView.hidden = false;
  selectTab(tab);
  if (focus) {
    appView?.querySelector(".app-toolbar")?.scrollIntoView({ behavior: "smooth", block: "start" });
    tab.focus({ preventScroll: true });
  } else {
    appView?.scrollIntoView({ block: "start" });
  }
}

document.querySelectorAll("[data-goto-tab]").forEach((link) => {
  link.addEventListener("click", (event) => {
    const tabName = link.dataset.gotoTab;
    if (!tabs.some((tab) => tab.dataset.tab === tabName)) return;
    event.preventDefault();
    openApp(tabName);
    if (location.hash) syncHashFromControls();
  });
});
document.querySelectorAll("[data-open-tab]").forEach((card) => {
  card.addEventListener("click", () => openApp(card.dataset.openTab));
});

$("t-go").addEventListener("click", () => {
  try {
    const inputs = { arriveBy: $("t-time").value,
      durationMin: numberInput("t-dur", "la duración de la cita", 5, 720),
      marginMin: numberInput("t-margin", "el margen", 0, 240) };
    const date = $("t-date").value;
    const manual = $("t-manual").checked;
    const calendar = date
      ? { date, ...(manual ? { dayType: $("t-day").value } : {}) }
      : { dayType: $("t-day").value, season: $("t-season").value };
    const r = planTransport(requireData("transporte", "salud"), { origin: $("t-origin").value, destination: $("t-dest").value,
      ...calendar, ...inputs });
    let onwardDetail = "";
    if (r.onwardOutbound || r.onwardReturn || r.frequencyDetails?.length) {
      const parts = [];
      if (r.onwardOutbound) {
        const o = r.onwardOutbound;
        parts.push(`<p>Ida: 224 salida ${o.exact ? "" : "≈"}${esc(fmt(o.departure))} (espera ${o.exact ? "" : "máx. "}${esc(o.waitMaxMin)} min) → hospital ≈${esc(fmt(o.hospitalArr))}. Llegada al intercambiador ≈${esc(fmt(o.gatewayArr))}; Metro ≈${esc(o.accessMin)} min.</p>`);
      }
      if (r.onwardReturn) {
        const o = r.onwardReturn;
        parts.push(`<p>Vuelta: 224 salida ${o.exact ? "" : "≈"}${esc(fmt(o.departure))} (espera ${o.exact ? "" : "máx. "}${esc(o.waitMaxMin)} min) → Av. América ≈${esc(fmt(o.avAmericaArr))} → intercambiador ≈${esc(fmt(o.gatewayArr))}. Paseo desde el hospital ≈${esc(r.walkMin)} min.</p>`);
      }
      for (const f of r.frequencyDetails ?? []) {
        parts.push(`<p><strong>${esc(f.label)}</strong> · ${esc(f.summary)} · Frecuencia máxima: ${esc(f.maxHeadwayMin)} min.</p>`);
        if (f.periods?.length) parts.push(`<p class="note">Periodos: ${esc(f.periods.join("; "))}.</p>`);
        if (f.notes?.length) parts.push(`<ul>${f.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`);
        if (f.source?.url) parts.push(`<p class="note">Fuente: ${link(f.source.url, f.source.label)}.</p>`);
      }
      onwardDetail = `<details id="t-224-detail"><summary>Detalle de la 224: frecuencia, variantes y conexión estimada</summary>${parts.join("")}</details>`;
    }
    const back = !r.firstReturn.available
      ? "Sin vuelta verificada tras la cita."
      : r.firstReturn.estimated
        ? `salir ≈${esc(r.firstReturn.dep)}, llegar ≈${esc(r.firstReturn.arr)} (orientativo).`
        : `línea ${esc(r.firstReturn.line)}${r.firstReturn.partial ? " desde el intercambiador" : ""}: ${esc(r.firstReturn.dep)} → ≈${esc(r.firstReturn.arr)}.`;
    syncHashFromControls();
    $("t-out").className = `out ${VERDICT_CLASS[r.verdict] ?? ""} travel-out`;
    const calendarText = r.date
      ? `${r.date} · ida ${dayLabel(r.dayType)}${holidayNote(r.dayInfo)} · vuelta ${dayLabel(r.returnDayType)}${holidayNote(r.returnDayInfo)} · temporada ${r.season}`
      : "";
    const scheduleTone = r.scheduleConfidence === "verificado" ? "ok" : "warn";
    const riskTone = r.risk === "bajo" ? "ok" : r.risk === "alto" ? "bad" : "warn";
    const returnCard = r.firstReturn.available
      ? `<div class="travel-time"><strong>${esc(r.firstReturn.dep)}</strong><span>línea ${esc(r.firstReturn.line)}${r.firstReturn.partial ? " desde el intercambiador" : ""}</span></div>
          <p class="note">Llegada ≈${esc(r.firstReturn.arr)}${r.firstReturn.estimated ? " (orientativa)" : ""}</p>`
      : `<p class="travel-empty">Sin vuelta verificada tras la cita.</p>`;
    $("t-out").innerHTML = `<div class="result-visual travel-result">
      <div class="travel-headline">
        <div class="info-chips">
          ${infoChip(VERDICT_LABELS[r.verdict] ?? r.verdict, verdictTone(r.verdict))}
          ${infoChip(CONFIDENCE_LABELS[r.scheduleConfidence] ?? r.scheduleConfidence, scheduleTone)}
        </div>
        <h2>${esc(r.headline)}</h2>
      </div>
      <div class="travel-grid">
        <article class="travel-card travel-card--outbound">
          <span class="result-label">Ida recomendada</span>
          <div class="travel-time"><strong>${esc(r.recommended.dep)}</strong><span>línea ${esc(r.recommended.line)}</span></div>
          <p class="note">Llegada ≈${esc(r.recommended.arr)}${r.recommended.estimated ? " (estimada)" : ""}</p>
        </article>
        <article class="travel-card travel-card--return">
          <span class="result-label">Primera vuelta tras la cita</span>
          ${returnCard}
        </article>
        <article class="travel-card travel-card--summary">
          <span class="result-label">Viaje de ida</span>
          <div class="travel-figures">
            <div><strong>≈${esc(r.oneWayMin)}</strong><span>min</span></div>
            <div><strong>${esc(r.transfers)}</strong><span>${r.transfers === 1 ? "transbordo" : "transbordos"}</span></div>
            <div><strong class="travel-risk travel-risk--${riskTone}">${esc(r.risk)}</strong><span>riesgo si pierdes el bus</span></div>
          </div>
          <p class="note">Rango orientativo: ${esc(r.oneWayRange[0])}-${esc(r.oneWayRange[1])} min.</p>
        </article>
      </div>
      <div class="travel-sections">
        <section class="result-section">
          <h3>Tu ruta</h3>
          <p>${esc(r.route)}</p>
          <p><strong>Llegada:</strong> ${esc(r.arrivalStop)}${r.walkMin && !/paseo/i.test(r.arrivalStop) ? ` · paseo ≈${esc(r.walkMin)} min` : ""}</p>
        </section>
        <section class="result-section">
          <h3>Vuelta y margen</h3>
          <p><strong>Primera vuelta tras la cita:</strong> ${back} <strong>Última vuelta útil:</strong> ${esc(r.lastReturnText)}</p>
          <p>${esc(r.criticalText)}</p>
        </section>
      </div>
      ${r.date ? `<p class="note travel-calendar"><strong>Calendario:</strong> ${esc(calendarText)}.</p>` : ""}
      ${r.estimateReason ? `<p class="note"><strong>Motivo:</strong> ${esc(REASON_LABELS[r.estimateReason] ?? r.estimateReason)}.</p>` : ""}
      ${r.departureWindow ? `<p><strong>Franja de salida orientativa:</strong> ${esc(shareWindowLabel(r.departureWindow))}${r.departureWindow.dayOffset === -1 ? " (el día anterior)" : ""}.</p>` : ""}
      ${onwardDetail}
      ${r.warnings?.length || r.notices?.length ? `<section class="result-callout result-callout--warn">
        <h3>Antes de viajar</h3>
        ${r.warnings?.length ? `<ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
        ${(r.notices ?? []).map((n) => `<p class="note">${noticeMeta(n)}</p>`).join("")}
      </section>` : ""}
      <p class="share"><button type="button" id="share-link">Copiar enlace</button>
      <button type="button" id="share-text">Copiar resultado</button></p>
    </div>`;
    bindShareButtons("share-link", "share-text", () => buildShareText(r, inputs, shareUrl()));
  } catch (e) {
    $("t-out").className = "out";
    $("t-out").innerHTML = `<p class="warn">${esc(e?.message ?? "No se pudo calcular el trayecto.")}</p>`;
  }
});

$("s-go").addEventListener("click", () => {
  try {
    const inputs = {
      originName: selectedLabel("s-origin"),
      caseName: selectedLabel("s-case"),
      preferenceLabel: selectedLabel("s-pref"),
      date: $("s-date").value,
    };
    const manual = $("s-manual").checked;
    const calendar = inputs.date
      ? { date: inputs.date, ...(manual ? { dayType: $("s-day").value } : {}) }
      : { dayType: $("s-day").value };
    const rows = rankHealth(requireData("transporte", "salud"), { origin: $("s-origin").value, healthCase: $("s-case").value,
      preference: $("s-pref").value, ...calendar });
    syncHashFromControls();
    if (rows.length) {
      const maxWait = Math.max(...rows.map((r) => r.meanWaitDays), 1);
      const maxTravel = Math.max(...rows.map((r) => r.oneWayMin), 1);
      const preferenceText = HEALTH_PREFERENCE_TEXT[$("s-pref").value] ?? "";
      $("s-out").className = "out health-out";
      $("s-out").innerHTML = `<div class="health-results">
      <div class="health-summary">
        <h2>${rows.length} hospitales para ${esc(inputs.caseName)}</h2>
        <p class="note">Desde ${esc(inputs.originName)}. ${esc(preferenceText)}</p>
        <p class="note">La puntuación combina espera media, viaje y transbordos. Las barras comparan cada valor con el máximo de esta búsqueda.</p>
      </div>
      <ol class="health-cards">${rows.map((r, index) => {
        const dayNote = r.date
          ? `${r.date}: ida ${dayLabel(r.dayType)}${holidayNote(r.dayInfo)}, vuelta ${dayLabel(r.returnDayType)}${holidayNote(r.returnDayInfo)}`
          : "";
        const confidence = HEALTH_CONFIDENCE[r.travelConfidence] ?? [r.travelConfidence, "warn"];
        const verdictTone = VERDICT_CLASS[r.verdict] === "verdict-ok" ? "ok" : VERDICT_CLASS[r.verdict] === "verdict-bad" ? "bad" : "warn";
        const transferLabel = r.transfers === 1 ? "transbordo" : "transbordos";
        return `<li class="health-card${index === 0 ? " health-card--best" : ""}${r.status === "verificado-poco-razonable" ? " health-card--warning" : ""}">
          <div class="health-card__head">
            <span class="health-card__rank">${index + 1}</span>
            <div class="health-card__title">
              <h3>${esc(r.hospitalName)}</h3>
              ${index === 0 ? '<span class="health-badge">Mejor opción según tu preferencia</span>' : ""}
            </div>
          </div>
          <div class="health-card__metrics">
            <div class="health-metric">
              <span class="health-metric__label">Espera media</span>
              <strong class="health-metric__value">${esc(r.meanWaitDays)} <small>días</small></strong>
              <progress class="health-bar health-bar--wait" max="${maxWait}" value="${esc(r.meanWaitDays)}" aria-hidden="true"></progress>
            </div>
            <div class="health-metric">
              <span class="health-metric__label">Viaje aprox.</span>
              <strong class="health-metric__value">≈${esc(r.oneWayMin)} <small>min</small></strong>
              <progress class="health-bar health-bar--travel" max="${maxTravel}" value="${esc(r.oneWayMin)}" aria-hidden="true"></progress>
            </div>
            <div class="health-metric health-metric--transfers">
              <span class="health-metric__label">Transbordos</span>
              <strong class="health-metric__value">${esc(r.transfers)} <small>${transferLabel}</small></strong>
              <span class="health-metric__hint">${r.transfers === 0 ? "Trayecto directo" : "En el trayecto de ida"}</span>
            </div>
          </div>
          <div class="health-card__chips">
            ${healthChip(confidence[0], confidence[1])}
            ${healthChip(VERDICT_LABELS[r.verdict] ?? r.verdict, verdictTone)}
            ${r.status === "verificado-poco-razonable" ? healthChip("Poco razonable", "bad") : ""}
          </div>
          <div class="health-card__details">
            <p><strong>${esc(r.patients)} pacientes</strong> · Puntuación ${esc(r.score)}</p>
            <p class="note">${esc(r.route)}</p>
            ${dayNote ? `<p class="note health-card__calendar">${esc(dayNote)}</p>` : ""}
          </div>
        </li>`;
      }).join("")}</ol>
      <p class="share"><button type="button" id="s-share-link">Copiar enlace</button>
      <button type="button" id="s-share-text">Copiar resultado</button></p>
    </div>`;
    } else {
      $("s-out").className = "out";
      $("s-out").innerHTML = `<p class="warn">No hay esperas publicadas para ese caso.</p>`;
    }
    if (rows.length) bindShareButtons("s-share-link", "s-share-text", () => buildHealthShareText(rows, inputs, shareUrl()));
  } catch (e) {
    $("s-out").className = "out";
    $("s-out").innerHTML = `<p class="warn">${esc(e?.message ?? "No se pudo comparar los hospitales.")}</p>`;
  }
});

$("c-go").addEventListener("click", () => {
  try {
    const r = carePlan(requireData("transporte", "cuidados"), { origin: $("c-origin").value, phase: $("c-phase").value,
      grade: $("c-grade").value, livesAlone: $("c-alone").checked,
      preference: $("c-pref")?.value ?? "no-sabe" });
    syncHashFromControls();
    const amountLabels = { pevsSad: "PEVS ayuda a domicilio", pevsResidencia: "PEVS residencia",
      pevsCentroDia: "PEVS centro de día", pecef: "PECEF", peap: "PEAP" };
    const phaseLabels = { "sin-solicitar": "Aún no solicitado", solicitado: "Solicitado, esperando", valorado: "Valorado / con PIA" };
    const preferenceLabels = { "no-sabe": "Sin preferencia", cerca: "Centro con viaje verificado", publica: "Financiación pública o total" };
    const knownGrade = r.grade !== "desconocido";
    const deadline = r.notices?.applicationDeadline;
    const centerCard = (c, { privateCenter = false } = {}) => {
      const titleTag = privateCenter ? "h5" : "h4";
      const contact = [
        c.phone ? `<a href="tel:${esc(telHref(c.phone))}">${esc(c.phone)}</a>` : "",
        c.url ? link(c.url, privateCenter ? "Más información" : "Ficha oficial") : "",
      ].filter(Boolean).join(" · ");
      return `<article class="care-center">
        <div class="care-center__head">
          <${titleTag}>${esc(c.name)}</${titleTag}>
          ${infoChip(c.travelStatus === "corredor-verificado" ? "Viaje con corredor verificado" : "Viaje por verificar",
            c.travelStatus === "corredor-verificado" ? "ok" : "warn")}
        </div>
        <p class="care-center__meta">${esc(c.town)} · ${esc(c.type)}</p>
        ${privateCenter && c.address ? `<p class="note">${esc(c.address)}</p>` : ""}
        <p>${esc(c.funding)}</p>
        <p class="note">${esc(c.travel)}</p>
        ${contact ? `<p class="care-center__contact">${contact}</p>` : ""}
      </article>`;
    };
    const maxWaiting = Math.max(...r.waitingLists.map((l) => Number(l.people) || 0), 1);
    const waitingCards = r.waitingLists.map((l) => {
      const people = Number(l.people) || 0;
      return `<article class="care-stat">
        <div class="care-stat__value"><strong>${esc(people.toLocaleString("es-ES"))}</strong><span>personas</span></div>
        <p>${esc(l.label)}</p>
        <progress class="health-bar health-bar--wait" max="${maxWaiting}" value="${people}" aria-hidden="true"></progress>
      </article>`;
    }).join("");
    const amountCards = Object.entries(r.amounts ?? {}).map(([key, byGrade]) => {
      const rows = Object.entries(byGrade ?? {}).map(([grade, v]) => {
        const value = v.min === v.max ? esc(eur(v.min)) : `${esc(eur(v.min))}–${esc(eur(v.max))}`;
        return `<li><span>Grado ${esc(grade)}</span><strong>${value}</strong></li>`;
      }).join("");
      return `<article class="care-benefit"><h4>${esc(amountLabels[key] ?? key)}</h4><ul>${rows}</ul></article>`;
    }).join("");
    const hourCards = Object.entries(r.homeHelpHours ?? {}).map(([grade, h]) => {
      const nonIntensive = h.nonIntensiveMax != null ? `; no intensiva máx. ${esc(h.nonIntensiveMax)} h` : "";
      return `<li><span>Grado ${esc(grade)}</span><strong>${esc(h.intensive?.[0])}–${esc(h.intensive?.[1])} h/semana intensiva</strong><small>${esc(nonIntensive.replace(/^; /, ""))}</small></li>`;
    }).join("");
    const nearbyPrivate = r.privateCenters.filter((c) => c.inNearbyTowns);
    const otherPrivate = r.privateCenters.filter((c) => !c.inNearbyTowns);
    const privateGroup = (title, list) => list.length
      ? `<h4 class="care-group-title">${title}</h4><div class="care-centers">${list.map((c) => centerCard(c, { privateCenter: true })).join("")}</div>`
      : "";
    const privateGroups = r.privateCenters.length
      ? `${privateGroup("En tu zona", nearbyPrivate)}${privateGroup("Otros municipios cercanos", otherPrivate)}`
      : `<p class="note">No hay centros privados verificados en los datos actuales.</p>`;
    $("c-out").className = "out care-out";
    $("c-out").innerHTML = `<div class="result-visual care-result">
      <div class="care-header">
        <div class="care-header__main">
          <h2>${esc(r.entity ?? "Servicios sociales")}</h2>
          <p>${esc(r.detail ?? "")}</p>
        </div>
        <div class="info-chips">
          ${infoChip(phaseLabels[r.phase] ?? r.phase, "neutral")}
          ${infoChip(knownGrade ? `Grado ${r.grade}` : "Grado desconocido", knownGrade ? "ok" : "warn")}
          ${infoChip(r.livesAlone ? "La persona vive sola" : "La persona no vive sola", "neutral")}
          ${infoChip(preferenceLabels[r.preference] ?? r.preference, "neutral")}
        </div>
        ${r.phone || r.url ? `<div class="care-contact">${r.phone ? `<a class="care-contact__phone" href="tel:${esc(telHref(r.phone))}">${esc(r.phone)}</a>` : ""}${r.url ? `<span>${link(r.url, "Web oficial de servicios sociales")}</span>` : ""}</div>` : ""}
      </div>
      <section class="result-section">
        <h3>Pasos recomendados</h3>
        <ol class="care-steps">${r.steps.map((step, index) => `<li class="care-step"><span class="care-step__num">${index + 1}</span><p>${esc(step)}</p></li>`).join("")}</ol>
      </section>
      ${deadline ? `<section class="result-callout result-callout--warn"><h3>Plazo importante</h3><p>${esc(deadline.text)}</p><p class="note">${noticeMeta(deadline)}</p></section>` : ""}
      <section class="result-section">
        <div class="result-section__head"><h3>Listas oficiales por servicio</h3><span class="result-meta">${esc(data.manifest?.layers?.cuidados?.cut ?? "sin fecha")}</span></div>
        <div class="care-stats">${waitingCards}</div>
      </section>
      <section class="result-section">
        <h3>Centros cercanos con financiación pública o concertada</h3>
        ${r.centers.length ? `<div class="care-centers">${r.centers.map((c) => centerCard(c)).join("")}</div>` : `<p class="note">No hay centros de esta zona en los datos actuales.</p>`}
      </section>
      <details class="result-details">
        <summary>Cuantías orientativas y horas de ayuda a domicilio</summary>
        <h4 class="care-group-title">Cuantías por prestación y grado</h4>
        <div class="care-benefits">${amountCards}</div>
        <h4 class="care-group-title">Ayuda a domicilio: horas semanales</h4>
        <ul class="care-hours">${hourCards}</ul>
        <p class="note">Según la guía oficial de dependencia de la Comunidad de Madrid; el importe final depende de la capacidad económica.</p>
      </details>
      <section class="result-callout result-callout--warn">
        <h3>Ten en cuenta</h3>
        <ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
      </section>
      <details class="result-details care-private">
        <summary>Centros privados (${r.privateCenters.length})</summary>
        <p class="note">Solo centros privados sin plazas concertadas según el registro oficial de la Comunidad de Madrid; algunos figuran con PEVS. Confirma precio, plazas libres y condiciones con el centro.</p>
        ${privateGroups}
      </details>
    </div>`;
  } catch (e) {
    $("c-out").className = "out";
    $("c-out").innerHTML = `<p class="warn">${esc(e?.message ?? "No se pudo preparar la orientación.")}</p>`;
  }
});

// --- Limpiar: controles por defecto, sin hash y panel de resultados vacío ---
function setControlValue(id, value) {
  const el = $(id);
  if (el.type === "checkbox") el.checked = value === "1" || value === "true";
  else if (el.tagName === "SELECT" && !value) el.selectedIndex = 0;
  else el.value = value ?? "";
}

$("t-clear").addEventListener("click", () => {
  clearHash();
  for (const [id, value] of Object.entries(DEFAULT_TRANSPORT_CONTROLS)) setControlValue(id, value);
  syncDayControls("t");
  $("t-out").className = "out";
  $("t-out").innerHTML = "";
});

$("s-clear").addEventListener("click", () => {
  clearHash();
  $("s-origin").selectedIndex = 0;
  if ([...$("s-case").options].some((o) => o.value === DEFAULT_CONTROLS["s-case"])) $("s-case").value = DEFAULT_CONTROLS["s-case"];
  $("s-pref").value = "equilibrio";
  setControlValue("s-date", "");
  setControlValue("s-manual", "0");
  setControlValue("s-day", "laborable");
  syncDayControls("s");
  $("s-out").className = "out";
  $("s-out").innerHTML = "";
});

$("c-clear").addEventListener("click", () => {
  clearHash();
  $("c-origin").selectedIndex = 0;
  $("c-phase").value = "sin-solicitar";
  $("c-grade").value = "desconocido";
  $("c-alone").checked = true;
  $("c-pref").value = "no-sabe";
  $("c-out").className = "out";
  $("c-out").innerHTML = "";
});

// El enlace compartible sigue a los controles: cambiar cualquiera de ellos
// actualiza el hash sin esperar a pulsar el botón de cálculo.
for (const [, id] of SHARE_FIELDS) $(id).addEventListener("change", syncHashFromControls);
for (const id of ["t-date", "t-manual"]) $(id).addEventListener("change", () => syncDayControls("t"));
for (const id of ["s-date", "s-manual"]) $(id).addEventListener("change", () => syncDayControls("s"));

// Arranque secuencial: los selects se pueblan en load(), así que el hash
// compartido solo puede restaurarse después (antes, la carrera dejaba los
// selects con valores por defecto). Si falla, «Reintentar» reejecuta start().
const TAB_FOR_PREFIX = [["t-", "tab-btn-transporte"], ["s-", "tab-btn-salud"], ["c-", "tab-btn-cuidados"]];
const GO_FOR_PREFIX = [["t-", "t-go"], ["s-", "s-go"], ["c-", "c-go"]];

async function start() {
  try {
    $("freshness").classList.remove("warn");
    $("freshness").textContent = "Cargando fechas de los datos…";
    await load();
    const params = readHashParams();
    const applied = applyControlsFromHash(params);
    syncDayControls("t");
    syncDayControls("s");
    if (applied || params.has("tab")) {
      const requested = readShareTab(params);
      const byPrefix = applied && TAB_FOR_PREFIX.find(([prefix]) => applied.some((id) => id.startsWith(prefix)));
      const targetTab = requested ?? (byPrefix ? byPrefix[1].replace("tab-btn-", "") : "transporte");
      openApp(targetTab, { focus: false });
      if (applied) {
        for (const [prefix, id] of GO_FOR_PREFIX)
          if (applied.some((field) => field.startsWith(prefix)) && !$(id).disabled) $(id).click();
      }
    }
  } catch (e) {
    const detail = e?.message ? ` (${esc(e.message)})` : "";
    $("freshness").innerHTML = `No se pudieron cargar los datos${detail}. <button type="button" id="retry-load">Reintentar</button>`;
    $("freshness").classList.add("warn");
    const retry = $("retry-load");
    if (retry) retry.addEventListener("click", () => { retry.disabled = true; start(); });
  }
}

void start();
if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${BASE}sw.js`).catch(() => {});
