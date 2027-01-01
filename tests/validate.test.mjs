import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const validatorPath = path.join(root, "scripts/validate.mjs");

async function validateMutated(layer, mutate) {
  const dir = await mkdtemp(path.join(tmpdir(), "valida-"));
  try {
    await cp(path.join(root, "data/current"), dir, { recursive: true });
    const p = path.join(dir, `${layer}.json`);
    const json = JSON.parse(await readFile(p, "utf8"));
    mutate(json);
    await writeFile(p, JSON.stringify(json, null, 2));
    return spawnSync(process.execPath, [validatorPath, dir], { encoding: "utf8" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function assertRejected(layer, cases) {
  for (const [name, mutate, re] of cases) {
    const r = await validateMutated(layer, mutate);
    assert.notEqual(r.status, 0, `${name}: la validación debía fallar`);
    assert.match(r.stderr + r.stdout, re, name);
  }
}

const listCorridor = (t) => t.corridors.find((c) => c.outbound && c.rideMin);
const matrixCorridor = (t) => t.corridors.find((c) => c.outbound?.some((e) => e.matrix));
const matrixEntry = (c) => c.outbound.find((e) => e.matrix);
const adjustCorridor = (t) => t.corridors.find((c) => c.arrivalAdjust && c.destinations.includes("la-paz") && c.destinations.length === 2);

test("los datos actuales pasan la validación", () => {
  const r = spawnSync(process.execPath, [validatorPath], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test("validate rechaza corredores y gateways mal definidos", async () => {
  await assertRejected("transporte", [
    ["sin corridors", (t) => { delete t.corridors; }, /transporte\.corridors: falta/],
    ["origen desconocido", (t) => { listCorridor(t).origin = "sitio-inexistente"; }, /origen desconocido/],
    ["destino desconocido", (t) => { listCorridor(t).destinations.push("hospital-inexistente"); }, /destino desconocido hospital-inexistente/],
    ["rideMin obligatorio", (t) => { delete listCorridor(t).rideMin; }, /rideMin: obligatorio/],
    ["tabla outbound inexistente", (t) => { listCorridor(t).outbound[0].table = "noExiste"; }, /tabla inexistente noExiste/],
    ["direct no booleano", (t) => { listCorridor(t).outbound[1].direct = "sí"; }, /direct debe ser booleano/],
    ["id duplicado", (t) => { t.corridors[1].id = t.corridors[0].id; }, /id duplicado/],
    ["corredor solapado", (t) => { t.corridors.push({ ...structuredClone(listCorridor(t)), id: "otro-corredor" }); }, /ya cubierto por/],
    ["fuentes PDF de menos", (t) => { t.pdfSources.pop(); }, /pdfSources: deben ser 22 fuentes/],
    ["corredores de menos", (t) => { t.corridors.pop(); }, /corridors: deben ser 46 corredores/],
    ["archivo no oficial", (t) => { t.archiveSources[0].url = "https://example.org/L720.pdf"; }, /archiveSources .*URL de archivo no oficial/],
    ["archivo original no oficial", (t) => { t.archiveSources[0].originalUrl = "https://example.org/L720.pdf"; }, /URL original no oficial/],
    ["archivo sha inválido", (t) => { t.archiveSources[0].sha256 = "abc"; }, /archiveSources .*sha256 inválido/],
    ["zeroWalkDestinations fuera de destinos", (t) => { listCorridor(t).zeroWalkDestinations.push("inventado"); }, /zeroWalkDestinations\.inventado: destino no cubierto/],
    ["matrix inexistente", (t) => { matrixEntry(matrixCorridor(t)).table = "999X"; }, /tabla matricial inexistente 999X/],
    ["matrix sin columnas", (t) => { matrixEntry(matrixCorridor(t)).matrix.depCol = "x"; }, /matrix: debe tener depCol\/arrCol enteros/],
    ["matrix día inválido", (t) => { t.schedules.matrixLines.mataelpinoHospital.lunes = "6:00,6:30"; }, /día inválido/],
    ["arrivalAdjust fuera de destinos", (t) => { adjustCorridor(t).arrivalAdjust = { fjd: 5 }; }, /arrivalAdjust\.fjd: destino no cubierto/],
    ["arrivalAdjust fuera de rango", (t) => { adjustCorridor(t).arrivalAdjust = { "la-paz": 99 }; }, /arrivalAdjust\.la-paz: ajuste fuera de rango/],
    ["returnDestinations fuera de destinos", (t) => { t.corridors.find((c) => c.returnDestinations).returnDestinations = ["inventado"]; }, /returnDestinations\.inventado: destino no cubierto/],
    ["onwardKey desconocido", (t) => { listCorridor(t).onwardKey = "inventado"; }, /onwardKey: intercambiador desconocido inventado/],
    ["returnOffset fuera de rango", (t) => { listCorridor(t).returnOffset = { moncloa: 999 }; }, /returnOffset\.moncloa: ajuste fuera de rango/],
    ["directHospitalGateways hospital desconocido", (t) => { t.directHospitalGateways["creencias"] = "x"; }, /directHospitalGateways\.creencias: hospital desconocido/],
    ["directHospitalGateways gateway inexistente", (t) => { t.directHospitalGateways.villalba = "villalvba"; }, /gateway villalvba no existe en gatewayTravel/],
  ]);
});

test("validate exige tablas de frecuencia bien definidas y referenciadas", async () => {
  await assertRejected("transporte", [
    ["sin frequencyLines", (t) => { delete t.schedules.frequencyLines; }, /schedules\.frequencyLines: falta/],
    ["tablas de frecuencia de menos", (t) => { delete t.schedules.frequencyLines["224H2"]; }, /frequencyLines: deben ser 2 tablas/],
    ["sourceId desconocido", (t) => { t.schedules.frequencyLines["224H1"].sourceId = "0000H1"; }, /sourceId: fuente PDF desconocida/],
    ["día de frecuencia inválido", (t) => {
      t.schedules.frequencyLines["224H1"].days["lunes"] = { rules: [{ from: "6:30", to: "8:50", everyMin: 10 }] };
    }, /día de frecuencia inválido/],
    ["regla de frecuencia sin intervalo", (t) => {
      t.schedules.frequencyLines["224H1"].days["laborable:sep-jul:lectivo:lunes-jueves"].rules[0].everyMin = 0;
    }, /frecuencia inválida/],
    ["regla de frecuencia invertida", (t) => {
      t.schedules.frequencyLines["224H1"].days["sabado:sep-jul"].rules[0].to = "6:00";
    }, /franja de frecuencia inválida/],
    ["hora de frecuencia inválida", (t) => {
      t.schedules.frequencyLines["224H2"].days["laborable:jul-ago:lunes-viernes"].exact[0] = "25:99x";
    }, /hora inválida 25:99x/],
    ["extra de frecuencia inválido", (t) => {
      t.schedules.frequencyLines["224H2"].days["laborable:jul-ago:lunes-viernes"].extras[0].times[0] = "7.15";
    }, /hora inválida 7\.15/],
    ["referencia de frecuencia inexistente", (t) => {
      t.onwardTravel.moncloa.torrejon.frequencyTables.outbound = "noExiste";
    }, /frequencyTables\.outbound: tabla de frecuencia inexistente noExiste/],
  ]);
});

test("validate rechaza tokens excluidos por curaduría en tablas de líneas", async () => {
  await assertRejected("transporte", [
    ["681H2 23:00x condicional", (t) => {
      t.schedules.lines["681H2"].laborable["oct-jun"] += " 23:00x";
    }, /681H2\.laborable\.oct-jun: token 23:00x excluido por curaduría/],
  ]);
});

test("validate exige desglose de tiempos y extras usables desde el hospital", async () => {
  await assertRejected("transporte", [
    ["accessMin obligatorio con frecuencia", (t) => {
      delete t.onwardTravel.moncloa.torrejon.accessMin;
    }, /accessMin: obligatorio con frequencyTables/],
    ["accessMin fuera de rango", (t) => {
      t.onwardTravel.moncloa.torrejon.accessMin = 0;
    }, /accessMin: fuera de rango/],
    ["busRideMin obligatorio con frecuencia", (t) => {
      delete t.onwardTravel.moncloa.torrejon.busRideMin;
    }, /busRideMin: obligatorio con frequencyTables/],
    ["busRideMin fuera de rango", (t) => {
      t.onwardTravel.plaza.torrejon.busRideMin = 0;
    }, /busRideMin: fuera de rango/],
    ["excludeFromHospital inválido", (t) => {
      t.schedules.frequencyLines["224H2"].days["laborable:jul-ago:lunes-viernes"].extras[0].excludeFromHospital = "sí";
    }, /excludeFromHospital: debe ser booleano/],
  ]);
});

test("validate rechaza datos de salud mal definidos", async () => {
  await assertRejected("salud", [
    ["demora fuera de rango", (s) => { s.waits[0].meanWaitDays = -5; }, /demora fuera de rango/],
    ["fila 0/0", (s) => { s.waits[0].patients = 0; s.waits[0].meanWaitDays = 0; }, /fila 0\/0 sin espera publicada/],
    ["caso sin esperas", (s) => {
      const id = Object.keys(s.cases)[0];
      s.waits = s.waits.filter((r) => r.healthCase !== id);
    }, /salud\.waits: caso sin esperas/],
    ["hospital desconocido", (s) => { s.waits[0].hospital = "hospital-inexistente"; }, /hospital desconocido/],
  ]);
});

test("validate acepta esperas dispersas con cobertura por caso", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "valida-dispersa-"));
  try {
    await cp(path.join(root, "data/current"), dir, { recursive: true });
    const p = path.join(dir, "salud.json");
    const salud = JSON.parse(await readFile(p, "utf8"));
    const firstByCase = new Map();
    for (const wait of salud.waits) if (!firstByCase.has(wait.healthCase)) firstByCase.set(wait.healthCase, wait);
    salud.waits = [...firstByCase.values()];
    await writeFile(p, JSON.stringify(salud, null, 2));
    const r = spawnSync(process.execPath, [validatorPath, dir], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("validate rechaza datos de cuidados mal definidos", async () => {
  await assertRejected("cuidados", [
    ["pueblo sin centros", (c) => { c.nearbyTowns[Object.keys(c.nearbyTowns)[0]].push("Inventado"); }, /sin centros en cuidados\.centers/],
    ["falta origen en nearbyTowns", (c) => { delete c.nearbyTowns[Object.keys(c.nearbyTowns)[0]]; }, /falta el origen/],
    ["cuantía invertida", (c) => {
      const k = Object.keys(c.amounts)[0];
      const g = Object.keys(c.amounts[k])[0];
      c.amounts[k][g] = { min: 100, max: 50 };
    }, /rango inválido/],
    ["falta lista de privados", (c) => { delete c.privateCenters; }, /privateCenters: falta la lista/],
    ["privado malformado", (c) => { delete c.privateCenters[0].name; }, /cuidados\.privateCenters: estructura inválida/],
    ["privado duplicado", (c) => { c.privateCenters.push(structuredClone(c.privateCenters[0])); }, /cuidados\.privateCenters: duplicado/],
    ["privado repetido en centros públicos", (c) => {
      c.privateCenters.push({ ...structuredClone(c.centers[0]), url: "https://example.org/ficha" });
    }, /cuidados\.privateCenters: duplicado/],
  ]);
});

test("validate exige ámbitos de festivos válidos y dataset coherente", async () => {
  await assertRejected("transporte", [
    ["origen sin holidayScope", (t) => { delete t.origins.cerceda.holidayScope; }, /transporte\.origins\.cerceda\.holidayScope: clave de ámbito inválida/],
    ["intercambiador con ámbito inexistente", (t) => { t.interchanges.hospital.holidayScope = "999:00"; }, /intercambiador.*ámbito 999:00 inexistente|interchanges\.hospital\.holidayScope: ámbito 999:00 inexistente/],
  ]);
  await assertRejected("salud", [
    ["hospital sin holidayScope", (s) => { delete s.hospitals.fjd.holidayScope; }, /salud\.hospitals\.fjd\.holidayScope: clave de ámbito inválida/],
    ["hospital con ámbito mal formado", (s) => { s.hospitals.fjd.holidayScope = "079"; }, /salud\.hospitals\.fjd\.holidayScope: clave de ámbito inválida/],
  ]);
  await assertRejected("datasets/cam-festivos", [
    ["sin año", (d) => { d.years = {}; }, /years: sin años publicados/],
    ["festivo local con año incoherente", (d) => { d.years["2026"].local["023:02"].dates[0] = "2025-05-04"; }, /no coincide con el año/],
    ["festivo duplicado", (d) => { d.years["2026"].regional.push(structuredClone(d.years["2026"].regional[0])); }, /fecha duplicada/],
    ["año nuevo sin ámbito de la beta", (d) => {
      d.years["2027"] = {
        regional: [{ date: "2027-01-01", name: "Año Nuevo" }],
        local: { "023:00": { name: "El Boalo", dates: ["2027-05-15"] } },
      };
    }, /years\.2027\.local: falta ámbito 023:02/],
  ]);
  await assertRejected("manifest", [
    ["dataDate de dataset incoherente", (m) => { m.datasets["cam-festivos"].dataDate = "2026-01-14"; }, /dataDate no coincide con el dataset/],
    ["dataset stale sin reflejar en estado", (m) => { m.datasets["cam-festivos"].stale = true; m.datasets["cam-festivos"].staleReason = "x"; }, /status incoherente/],
  ]);
});
