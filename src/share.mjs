// Parámetros compartibles de la UI: serialización y restauración sin DOM,
// testeables en Node. Los selects solo aceptan opciones existentes; hora y
// números se validan por formato para no propagar basura al hash ni romper
// el arranque con un enlace compartido (los <input> no tienen .options).
export const SHARE_TABS = ["transporte", "salud", "cuidados"];
export const SHARE_FIELDS = [
  ["o", "t-origin"], ["d", "t-dest"], ["day", "t-day"], ["season", "t-season"], ["t", "t-time"], ["dur", "t-dur"], ["m", "t-margin"],
  ["date", "t-date"], ["manual", "t-manual"],
  ["so", "s-origin"], ["sc", "s-case"], ["sp", "s-pref"], ["sdate", "s-date"], ["smanual", "s-manual"], ["sday", "s-day"],
  ["co", "c-origin"], ["cp", "c-phase"], ["cg", "c-grade"], ["ck", "c-alone"], ["cf", "c-pref"],
];

// Valores por defecto de los controles de transporte al limpiar. "" en t-origin
// significa "primera opción" (los selects de origen se pueblan desde los datos).
export const DEFAULT_TRANSPORT_CONTROLS = {
  "t-origin": "",
  "t-dest": "fjd",
  "t-day": "laborable",
  "t-season": "oct-jun",
  "t-time": "10:00",
  "t-dur": "60",
  "t-margin": "15",
  "t-date": "",
  "t-manual": "0",
};

// Defaults de todos los controles compartibles ("" = primera opción del select).
export const DEFAULT_CONTROLS = {
  ...DEFAULT_TRANSPORT_CONTROLS,
  "s-origin": "",
  "s-case": "",
  "s-pref": "equilibrio",
  "s-date": "",
  "s-manual": "0",
  "s-day": "laborable",
  "c-origin": "",
  "c-phase": "sin-solicitar",
  "c-grade": "desconocido",
  "c-alone": "1",
  "c-pref": "no-sabe",
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validIsoDate = (value) => {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
};
const DAY_TYPE_LABELS = { laborable: "laborable", sabado: "sábado", domingo: "domingo/festivo" };

export const VERDICT_LABELS = { "llegas-y-vuelves": "Llegas y vuelves", "ida-verificada": "Llegas; vuelta por verificar",
  "ida-parcial": "Salida verificada; llegada estimada",
  "sin-vuelta": "Llegas; sin vuelta verificada", "no-llegas": "No llegas con el margen pedido", "por-verificar": "Por verificar" };
export const CONFIDENCE_LABELS = { verificado: "horario verificado", parcial: "parcial: salida verificada y llegada estimada",
  estimado: "estimación orientativa", "por-verificar": "por verificar" };

export function shareWindowLabel(w) {
  const prefix = w.dayOffset === -1 ? "día anterior " : w.dayOffset === 1 ? "día siguiente " : "";
  return `${prefix}${w.from}–${w.to}`;
}

export function readShareTab(params, fallback = null) {
  const tab = params.get("tab");
  return SHARE_TABS.includes(tab) ? tab : fallback;
}

export function buildShareText(r, inputs, url) {
  const dayLine = r.date
    ? `Fecha: ${r.date} · ida ${DAY_TYPE_LABELS[r.dayType] ?? r.dayType} · vuelta ${DAY_TYPE_LABELS[r.returnDayType] ?? r.returnDayType}.`
      + (r.dayInfo?.holidayName ? ` Festivo en la ida: ${r.dayInfo.holidayName}.` : "")
      + (r.returnDayInfo?.holidayName ? ` Festivo en la vuelta: ${r.returnDayInfo.holidayName}.` : "")
    : null;
  return [
    r.headline,
    `Resultado: ${VERDICT_LABELS[r.verdict] ?? r.verdict}`,
    `Fiabilidad: ${CONFIDENCE_LABELS[r.scheduleConfidence] ?? r.scheduleConfidence}${r.departureWindow ? ` · salida orientativa ${shareWindowLabel(r.departureWindow)}` : ""}`,
    ...(dayLine ? [dayLine] : []),
    `Ruta: ${r.route} · ≈${r.oneWayMin} min por trayecto (${r.oneWayRange[0]}-${r.oneWayRange[1]}), ${r.transfers} transbordo(s).`,
    `Debo estar a las ${inputs.arriveBy} (cita de ${inputs.durationMin} min, margen ${inputs.marginMin} min).`,
    `Verificado con ¿Puedo llegar de verdad? ${url}`,
  ].join("\n");
}

export function buildHealthShareText(rows, inputs, url) {
  const lines = [
    `Hospitales para ${inputs.caseName} desde ${inputs.originName} (preferencia: ${inputs.preferenceLabel}).`,
  ];
  if (inputs.date) lines.push(`Fecha: ${inputs.date}.`);
  if (!rows.length) {
    lines.push("No hay esperas publicadas para ese caso.");
  } else {
    rows.forEach((r, index) => {
      const dayLine = r.date
        ? ` · ${r.date}: ida ${DAY_TYPE_LABELS[r.dayType] ?? r.dayType}${r.dayInfo?.holidayName ? ` (${r.dayInfo.holidayName})` : ""}, vuelta ${DAY_TYPE_LABELS[r.returnDayType] ?? r.returnDayType}${r.returnDayInfo?.holidayName ? ` (${r.returnDayInfo.holidayName})` : ""}`
        : ` · ida ${DAY_TYPE_LABELS[r.dayType] ?? r.dayType}, vuelta ${DAY_TYPE_LABELS[r.returnDayType] ?? r.returnDayType}`;
      lines.push(`${index + 1}. ${r.hospitalName}: ${r.score} puntos (demora media ${r.meanWaitDays} días, ${r.patients} pacientes; viaje ≈${r.oneWayMin} min, ${r.transfers} transbordo(s); ${VERDICT_LABELS[r.verdict] ?? r.verdict}${dayLine}).`);
    });
  }
  lines.push(`Verificado con ¿Puedo llegar de verdad? ${url}`);
  return lines.join("\n");
}

export function buildShareParams(values) {
  const params = new URLSearchParams();
  for (const [key, id] of SHARE_FIELDS) params.set(key, String(values[id] ?? ""));
  return params;
}

// resolve(id) devuelve el elemento real o simulado {options? iterable, type?, value, max?, checked?}.
// Devuelve la lista de ids restaurados; nunca lanza con valores inválidos.
export function applyShareParams(params, resolve) {
  const applied = [];
  for (const [key, id] of SHARE_FIELDS) {
    const value = params.get(key);
    if (!value) continue;
    const el = resolve(id);
    if (!el) continue;
    if (el.options != null) {
      if ([...el.options].some((o) => o && o.value === value)) { el.value = value; applied.push(id); }
    } else if (el.type === "date") {
      if (validIsoDate(value)) { el.value = value; applied.push(id); }
    } else if (el.type === "time") {
      if (TIME_RE.test(value)) { el.value = value; applied.push(id); }
    } else if (el.type === "number") {
      const n = Number(value);
      const max = el.max === undefined || el.max === "" ? Infinity : Number(el.max);
      if (Number.isFinite(n) && n >= 0 && n <= max) { el.value = String(n); applied.push(id); }
    } else if (el.type === "checkbox") {
      if (value === "1" || value === "0") { el.checked = value === "1"; applied.push(id); }
    }
  }
  return applied;
}