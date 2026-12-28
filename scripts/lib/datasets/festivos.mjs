const DEFAULT_SOURCE = "Comunidad de Madrid, datos abiertos: festivos regionales y locales";
const DEFAULT_LANDING = "https://datos.comunidad.madrid/dataset/f160eb6c-6715-471e-9bc0-38497aae950f";
const DEFAULT_RESOURCES = {
  local: "https://datos.comunidad.madrid/dataset/f160eb6c-6715-471e-9bc0-38497aae950f/resource/db6a3cb0-5504-4db8-9fe7-e42af1ae329b/download/festivos_locales.json",
  regional: "https://datos.comunidad.madrid/dataset/f160eb6c-6715-471e-9bc0-38497aae950f/resource/975f579d-92c2-42de-bfa9-aff5bd164586/download/festivos_regionales.json",
};
const DEFAULT_LIMITATIONS = [
  "El recurso oficial puede publicar solo el año en curso; si el año elegido no está publicado se pide seleccionar el tipo de día manualmente.",
  "Un festivo local no implica necesariamente horario de domingo en el autobús interurbano; confirma en CRTM.",
  "No se extrapolan calendarios de años no publicados ni se inventan festivos locales.",
];

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim().length > 0;
const isUrl = (v) => isText(v) && /^https?:\/\//.test(v);

export function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= days;
}

const padCode = (value, length, label) => {
  const text = String(value ?? "").trim();
  if (!new RegExp(`^\\d{1,${length}}$`).test(text)) throw new Error(`${label} inválido: ${value}`);
  return text.padStart(length, "0");
};
const yearOf = (value) => {
  const text = String(value ?? "").trim();
  if (!/^\d{4}$/.test(text)) throw new Error(`año inválido: ${value}`);
  return text;
};
const checkedDate = (value, label) => {
  if (!isValidIsoDate(value)) throw new Error(`${label} inválida: ${value}`);
  return value;
};

export function normalizeFestivos({
  local,
  regional,
  sourceDate,
  checkedOn,
  source = DEFAULT_SOURCE,
  landing = DEFAULT_LANDING,
  urls = DEFAULT_RESOURCES,
  license = "CC BY 4.0",
  licenseUrl = "https://creativecommons.org/licenses/by/4.0/",
  limitations = DEFAULT_LIMITATIONS,
} = {}) {
  if (!Array.isArray(local?.data)) throw new Error("El JSON de festivos locales no contiene una lista data válida.");
  if (!Array.isArray(regional?.data)) throw new Error("El JSON de festivos regionales no contiene una lista data válida.");
  const date = checkedDate(sourceDate, "Fecha de datos");
  const checked = isText(checkedOn) ? checkedOn.trim() : date;
  const years = {};

  const yearBucket = (year) => {
    years[year] ??= { regional: [], local: {} };
    return years[year];
  };

  for (const row of regional.data) {
    if (!isObj(row)) throw new Error("Fila regional inválida.");
    const year = yearOf(row["año"]);
    if (!isValidIsoDate(row.fecha_festivo)) throw new Error(`fecha inválida en festivos regionales: ${row.fecha_festivo}`);
    if (!row.fecha_festivo.startsWith(`${year}-`)) throw new Error(`Fecha ${row.fecha_festivo} no coincide con el año ${year}`);
    if (!isText(row.festividad)) throw new Error("Festividad regional sin nombre.");
    const bucket = yearBucket(year);
    const prev = bucket.regional.find((x) => x.date === row.fecha_festivo);
    if (prev) {
      if (prev.name !== row.festividad.trim()) throw new Error(`Festivo regional duplicado con distinto nombre: ${row.fecha_festivo}`);
      continue;
    }
    bucket.regional.push({ date: row.fecha_festivo, name: row.festividad.trim() });
  }

  for (const row of local.data) {
    if (!isObj(row)) throw new Error("Fila local inválida.");
    const year = yearOf(row["año"]);
    if (!isValidIsoDate(row.fecha_festivo)) throw new Error(`fecha inválida en festivos locales: ${row.fecha_festivo}`);
    if (!row.fecha_festivo.startsWith(`${year}-`)) throw new Error(`Fecha ${row.fecha_festivo} no coincide con el año ${year}`);
    if (!isText(row.municipio_nombre) || !isText(row.entidad_nombre)) throw new Error("Festivo local sin municipio o entidad.");
    const municipality = padCode(row.municipio_codigo, 3, "Código de municipio");
    const entity = padCode(row.entidad_codigo, 2, "Código de entidad");
    const key = `${municipality}:${entity}`;
    const bucket = yearBucket(year);
    const scope = bucket.local[key] ??= { name: row.entidad_nombre.trim(), dates: [] };
    if (!scope.dates.includes(row.fecha_festivo)) scope.dates.push(row.fecha_festivo);
  }

  const sortedYears = {};
  for (const year of Object.keys(years).sort()) {
    const bucket = years[year];
    bucket.regional.sort((a, b) => a.date.localeCompare(b.date));
    for (const key of Object.keys(bucket.local).sort()) bucket.local[key].dates.sort();
    sortedYears[year] = bucket;
  }

  return {
    meta: {
      id: "cam-festivos",
      source: source.trim(),
      url: landing,
      resources: { local: urls.local, regional: urls.regional },
      license,
      licenseUrl,
      scope: "Comunidad de Madrid",
      dataDate: date,
      checkedOn: checked,
      stale: false,
      limitations: [...limitations],
    },
    years: sortedYears,
  };
}

