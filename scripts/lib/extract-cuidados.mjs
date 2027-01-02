export const CUIDADOS_GUIDE_URL = "https://www.comunidad.madrid/asuntos-sociales/guia-practica-dependencia";

const GROUPS = Object.freeze([
  { key: "pevsSad", pattern: /cuantias de la pevs\s*:?\s*para los servicios de prevencion/g },
  { key: "pevsResidencia", pattern: /cuantias de la pevs para atencion residencial/g },
  { key: "pevsCentroDia", pattern: /cuantias de la pevs para centro de dia/g },
  { key: "pecef", pattern: /cuantias de la pecef/g },
  { key: "peap", pattern: /cuantias de la peap/g },
]);

const EXPECTED_GRADES = Object.freeze({
  pevsSad: ["I", "II", "III", "III+"],
  pevsResidencia: ["I", "II", "III"],
  pevsCentroDia: ["I", "II", "III"],
  pecef: ["I", "II", "III"],
  peap: ["I", "II", "III", "III+"],
});

const GRADE_ORDER = ["I", "II", "III", "III+"];

const MONTHS = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10,
  noviembre: 11, diciembre: 12,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function stripHtml(html) {
  return decodeEntities(html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " "));
}

function collapse(text) {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function normalize(text) {
  return collapse(text)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function parseAmount(raw, label) {
  const clean = raw.replace(/\u00a0/g, " ").replace(/\s+/g, "").replace(/€/g, "");
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(clean)) throw new Error(`Importe inválido en ${label}: "${raw}".`);
  const value = Number(clean.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(value) || value < 0 || value > 20000) throw new Error(`Importe fuera de rango en ${label}: "${raw}".`);
  return value;
}

function parseTable(tableHtml, key) {
  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => (
    [...row[1].matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)].map((cell) => collapse(stripHtml(cell[1])))
  ));
  const headerIndex = rows.findIndex((cells) => {
    const labels = cells.map(normalize);
    return labels.includes("grado") && labels.some((label) => label.startsWith("maxima")) && labels.some((label) => label.startsWith("minima"));
  });
  if (headerIndex === -1) throw new Error(`No se encontró la cabecera de la tabla de cuantías de ${key}.`);
  const headers = rows[headerIndex].map(normalize);
  const gradeIndex = headers.indexOf("grado");
  const maxIndex = headers.findIndex((label) => label.startsWith("maxima"));
  const minIndex = headers.findIndex((label) => label.startsWith("minima"));
  const parsed = new Map();
  for (const cells of rows.slice(headerIndex + 1)) {
    if (!cells.some(Boolean)) continue;
    if (cells.length <= Math.max(gradeIndex, maxIndex, minIndex)) throw new Error(`Fila incompleta en la tabla de cuantías de ${key}.`);
    const grade = cells[gradeIndex].toUpperCase().replace(/\s+/g, "");
    if (!GRADE_ORDER.includes(grade)) throw new Error(`Grado inválido en la tabla de cuantías de ${key}: "${cells[gradeIndex]}".`);
    if (parsed.has(grade)) throw new Error(`Grado duplicado en la tabla de cuantías de ${key}: ${grade}.`);
    const max = parseAmount(cells[maxIndex], `${key}/${grade} máxima`);
    const min = parseAmount(cells[minIndex], `${key}/${grade} mínima`);
    if (max < min) throw new Error(`Rango invertido en la tabla de cuantías de ${key}/${grade}.`);
    parsed.set(grade, { max, min });
  }
  const expected = EXPECTED_GRADES[key];
  const missing = expected.filter((grade) => !parsed.has(grade));
  const extra = [...parsed.keys()].filter((grade) => !expected.includes(grade));
  if (missing.length || extra.length) {
    const detail = [missing.length ? `faltan ${missing.join(", ")}` : "", extra.length ? `sobran ${extra.join(", ")}` : ""].filter(Boolean).join("; ");
    throw new Error(`Grados inesperados en la tabla de cuantías de ${key}: ${detail}.`);
  }
  return Object.fromEntries(expected.map((grade) => [grade, parsed.get(grade)]));
}

function extractGuideUpdatedAt(html) {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    if (!/(?:property|name)=["'](?:article:modified_time|updated_time|og:updated_time)["']/i.test(tag)) continue;
    const content = /content=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(content);
    if (match) return match[1];
  }
  const text = collapse(stripHtml(html));
  const match = /[úu]ltima actualizaci[oó]n:\s*(\d{1,2})\s+([a-záéíóú]+)\s+(\d{4})/i.exec(text);
  if (!match) return null;
  const month = MONTHS[normalize(match[2])];
  if (!month) return null;
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

export function extractCuidadosGuide(html) {
  if (typeof html !== "string" || !html.trim()) throw new Error("La guía de dependencia está vacía.");
  const tables = [];
  const withTokens = html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (table) => {
    const index = tables.push(table) - 1;
    return ` [[TABLE_${index}]] `;
  });
  const visible = normalize(stripHtml(withTokens));
  const matches = [...visible.matchAll(/\[\[table_(\d+)\]\]/g)];
  const found = new Map();
  let previousEnd = 0;
  for (const match of matches) {
    const segment = visible.slice(previousEnd, match.index);
    let latest = null;
    for (const group of GROUPS) {
      const groupMatches = [...segment.matchAll(group.pattern)];
      const last = groupMatches.at(-1);
      if (last && (!latest || last.index > latest.index)) latest = { key: group.key, index: last.index };
    }
    previousEnd = match.index + match[0].length;
    if (!latest) continue;
    if (found.has(latest.key)) throw new Error(`La guía contiene más de una tabla de cuantías para ${latest.key}.`);
    found.set(latest.key, Number(match[1]));
  }
  const amounts = {};
  for (const group of GROUPS) {
    const tableIndex = found.get(group.key);
    if (tableIndex === undefined) throw new Error(`No se encontró la tabla de cuantías de ${group.key} en la guía.`);
    amounts[group.key] = parseTable(tables[tableIndex], group.key);
  }
  return { amounts, guideUpdatedAt: extractGuideUpdatedAt(html) };
}

export function cuidadosGuideSignature(html) {
  const { amounts } = extractCuidadosGuide(html);
  return Buffer.from(JSON.stringify({ version: 1, amounts }), "utf8");
}

export function formatCheckedOn(date = new Date()) {
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

export function buildCuidadosCandidate({ base, amounts, checkedOn = formatCheckedOn() }) {
  if (!base || typeof base !== "object" || !base.amounts) throw new Error("Falta la base de cuidados.json.");
  if (!amounts || typeof amounts !== "object") throw new Error("Faltan las cuantías extraídas.");
  const data = structuredClone(base);
  data.amounts = structuredClone(amounts);
  data.meta = { ...data.meta, checkedOn, stale: false };
  return data;
}

export async function fetchCuidadosGuide({
  url = CUIDADOS_GUIDE_URL,
  fetchImpl = globalThis.fetch,
  retries = 2,
  requestTimeoutMs = 30000,
  userAgent = "Mozilla/5.0 (compatible; cuida-m/1.0; +https://github.com/sdij/cuida-m)",
} = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetchImpl(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(requestTimeoutMs),
        headers: { "user-agent": userAgent },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
      const html = await res.text();
      const { amounts, guideUpdatedAt } = extractCuidadosGuide(html);
      return { amounts, guideUpdatedAt, sourceUrl: url };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(500 * (attempt + 1));
    }
  }
  throw lastError;
}
