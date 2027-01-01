import test from "node:test";
import assert from "node:assert/strict";
import { buildHealthData, extractHealth, HEALTH_CASES, HEALTH_HOSPITALS } from "../scripts/lib/extract-health.mjs";

const base = {
  meta: {
    dataDate: "2026-10-31",
    cut: "octubre de 2026",
    checkedOn: "21 de noviembre de 2026",
    source: "Comunidad de Madrid / SERMAS, listas de espera",
    stale: false,
  },
  notices: { guarantee180: { text: "Aviso" } },
  hospitals: {
    fjd: { name: "Hospital Universitario Fundación Jiménez Díaz", travelVerified: true, holidayScope: "079:00" },
  },
};

const validObservations = () => HEALTH_CASES.map((entry) => ({
  dataset: { domain: entry.domain },
  item: { label: entry.item },
  patients: 100,
  meanWaitDays: 30,
}));

test("el catálogo de salud cubre 54 casos y conserva los identificadores previos", () => {
  assert.equal(HEALTH_CASES.length, 54);
  assert.deepEqual(HEALTH_CASES.reduce((acc, entry) => {
    acc[entry.type] = (acc[entry.type] ?? 0) + 1;
    return acc;
  }, {}), { consulta: 31, prueba: 11, cirugia: 12 });
  assert.equal(Object.keys(HEALTH_HOSPITALS).length, 12);
  const byId = new Map(HEALTH_CASES.map((entry) => [entry.id, entry]));
  assert.deepEqual([...byId.keys()].filter((id) => [
    "traumatologia", "ginecologia", "oftalmologia", "resonancia", "ecografia",
    "cataratas", "protesis-cadera", "protesis-rodilla",
  ].includes(id)).sort(), [
    "cataratas", "ecografia", "ginecologia", "oftalmologia", "protesis-cadera",
    "protesis-rodilla", "resonancia", "traumatologia",
  ]);
  assert.equal(byId.get("traumatologia").name, "Primera consulta de Traumatología");
  assert.equal(byId.get("resonancia").name, "Resonancia magnética");
  assert.equal(byId.get("ecografia").name, "Ecografía");
  assert.equal(byId.get("cataratas").name, "Operación de cataratas");
  assert.equal(byId.get("protesis-cadera").name, "Prótesis de cadera");
  assert.equal(byId.get("protesis-rodilla").name, "Prótesis de rodilla");
  const guaranteed = HEALTH_CASES.filter((entry) => entry.guarantee180).map((entry) => entry.id).sort();
  assert.deepEqual(guaranteed, ["cataratas", "protesis-cadera", "protesis-rodilla"]);
});

test("buildHealthData normaliza observaciones ES·pera y descarta totales y filas sin espera útil", () => {
  const observations = [
    ...validObservations(),
    { dataset: { domain: "consultation" }, item: { label: "Total" }, patients: 999, meanWaitDays: 40 },
    { dataset: { domain: "surgery" }, item: { label: "TOTAL" }, patients: 0, meanWaitDays: 0 },
    { dataset: { domain: "consultation" }, item: { label: "Alergología" }, patients: 0, meanWaitDays: 0 },
    { dataset: { domain: "surgery" }, item: { label: "HALLUX VALGUS" }, patients: 16, meanWaitDays: 0 },
  ];
  const data = buildHealthData({
    base,
    observationsByHospital: { fjd: observations },
    dataDate: "2026-11-30",
    checkedOn: "1 de enero de 2027",
  });
  assert.equal(Object.keys(data.cases).length, 54);
  assert.equal(data.waits.length, 54);
  assert.deepEqual(data.meta, {
    dataDate: "2026-11-30",
    cut: "noviembre de 2026",
    checkedOn: "1 de enero de 2027",
    source: "Comunidad de Madrid / SERMAS, listas de espera",
    stale: false,
  });
  assert.deepEqual(data.cases.traumatologia, {
    type: "consulta", name: "Primera consulta de Traumatología", guarantee180: false,
  });
  assert.equal(data.cases.cataratas.guarantee180, true);
  assert.ok(data.waits.every((wait) => wait.patients > 0 && wait.meanWaitDays > 0));
});

test("buildHealthData exige un caso con al menos una espera y rechaza observaciones desconocidas o duplicadas", () => {
  const missing = validObservations().slice(1);
  assert.throws(() => buildHealthData({
    base, observationsByHospital: { fjd: missing }, dataDate: "2026-11-30",
  }), /Casos sin esperas publicadas/);
  const unknown = [...validObservations(), {
    dataset: { domain: "consultation" }, item: { label: "Especialidad inventada" }, patients: 1, meanWaitDays: 1,
  }];
  assert.throws(() => buildHealthData({
    base, observationsByHospital: { fjd: unknown }, dataDate: "2026-11-30",
  }), /Observación no mapeada/);
  const duplicate = [...validObservations(), validObservations()[0]];
  assert.throws(() => buildHealthData({
    base, observationsByHospital: { fjd: duplicate }, dataDate: "2026-11-30",
  }), /Espera duplicada/);
});

test("extractHealth lee release, facets y los 12 hospitales con pausa configurable", async () => {
  const extractionBase = {
    ...base,
    hospitals: Object.fromEntries(Object.keys(HEALTH_HOSPITALS).map((id) => [
      id, { name: id, travelVerified: true, holidayScope: "079:00" },
    ])),
  };
  const facets = {
    items: HEALTH_CASES.map((entry) => ({ label: entry.item })),
    centres: Object.values(HEALTH_HOSPITALS).map((id) => ({ id })),
  };
  const urls = [];
  const jsonResponse = (body) => new Response(JSON.stringify(body), {
    status: 200, headers: { "content-type": "application/json" },
  });
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.endsWith("/releases/current")) return jsonResponse({ catalog_release_id: "release-test" });
    if (url.includes("/facets?")) return jsonResponse({ facets });
    if (url.includes("/observations?")) {
      const centreId = new URL(url).searchParams.get("centreId");
      const hospital = Object.entries(HEALTH_HOSPITALS).find(([, id]) => id === centreId)?.[0];
      const observations = hospital === "fjd"
        ? HEALTH_CASES.map((entry) => ({
          dataset: { domain: entry.domain }, item: { label: entry.item }, period: { end: "2026-11-30" },
          patients: 10, meanWaitDays: 5,
        }))
        : [{ dataset: { domain: "consultation" }, item: { label: "Total" }, period: { end: "2026-11-30" }, patients: 0, meanWaitDays: 0 }];
      return jsonResponse({ releaseId: "release-test", pagination: { hasMore: false }, observations });
    }
    throw new Error(`URL inesperada: ${url}`);
  };
  const result = await extractHealth({
    base: extractionBase, period: "2026-11", fetchImpl, delayMs: 0, checkedOn: "1 de enero de 2027",
  });
  assert.equal(result.requestCount, 14);
  assert.equal(urls.length, 14);
  assert.equal(result.releaseId, "release-test");
  assert.equal(result.data.waits.length, 54);
  assert.equal(result.data.meta.dataDate, "2026-11-30");
  assert.equal(result.data.meta.cut, "noviembre de 2026");
});
