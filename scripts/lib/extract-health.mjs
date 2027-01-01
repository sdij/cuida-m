export const ES_PER_BASE = "https://es-pera.org/api/v1/waiting";
export const ES_PER_COMMUNITY = "madrid";
export const DEFAULT_HEALTH_PERIOD = "2026-11";

export const HEALTH_HOSPITALS = Object.freeze({
  villalba: "centre:9ca392d13fafc8e5c8db",
  escorial: "centre:26622669c187dc545a11",
  "puerta-hierro": "centre:8a1c8f67ba703aee17b0",
  "infanta-sofia": "centre:829b34bf2c55ee727b35",
  "la-paz": "centre:fa2732deb934ef1b3e8a",
  clinico: "centre:9baef7764a51d35be2e9",
  fjd: "centre:c8e42f67270e24ee3228",
  "ramon-y-cajal": "centre:152c4471b7b87b8aaded",
  maranon: "centre:b79ed726bc71a82911bd",
  "infanta-elena": "centre:b072e9fed65ec6deef7a",
  "rey-juan-carlos": "centre:08aee67e3f78677166cd",
  torrejon: "centre:78933a88f1902ab0ca17",
});

const consultation = (id, name, item) => ({
  id, type: "consulta", name: `Primera consulta de ${name}`, domain: "consultation", item, guarantee180: false,
});
const test = (id, name, item) => ({
  id, type: "prueba", name, domain: "diagnostic_test", item, guarantee180: false,
});
const surgery = (id, name, item, guarantee180 = false) => ({
  id, type: "cirugia", name, domain: "surgery", item, guarantee180,
});

export const HEALTH_CASES = Object.freeze([
  consultation("alergologia", "Alergología", "Alergología"),
  consultation("anestesia-reanimacion", "Anestesia y Reanimación", "Anestesia y Reanimacion"),
  consultation("angiologia-cirugia-vascular", "Angiología y Cirugía Vascular", "Angiología y C. Vascular General"),
  consultation("aparato-digestivo", "Aparato Digestivo", "Aparato Digestivo"),
  consultation("cardiologia", "Cardiología", "Cardiología"),
  consultation("cirugia-cardiaca", "Cirugía Cardiaca", "Cirugía Cardiaca"),
  consultation("cirugia-general-digestivo", "Cirugía General y del Aparato Digestivo", "Cirugía General y del Ap. Digestivo"),
  consultation("cirugia-maxilofacial", "Cirugía Maxilofacial", "C. Maxilofacial"),
  consultation("cirugia-pediatrica", "Cirugía Pediátrica", "Cirugía Pediátrica General"),
  consultation("cirugia-plastica", "Cirugía Plástica y Reparadora", "Cirugía Plástica y Reparadora"),
  consultation("cirugia-toracica", "Cirugía Torácica", "Cirugía Torácica"),
  consultation("dermatologia", "Dermatología", "Dermatología"),
  consultation("endocrinologia", "Endocrinología", "Endocrinología"),
  consultation("geriatria", "Geriatría", "Geriatría"),
  consultation("ginecologia", "Ginecología", "Ginecología"),
  consultation("hematologia", "Hematología", "Hematología"),
  consultation("medicina-interna", "Medicina Interna", "Medicina Interna"),
  consultation("nefrologia", "Nefrología", "Nefrología"),
  consultation("neumologia", "Neumología", "Neumología"),
  consultation("neurocirugia", "Neurocirugía", "Neurocirugía"),
  consultation("neurologia", "Neurología", "Neurología"),
  consultation("oftalmologia", "Oftalmología", "Oftalmología"),
  consultation("oncologia-medica", "Oncología Médica", "Oncología Médica"),
  consultation("oncologia-radioterapica", "Oncología Radioterápica", "Oncología Radiológica"),
  consultation("otorrinolaringologia", "Otorrinolaringología", "Otorrinolaringología"),
  consultation("pediatria", "Pediatría", "Pediatría"),
  consultation("psiquiatria", "Psiquiatría", "Psiquiatría"),
  consultation("rehabilitacion", "Rehabilitación", "Rehabilitación"),
  consultation("reumatologia", "Reumatología", "Reumatología"),
  consultation("traumatologia", "Traumatología", "Traumatología"),
  consultation("urologia", "Urología", "Urología"),
  test("colonoscopia", "Colonoscopia", "COLONOSCOPIAS"),
  test("densitometria", "Densitometría", "DENSITOMETRIAS"),
  test("ecocardiografia", "Ecocardiografía", "ECOCARDIOGRAMAS"),
  test("ecografia", "Ecografía", "ECOGRAFÍAS"),
  test("electromiografia", "Electromiografía", "ELECTROMIOGRAMA"),
  test("ergometria", "Ergometría", "ERGOMETRÍAS"),
  test("gastroscopia", "Gastroscopia", "GASTROSCOPIAS"),
  test("hemodinamica", "Hemodinámica", "HEMODINAMICA"),
  test("mamografia", "Mamografía", "MAMOGRAFIAS"),
  test("resonancia", "Resonancia magnética", "RESONANCIA MAGNETICA"),
  test("tc", "Tomografía computarizada (TC)", "TC"),
  surgery("amigdalas-adenoides", "Operación de amígdalas y adenoides", "AMIGDALAS/ADENOIDE"),
  surgery("artroscopia-rodilla", "Artroscopia de rodilla", "ARTROSCOPIA RODILLA"),
  surgery("cataratas", "Operación de cataratas", "CATARATA", true),
  surgery("colelitiasis", "Colelitiasis", "COLELITIASIS"),
  surgery("hallux-valgus", "Hallux valgus", "HALLUX VALGUS"),
  surgery("hernia-inguinal-ventral", "Hernia inguinal / ventral", "HERNIA INGUINAL/VENTRAL"),
  surgery("hiperplasia-benigna-prostata", "Hiperplasia benigna de próstata", "HIPERPLASIA BENIGNA PROSTATA"),
  surgery("protesis-cadera", "Prótesis de cadera", "PROTESIS CADERA", true),
  surgery("protesis-rodilla", "Prótesis de rodilla", "PROTESIS RODILLA", true),
  surgery("quiste-pilonidal", "Quiste pilonidal", "QUISTE PILONIDAL"),
  surgery("sindrome-tunel-carpiano", "Síndrome del túnel carpiano", "SINDROME TUNEL CARPIANO"),
  surgery("varices-miembros-inferiores", "Varices de miembros inferiores", "VARICES MM.II."),
]);