export function validateFestivos(dataset) {
  const errors = [];
  if (!isObj(dataset)) return ["dataset: debe ser un objeto"];
  const meta = dataset.meta;
  if (!isObj(meta)) errors.push("meta: falta");
  else {
    if (meta.id !== "cam-festivos") errors.push("meta.id inválido");
    if (!isText(meta.source)) errors.push("meta.source falta");
    if (!isUrl(meta.url)) errors.push("meta.url inválida");
    if (meta.resources !== undefined) {
      if (!isObj(meta.resources) || !isUrl(meta.resources.local)) errors.push("meta.resources.local inválida");
      if (!isObj(meta.resources) || !isUrl(meta.resources.regional)) errors.push("meta.resources.regional inválida");
    }
    if (!isText(meta.license)) errors.push("meta.license falta");
    if (!isText(meta.scope)) errors.push("meta.scope falta");
    if (!isValidIsoDate(meta.dataDate)) errors.push("meta.dataDate inválida");
    if (!isText(meta.checkedOn)) errors.push("meta.checkedOn inválido");
    if (typeof meta.stale !== "boolean") errors.push("meta.stale debe ser booleano");
    if (!Array.isArray(meta.limitations) || !meta.limitations.length || !meta.limitations.every(isText)) {
      errors.push("meta.limitations debe ser una lista no vacía de textos");
    }
  }

  if (!isObj(dataset.years) || !Object.keys(dataset.years).length) {
    errors.push("years: sin años publicados");
    return errors;
  }
  for (const [year, bucket] of Object.entries(dataset.years)) {
    const label = `years.${year}`;
    if (!/^\d{4}$/.test(year)) errors.push(`${label}: año inválido`);
    if (!isObj(bucket)) { errors.push(`${label}: estructura inválida`); continue; }
    if (!Array.isArray(bucket.regional) || !bucket.regional.length) errors.push(`${label}.regional: debe ser una lista no vacía`);
    else {
      let prev = null;
      const seen = new Set();
      for (const [i, row] of bucket.regional.entries()) {
        const rowLabel = `${label}.regional[${i}]`;
        if (!isObj(row)) { errors.push(`${rowLabel}: estructura inválida`); continue; }
        if (!isValidIsoDate(row.date)) { errors.push(`${rowLabel}: fecha inválida ${row.date}`); continue; }
        if (!isText(row.name)) { errors.push(`${rowLabel}: nombre inválido`); continue; }
        if (!row.date.startsWith(`${year}-`)) errors.push(`${rowLabel}: fecha ${row.date} no coincide con el año`);
        if (seen.has(row.date)) errors.push(`${rowLabel}: fecha duplicada ${row.date}`);
        else if (prev && row.date < prev) errors.push(`${rowLabel}: fechas desordenadas`);
        seen.add(row.date);
        prev = row.date;
      }
    }
    if (!isObj(bucket.local) || !Object.keys(bucket.local).length) { errors.push(`${label}.local: debe ser un objeto no vacío`); continue; }
    for (const [key, scope] of Object.entries(bucket.local)) {
      const scopeLabel = `${label}.local.${key}`;
      if (!/^\d{3}:\d{2}$/.test(key)) errors.push(`${scopeLabel}: clave de ámbito inválida`);
      if (!isObj(scope) || !isText(scope.name) || !Array.isArray(scope.dates) || !scope.dates.length) {
        errors.push(`${scopeLabel}: estructura inválida`);
        continue;
      }
      let prev = null;
      const seen = new Set();
      for (const [i, date] of scope.dates.entries()) {
        if (!isValidIsoDate(date)) { errors.push(`${scopeLabel}.dates[${i}]: fecha inválida ${date}`); continue; }
        if (!date.startsWith(`${year}-`)) errors.push(`${scopeLabel}.dates[${i}]: fecha ${date} no coincide con el año`);
        if (seen.has(date)) errors.push(`${scopeLabel}.dates[${i}]: fecha duplicada ${date}`);
        else if (prev && date < prev) errors.push(`${scopeLabel}.dates[${i}]: fechas desordenadas`);
        seen.add(date);
        prev = date;
      }
    }
  }
  return errors;
}

export function collectHolidayScopes(transporte, salud) {
  const scopes = new Set();
  const add = (value) => { if (isText(value)) scopes.add(value); };
  for (const origin of Object.values(transporte?.origins ?? {})) add(origin?.holidayScope);
  for (const interchange of Object.values(transporte?.interchanges ?? {})) add(interchange?.holidayScope);
  for (const hospital of Object.values(salud?.hospitals ?? {})) add(hospital?.holidayScope);
  return [...scopes].sort();
}

export function validateFestivosCoverage(dataset, scopes) {
  const errors = [];
  const required = [...new Set((scopes ?? []).filter(isText))].sort();
  if (!required.length) return errors;
  for (const [year, bucket] of Object.entries(dataset?.years ?? {})) {
    for (const scope of required) {
      if (!bucket?.local?.[scope]) {
        errors.push(`years.${year}.local: falta ámbito ${scope} usado por transporte/salud`);
      }
    }
  }
  return errors;
}

export const FESTIVOS_DEFAULTS = { source: DEFAULT_SOURCE, landing: DEFAULT_LANDING, urls: DEFAULT_RESOURCES, limitations: DEFAULT_LIMITATIONS };