const CASE_BY_ITEM = new Map(HEALTH_CASES.map((entry) => [`${entry.domain}|${entry.item}`, entry]));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function formatCut(dataDate) {
  const [year, month] = dataDate.split("-").map(Number);
  return new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, 1)));
}

function formatCheckedOn(date = new Date()) {
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(date);
}

export function buildHealthData({ base, observationsByHospital, dataDate, checkedOn = formatCheckedOn(), meta = {} }) {
  if (!base || typeof base !== "object") throw new Error("Falta la base de salud.json.");
  if (!dataDate || !/^\d{4}-\d{2}-\d{2}$/.test(dataDate)) throw new Error(`Fecha de corte inválida: ${dataDate}`);
  const hospitalIds = Object.keys(base.hospitals ?? {});
  if (!hospitalIds.length) throw new Error("La base no contiene hospitales.");
  const cases = Object.fromEntries(HEALTH_CASES.map(({ id, type, name, guarantee180 }) => [
    id, { type, name, guarantee180 },
  ]));
  const waits = [];
  const seen = new Set();
  const covered = new Set();
  for (const hospital of hospitalIds) {
    const observations = observationsByHospital?.[hospital];
    if (!Array.isArray(observations)) throw new Error(`Faltan observaciones para ${hospital}.`);
    for (const observation of observations) {
      const label = observation?.item?.label;
      if (typeof label === "string" && label.trim().toLocaleLowerCase("es") === "total") continue;
      const domain = observation?.dataset?.domain;
      const entry = CASE_BY_ITEM.get(`${domain}|${label}`);
      if (!entry) throw new Error(`Observación no mapeada en ${hospital}: ${domain}/${label}.`);
      const patients = observation.patients;
      const meanWaitDays = observation.meanWaitDays;
      if (!Number.isInteger(patients) || patients < 0) throw new Error(`Pacientes inválidos en ${hospital}/${entry.id}: ${patients}.`);
      if (typeof meanWaitDays !== "number" || !Number.isFinite(meanWaitDays) || meanWaitDays < 0)
        throw new Error(`Demora inválida en ${hospital}/${entry.id}: ${meanWaitDays}.`);
      if (patients === 0 || meanWaitDays === 0) continue;
      const key = `${entry.id}/${hospital}`;
      if (seen.has(key)) throw new Error(`Espera duplicada: ${key}.`);
      seen.add(key);
      covered.add(entry.id);
      waits.push({ healthCase: entry.id, hospital, patients, meanWaitDays });
    }
  }
  const missing = HEALTH_CASES.filter((entry) => !covered.has(entry.id)).map((entry) => entry.id);
  if (missing.length) throw new Error(`Casos sin esperas publicadas: ${missing.join(", ")}.`);
  return {
    meta: {
      ...base.meta,
      ...meta,
      dataDate,
      cut: formatCut(dataDate),
      checkedOn,
      stale: false,
    },
    notices: base.notices,
    cases,
    hospitals: base.hospitals,
    waits,
  };
}

export async function extractHealth({
  base,
  period = DEFAULT_HEALTH_PERIOD,
  fetchImpl = globalThis.fetch,
  delayMs = 400,
  requestTimeoutMs = 30000,
  checkedOn,
  userAgent = "Mozilla/5.0 (compatible; cuida-m/1.0; +https://github.com/sdij/cuida-m)",
}) {
  if (!base) throw new Error("Falta la base de salud.json.");
  for (const hospital of Object.keys(HEALTH_HOSPITALS)) {
    if (!base.hospitals?.[hospital]) throw new Error(`El hospital ${hospital} no existe en la base.`);
  }
  let requests = 0;
  const getJson = async (url) => {
    if (requests > 0 && delayMs > 0) await sleep(delayMs);
    requests += 1;
    const res = await fetchImpl(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(requestTimeoutMs),
      headers: { "user-agent": userAgent },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
    return res.json();
  };
  const release = await getJson(`${ES_PER_BASE}/releases/current`);
  const releaseId = release?.catalog_release_id;
  if (!releaseId) throw new Error("La API de ES·pera no devolvió catalog_release_id.");
  const facetsUrl = `${ES_PER_BASE}/facets?${new URLSearchParams({ community: ES_PER_COMMUNITY, period })}`;
  const facets = await getJson(facetsUrl);
  const facetItems = new Set((facets?.facets?.items ?? []).map((item) => item?.label));
  const missingItems = HEALTH_CASES.filter((entry) => !facetItems.has(entry.item)).map((entry) => entry.item);
  if (missingItems.length) throw new Error(`Faltan casos en ES·pera: ${[...new Set(missingItems)].join(", ")}.`);
  const facetCentres = new Set((facets?.facets?.centres ?? []).map((centre) => centre?.id));
  for (const [hospital, centreId] of Object.entries(HEALTH_HOSPITALS)) {
    if (!facetCentres.has(centreId)) throw new Error(`Falta el hospital ${hospital} (${centreId}) en ES·pera.`);
  }
  const observationsByHospital = {};
  let dataDate = null;
  for (const [hospital, centreId] of Object.entries(HEALTH_HOSPITALS)) {
    const query = new URLSearchParams({
      community: ES_PER_COMMUNITY, period, centreId, limit: "200",
    });
    const payload = await getJson(`${ES_PER_BASE}/observations?${query}`);
    if (payload?.releaseId && payload.releaseId !== releaseId)
      throw new Error(`Release incoherente en ${hospital}: ${payload.releaseId} ≠ ${releaseId}.`);
    if (payload?.pagination?.hasMore) throw new Error(`Demasiadas observaciones para ${hospital}; amplía el límite.`);
    const observations = payload?.observations;
    if (!Array.isArray(observations)) throw new Error(`Respuesta sin observaciones para ${hospital}.`);
    const end = observations.find((observation) => observation?.period?.end)?.period?.end ?? null;
    if (!end) throw new Error(`Sin fecha de corte para ${hospital}.`);
    if (dataDate && dataDate !== end) throw new Error(`Cortes distintos entre hospitales: ${dataDate} y ${end}.`);
    dataDate = end;
    observationsByHospital[hospital] = observations;
  }
  const data = buildHealthData({ base, observationsByHospital, dataDate, checkedOn });
  return { data, releaseId, requestCount: requests };
}
