import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fmt, parseTime, dur, planTransport, rankHealth, carePlan, resolveDayType, seasonForDate, nextFrequencyDeparture } from "../src/calc.mjs";

const load = async (n) => JSON.parse(await readFile(new URL(`../data/current/${n}.json`, import.meta.url), "utf8"));
const data = { manifest: await load("manifest"), transporte: await load("transporte"),
  salud: await load("salud"), cuidados: await load("cuidados"), festivos: await load("datasets/cam-festivos") };

test("Cerceda → Fundación Jiménez Díaz, estar 9:00 laborable", () => {
  const r = planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "09:00" });
  assert.equal(r.recommended.dep, "7:28");
  assert.equal(r.recommended.line, "672A");
  assert.equal(r.recommended.arr, "8:33");
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.returnVerified, true);
  assert.equal(r.firstReturn.line, "672");
  assert.equal(r.firstReturn.dep, "10:20");
  assert.equal(r.firstReturn.arr, "11:18");
});
test("Colmenar Viejo → La Paz, estar 10:00 laborable", () => {
  const r = planTransport(data, { origin: "colmenar-viejo", destination: "la-paz", arriveBy: "10:00" });
  assert.equal(r.recommended.dep, "9:10");
  assert.equal(r.recommended.line, "726");
  assert.equal(r.recommended.arr, "9:39");
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.returnVerified, true);
  assert.equal(r.returnPartial, false);
  assert.equal(r.firstReturn.line, "724");
  assert.equal(r.firstReturn.dep, "11:06");
  assert.equal(r.firstReturn.arr, "11:30");
});
test("Cerceda → Fundación Jiménez Díaz sin vuelta tras la cita devuelve sin-vuelta", () => {
  const r = planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "22:00", durationMin: 120 });
  assert.equal(r.verdict, "sin-vuelta");
  assert.equal(r.noReturn, true);
  assert.equal(r.firstReturn.available, false);
  assert.equal(r.firstReturn.dep, null);
});
test("Hospital de Torrejón usa la frecuencia verificada de la 224", () => {
  const guadarrama = planTransport(data, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00" });
  assert.equal(guadarrama.criticalGapMin, 20);
  assert.match(guadarrama.route, /224 al Hospital de Torrejón \(cada 6-20 min laborable; 20 min fin de semana; ≈45 min\)/);
  const colmenar = planTransport(data, { origin: "colmenar-viejo", destination: "torrejon", arriveBy: "10:00" });
  assert.equal(colmenar.criticalGapMin, 20);
  const cerceda = planTransport(data, { origin: "cerceda", destination: "torrejon", arriveBy: "10:00" });
  assert.match(cerceda.route, /224 al Hospital de Torrejón \(cada 6-20 min laborable; 20 min fin de semana; ≈45 min\)/);
  assert.match(data.transporte.cercedaHospitalTravel.torrejon.route, /224 Avenida de América → Hospital de Torrejón \(cada 6-20 min laborable; 15-20 min fin de semana/);
});
test("Salud traumatología desde Cerceda: Villalba primero", () => {
  const rows = rankHealth(data, { origin: "cerceda", healthCase: "traumatologia" });
  assert.equal(rows[0].hospital, "villalba");
  assert.equal(rows[0].score, 25.6);
  assert.equal(rows.length, 12);
});
test("Cuidados sin solicitar, vive sola, desde Cerceda", () => {
  const r = carePlan(data, { origin: "cerceda", phase: "sin-solicitar", livesAlone: true });
  assert.match(r.entity, /Mancomunidad Las Cañadas/);
  assert.ok(r.steps.some((s) => /teleasistencia/i.test(s)));
  assert.ok(r.steps.some((s) => /S13/.test(s)));
  assert.equal(r.centers.length, 6);
  assert.ok(r.centers.every((c) => ["Collado Villalba", "Moralzarzal", "Colmenar Viejo"].includes(c.town)));
  assert.ok(r.amounts.pecef);
  assert.ok(r.homeHelpHours.II);
  const publicPref = carePlan(data, { origin: "cerceda", preference: "publica", phase: "valorado", grade: "II" });
  assert.ok(publicPref.steps.some((s) => /financiación pública/i.test(s)));
  assert.match(publicPref.steps[0], /II/);
});
test("Hospital lejano marcado poco razonable", () => {
  const r = planTransport(data, { origin: "cerceda", destination: "infanta-elena", arriveBy: "10:00" });
  assert.equal(r.pocoRazonable, true);
});
test("margen insuficiente devuelve no-llegas aunque llegue a la hora exacta", () => {
  const r = planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "06:40", marginMin: 15 });
  assert.equal(r.verdict, "no-llegas");
  assert.match(r.headline, /margen/);
});
test("corredor con matriz 724 y ajuste de llegada a La Paz", () => {
  const r = planTransport(data, { origin: "cerceda", destination: "la-paz", arriveBy: "10:00" });
  assert.equal(r.recommended.dep, "8:25");
  assert.equal(r.recommended.line, "724");
  assert.equal(r.recommended.arr, "9:29");
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.scheduleConfidence, "verificado");
  assert.equal(r.returnPartial, false);
  assert.equal(r.firstReturn.line, "724");
  assert.equal(r.firstReturn.dep, "11:06");
  assert.equal(r.firstReturn.arr, "12:00");
  assert.match(r.headline, /Primera vuelta verificada/);
});
test("returnOffset en tablas de líneas solo desplaza la salida, no la llegada", () => {
  const d = structuredClone(data);
  d.transporte.origins["test-origin"] = { name: "Test" };
  d.transporte.schedules.lines.TEST = { laborable: { "oct-jun": "8:00 10:00", "jul-sep": "8:00 10:00", agosto: "8:00 10:00" }, sabado: "8:00", domingo: "8:00" };
  d.transporte.corridors.push({ id: "test-offset", origin: "test-origin", destinations: ["fjd"], rideMin: 20,
    outbound: [{ line: "T", table: "TEST" }], return: [{ line: "T", table: "TEST" }], returnOffset: { fjd: 5 } });
  const r = planTransport(d, { origin: "test-origin", destination: "fjd", arriveBy: "08:50", durationMin: 30, dayType: "laborable", season: "oct-jun" });
  assert.equal(r.firstReturn.dep, "10:05");
  assert.equal(r.firstReturn.arr, "10:20");
});
test("sin corredor verificado devuelve estimación con motivo y franja", () => {
  const sinCorredor = structuredClone(data);
  sinCorredor.transporte.corridors = sinCorredor.transporte.corridors.filter(
    (c) => !(c.origin === "mataelpino" && c.destinations.includes("hospital")));
  const r = planTransport(sinCorredor, { origin: "mataelpino", destination: "hospital", arriveBy: "10:00" });
  assert.equal(r.verdict, "por-verificar");
  assert.equal(r.exact, false);
  assert.equal(r.recommended.line, null);
  assert.equal(r.scheduleConfidence, "estimado");
  assert.equal(r.estimateReason, "sin-corredor");
  assert.match(r.headline, /Sin horario verificado para este trayecto/);
  assert.ok(r.departureWindow);
  assert.match(r.headline, /salida orientativa entre/);
  assert.ok(r.warnings.some((w) => /orientativa/.test(w)));
});
test("corredores 724 de El Boalo y Mataelpino a Colmenar con expediciones verificadas", () => {
  for (const [origin, dep, satDep] of [["el-boalo", "8:35", "7:45"], ["mataelpino", "8:20", "7:30"]]) {
    const laborable = planTransport(data, { origin, destination: "colmenar", arriveBy: "10:00" });
    assert.equal(laborable.verdict, "llegas-y-vuelves");
    assert.equal(laborable.scheduleConfidence, "verificado");
    assert.equal(laborable.recommended.line, "724");
    assert.equal(laborable.recommended.dep, dep);
    assert.equal(laborable.recommended.arr, "9:05");
    assert.equal(laborable.returnVerified, true);
    assert.equal(laborable.returnPartial, false);
    const sabado = planTransport(data, { origin, destination: "colmenar", dayType: "sabado", arriveBy: "10:00" });
    assert.equal(sabado.verdict, "llegas-y-vuelves");
    assert.equal(sabado.scheduleConfidence, "verificado");
    assert.equal(sabado.recommended.dep, satDep);
    assert.equal(sabado.recommended.arr, "8:15");
  }
});
test("corredores 720 intermedios usan pasos aproximados y cotas conservadoras", () => {
  const cerceda = planTransport(data, { origin: "cerceda", destination: "hospital", arriveBy: "10:00" });
  assert.equal(cerceda.verdict, "llegas-y-vuelves");
  assert.equal(cerceda.scheduleConfidence, "verificado");
  assert.equal(cerceda.recommended.line, "720");
  assert.equal(cerceda.recommended.dep, "8:35");
  assert.equal(cerceda.recommended.arr, "8:45");
  assert.equal(cerceda.firstReturn.line, "720");
  assert.equal(cerceda.firstReturn.dep, "13:00");
  assert.match(cerceda.route, /paso aproximado/);

  const boalo = planTransport(data, { origin: "el-boalo", destination: "hospital", arriveBy: "10:00" });
  assert.equal(boalo.recommended.line, "720");
  assert.equal(boalo.recommended.dep, "8:25");
  assert.equal(boalo.recommended.arr, "8:45");

  const domingo = planTransport(data, { origin: "cerceda", destination: "collado", dayType: "domingo", arriveBy: "10:00" });
  assert.equal(domingo.recommended.line, "720");
  assert.equal(domingo.recommended.dep, "9:20");
  assert.equal(domingo.recommended.arr, "9:40");

  const moralHospital = planTransport(data, { origin: "moralzarzal", destination: "hospital", dayType: "domingo", arriveBy: "12:00" });
  assert.equal(moralHospital.verdict, "llegas-y-vuelves");
  assert.equal(moralHospital.scheduleConfidence, "verificado");
  assert.equal(moralHospital.recommended.line, "720");
  assert.equal(moralHospital.recommended.dep, "10:35");
  assert.equal(moralHospital.recommended.arr, "10:45");

  const moralHospitalLaborable = planTransport(data, { origin: "moralzarzal", destination: "hospital", arriveBy: "9:15" });
  assert.equal(moralHospitalLaborable.recommended.line, "670");
  assert.equal(moralHospitalLaborable.recommended.dep, "8:40");
  assert.equal(moralHospitalLaborable.recommended.arr, "8:55");
  assert.equal(moralHospitalLaborable.firstReturn.line, "670");
  assert.equal(moralHospitalLaborable.firstReturn.dep, "11:00");
  assert.equal(moralHospitalLaborable.firstReturn.arr, "11:15");

  const moralHospitalTarde = planTransport(data, { origin: "moralzarzal", destination: "hospital", arriveBy: "10:00" });
  assert.equal(moralHospitalTarde.recommended.line, "670");
  assert.equal(moralHospitalTarde.recommended.dep, "9:25");
  assert.equal(moralHospitalTarde.recommended.arr, "9:40");

  const moralCollado = planTransport(data, { origin: "moralzarzal", destination: "collado", arriveBy: "10:00" });
  assert.equal(moralCollado.recommended.line, "720");
  assert.equal(moralCollado.recommended.dep, "8:45");
  assert.equal(moralCollado.recommended.arr, "9:15");
  assert.equal(moralCollado.firstReturn.line, "720");
  assert.equal(moralCollado.firstReturn.dep, "12:30");
  assert.equal(moralCollado.firstReturn.arr, "13:00");

  const sotoColmenar = planTransport(data, { origin: "soto-del-real", destination: "colmenar", dayType: "domingo", arriveBy: "12:00" });
  assert.equal(sotoColmenar.recommended.line, "720");
  assert.equal(sotoColmenar.recommended.dep, "11:05");
  assert.equal(sotoColmenar.recommended.arr, "11:15");

  const tarde = planTransport(data, { origin: "cerceda", destination: "hospital", arriveBy: "23:30", durationMin: 5 });
  assert.equal(tarde.verdict, "llegas-y-vuelves");
  assert.equal(tarde.firstReturn.line, "720");
  assert.equal(tarde.firstReturn.dep, "0:00");
  assert.equal(tarde.firstReturn.arr, "0:10");
});
test("corredores combinados de Mataelpino a Hospital y Collado con 672 + 670/720", () => {
  const hospital = planTransport(data, { origin: "mataelpino", destination: "hospital", arriveBy: "10:00" });
  assert.equal(hospital.verdict, "llegas-y-vuelves");
  assert.equal(hospital.scheduleConfidence, "verificado");
  assert.equal(hospital.recommended.line, "672 + 670/720");
  assert.equal(hospital.recommended.dep, "8:17");
  assert.equal(hospital.recommended.arr, "8:45");
  assert.equal(hospital.firstReturn.line, "670/720 + 672");
  assert.equal(hospital.firstReturn.dep, "13:00");
  assert.equal(hospital.firstReturn.arr, "14:05");

  const collado = planTransport(data, { origin: "mataelpino", destination: "collado", arriveBy: "10:00" });
  assert.equal(collado.verdict, "llegas-y-vuelves");
  assert.equal(collado.scheduleConfidence, "verificado");
  assert.equal(collado.recommended.line, "672 + 720");
  assert.equal(collado.recommended.dep, "8:17");
  assert.equal(collado.recommended.arr, "9:15");
  assert.equal(collado.firstReturn.line, "720 + 672");
  assert.equal(collado.firstReturn.dep, "12:30");
  assert.equal(collado.firstReturn.arr, "14:05");

  const hospitalSabado = planTransport(data, { origin: "mataelpino", destination: "hospital", dayType: "sabado", arriveBy: "10:00" });
  assert.equal(hospitalSabado.recommended.dep, "8:08");
  assert.equal(hospitalSabado.recommended.arr, "8:46");

  const hospitalDomingo = planTransport(data, { origin: "mataelpino", destination: "hospital", dayType: "domingo", arriveBy: "10:00" });
  assert.equal(hospitalDomingo.verdict, "llegas-y-vuelves");
  assert.equal(hospitalDomingo.scheduleConfidence, "verificado");
  assert.equal(hospitalDomingo.recommended.dep, "7:37");
  assert.equal(hospitalDomingo.recommended.arr, "9:30");
  assert.equal(hospitalDomingo.firstReturn.dep, "13:45");
  assert.equal(hospitalDomingo.firstReturn.arr, "15:25");

  const colladoDomingo = planTransport(data, { origin: "mataelpino", destination: "collado", dayType: "domingo", arriveBy: "10:00" });
  assert.equal(colladoDomingo.verdict, "llegas-y-vuelves");
  assert.equal(colladoDomingo.recommended.dep, "7:37");
  assert.equal(colladoDomingo.recommended.arr, "9:40");
  assert.equal(colladoDomingo.firstReturn.dep, "13:15");
  assert.equal(colladoDomingo.firstReturn.arr, "15:25");

  const julio = planTransport(data, { origin: "mataelpino", destination: "hospital", season: "jul-sep", arriveBy: "10:00" });
  assert.equal(julio.recommended.dep, "8:12");
  assert.equal(julio.recommended.arr, "8:41");
});
test("Manzanares el Real → Colmenar usa 728 en laborable y 724 en fin de semana", () => {
  const laborable = planTransport(data, { origin: "manzanares-el-real", destination: "colmenar", arriveBy: "10:00" });
  assert.equal(laborable.verdict, "llegas-y-vuelves");
  assert.equal(laborable.scheduleConfidence, "verificado");
  assert.ok(["728", "724"].includes(laborable.recommended.line));
  const sabado = planTransport(data, { origin: "manzanares-el-real", destination: "colmenar", dayType: "sabado", arriveBy: "10:00" });
  assert.equal(sabado.verdict, "llegas-y-vuelves");
  assert.equal(sabado.scheduleConfidence, "verificado");
  assert.equal(sabado.recommended.line, "724");
  assert.equal(sabado.recommended.dep, "9:00");
  assert.equal(sabado.recommended.arr, "9:10");
});
test("corredores 685 de Alpedrete y Guadarrama a Collado con expediciones verificadas", () => {
  for (const [origin, dep] of [["alpedrete", "8:35"], ["guadarrama", "8:20"]]) {
    const r = planTransport(data, { origin, destination: "collado", arriveBy: "10:00" });
    assert.equal(r.verdict, "llegas-y-vuelves");
    assert.equal(r.scheduleConfidence, "verificado");
    assert.equal(r.recommended.line, "685");
    assert.equal(r.recommended.dep, dep);
    assert.equal(r.recommended.arr, "8:50");
    assert.equal(r.returnVerified, true);
    assert.equal(r.returnPartial, false);
    assert.equal(r.firstReturn.line, "685");
  }
});
test("Collado Villalba → Hospital General usa L3 y L4 urbanas con horarios oficiales", () => {
  const l3 = planTransport(data, { origin: "collado-villalba", destination: "villalba", arriveBy: "10:00" });
  assert.equal(l3.verdict, "ida-verificada");
  assert.equal(l3.scheduleConfidence, "verificado");
  assert.equal(l3.travelConfidence, "verificado");
  assert.equal(l3.recommended.line, "L3");
  assert.equal(l3.recommended.dep, "9:10");
  assert.equal(l3.recommended.arr, "9:35");
  assert.equal(l3.departureExact, true);
  assert.equal(l3.arrivalExact, true);
  assert.equal(l3.returnVerified, false);
  assert.equal(l3.firstReturn.estimated, true);
  assert.match(l3.route, /L3\/L4 urbanas/);

  const l4 = planTransport(data, { origin: "collado-villalba", destination: "villalba", arriveBy: "9:40" });
  assert.equal(l4.verdict, "ida-verificada");
  assert.equal(l4.scheduleConfidence, "verificado");
  assert.equal(l4.recommended.line, "L4");
  assert.equal(l4.recommended.dep, "8:45");
  assert.equal(l4.recommended.arr, "9:15");

  const l3e = planTransport(data, { origin: "collado-villalba", destination: "villalba", arriveBy: "8:50" });
  assert.equal(l3e.recommended.line, "L3");
  assert.equal(l3e.recommended.dep, "8:00");
  assert.equal(l3e.recommended.arr, "8:30");

  const l3Corto = planTransport(data, { origin: "collado-villalba", destination: "villalba", arriveBy: "10:40" });
  assert.equal(l3Corto.recommended.line, "L3");
  assert.equal(l3Corto.recommended.dep, "10:05");
  assert.equal(l3Corto.recommended.arr, "10:25");

  const sabado = planTransport(data, { origin: "collado-villalba", destination: "villalba", dayType: "sabado", arriveBy: "10:00" });
  assert.equal(sabado.verdict, "ida-verificada");
  assert.equal(sabado.scheduleConfidence, "verificado");
  assert.equal(sabado.recommended.line, "L4");
  assert.equal(sabado.recommended.dep, "8:45");
  assert.equal(sabado.recommended.arr, "9:15");

  const domingo = planTransport(data, { origin: "collado-villalba", destination: "villalba", dayType: "domingo", arriveBy: "10:00" });
  assert.equal(domingo.verdict, "no-llegas");
  assert.equal(domingo.scheduleConfidence, "verificado");
  assert.equal(domingo.recommended.line, "720");
  assert.equal(domingo.recommended.dep, "10:05");
  assert.equal(domingo.recommended.arr, "10:45");

  const domingoMediodia = planTransport(data, { origin: "collado-villalba", destination: "villalba", dayType: "domingo", arriveBy: "12:00" });
  assert.equal(domingoMediodia.verdict, "ida-verificada");
  assert.equal(domingoMediodia.recommended.line, "720");
  assert.equal(domingoMediodia.recommended.dep, "10:05");
  assert.equal(domingoMediodia.recommended.arr, "10:45");

  const hospital = planTransport(data, { origin: "collado-villalba", destination: "hospital", arriveBy: "10:00" });
  assert.equal(hospital.scheduleConfidence, "verificado");
  assert.equal(hospital.recommended.line, "L3");
  assert.equal(hospital.recommended.dep, "9:10");
  assert.equal(hospital.recommended.arr, "9:35");
});
test("Plaza de Castilla desde Alpedrete, Guadarrama y Moralzarzal se compone vía Moncloa", () => {
  for (const [origin, dep, gateDep, gateLine] of [
    ["alpedrete", "8:15", "681", "681"],
    ["guadarrama", "8:20", "682", "682"],
    ["moralzarzal", "8:22", "671", "671"],
  ]) {
    const r = planTransport(data, { origin, destination: "plaza-castilla", arriveBy: "10:00" });
    assert.equal(r.verdict, "llegas-y-vuelves");
    assert.equal(r.scheduleConfidence, "parcial");
    assert.equal(r.recommended.line, gateLine);
    assert.equal(r.recommended.dep, dep);
    assert.equal(r.departureExact, true);
    assert.equal(r.returnPartial, true);
    assert.match(r.route, new RegExp(`Metro L6/L9 a Plaza de Castilla`));
  }
});
test("Moncloa desde origen con corredor a Plaza se compone como trayecto parcial", () => {
  const r = planTransport(data, { origin: "el-boalo", destination: "moncloa", arriveBy: "10:00" });
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.scheduleConfidence, "parcial");
  assert.equal(r.recommended.line, "724");
  assert.equal(r.recommended.dep, "8:15");
  assert.equal(r.recommended.arr, "9:40");
  assert.equal(r.departureExact, true);
  assert.equal(r.exact, false);
  assert.equal(r.returnPartial, true);
  assert.match(r.route, /724 El Boalo → Plaza de Castilla \+ Metro L9\/L6 a Moncloa/);
});
test("sin servicio verificado ese día devuelve motivo sin servicio y no duplica aviso", () => {
  const sinFinde = structuredClone(data);
  sinFinde.transporte.schedules.matrixLines["720H2"].finde = "";
  const r = planTransport(sinFinde, { origin: "moralzarzal", destination: "hospital", dayType: "domingo", arriveBy: "10:00" });
  assert.equal(r.verdict, "por-verificar");
  assert.equal(r.estimateReason, "sin-servicio-dia");
  assert.equal(r.recommended.line, null);
  assert.match(r.headline, /Sin expediciones verificadas para domingo/);
  assert.ok(r.departureWindow);
  assert.ok(!r.warnings.some((w) => /Horario de fin de semana por verificar/.test(w)));
});
test("corredor parcial y vuelta parcial se marcan como parciales", () => {
  const r = planTransport(data, { origin: "guadarrama", destination: "fjd", arriveBy: "10:00" });
  assert.equal(r.recommended.line, "682");
  assert.equal(r.scheduleConfidence, "parcial");
  assert.equal(r.exact, false);
  assert.equal(r.departureExact, true);
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.returnPartial, true);
  assert.match(r.headline, /Salida verificada/);
  assert.match(r.headline, /llegada estimada/);
  assert.match(r.route, /682 Guadarrama → Moncloa/);
});
test("ida parcial sin vuelta verificada usa el veredicto ida-parcial", () => {
  const mutated = structuredClone(data);
  const c = mutated.transporte.corridors.find((x) => x.id === "colmenar-plaza");
  delete c.return;
  const r = planTransport(mutated, { origin: "colmenar-viejo", destination: "fjd", arriveBy: "10:00" });
  assert.equal(r.verdict, "ida-parcial");
  assert.equal(r.scheduleConfidence, "parcial");
  assert.equal(r.returnVerified, false);
  assert.equal(r.firstReturn.estimated, true);
});
test("entradas de transporte inválidas lanzan errores en español", () => {
  assert.throws(() => planTransport(data, { origin: "nope", destination: "fjd" }), /Origen desconocido/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "nope" }), /Destino desconocido/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", season: "invierno" }), /Temporada no válida/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "25:00" }), /Hora inválida/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", durationMin: -1 }), /duración/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", durationMin: 2000 }), /entre 5 y 720/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", marginMin: -1 }), /margen/);
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", marginMin: 999 }), /entre 0 y 240/);
  assert.throws(() => rankHealth(data, { origin: "nope" }), /Origen desconocido/);
  assert.throws(() => rankHealth(data, { healthCase: "nope" }), /Caso de salud desconocido/);
  assert.throws(() => rankHealth(data, { preference: "nope" }), /Preferencia no válida/);
  assert.throws(() => carePlan(data, { origin: "nope" }), /Origen desconocido/);
  assert.throws(() => carePlan(data, { phase: "nope" }), /Fase no válida/);
  assert.throws(() => carePlan(data, { grade: "IV" }), /Grado no válido/);
  assert.throws(() => carePlan(data, { livesAlone: "si" }), /livesAlone/);
  assert.throws(() => carePlan(data, { preference: "nope" }), /Preferencia no válida/);
});
test("la temporada laborable cambia los horarios recomendados", () => {
  const oct = planTransport(data, { origin: "cerceda", destination: "moncloa", arriveBy: "10:02", season: "oct-jun" });
  const jul = planTransport(data, { origin: "cerceda", destination: "moncloa", arriveBy: "10:02", season: "jul-sep" });
  assert.equal(oct.recommended.dep, "8:10");
  assert.equal(oct.season, "oct-jun");
  assert.equal(jul.recommended.dep, "8:45");
  assert.equal(jul.season, "jul-sep");
});
test("última vuelta 672A a las 23:00 desde Moncloa", () => {
  const r = planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "22:00", durationMin: 40 });
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.firstReturn.line, "672A");
  assert.equal(r.firstReturn.dep, "23:00");
  assert.equal(r.firstReturn.arr, "23:58");
});
test("los avisos legales y fechados salen de los datos versionados", () => {
  const transport = planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "09:00" });
  assert.ok(transport.warnings.includes(data.transporte.notices.holidays.text));
  assert.equal(transport.notices[0].source, data.transporte.notices.holidays.source);

  const care = carePlan(data, { origin: "cerceda", phase: "solicitado" });
  assert.ok(care.steps.includes(data.cuidados.notices.applicationDeadline.text));
  assert.equal(care.notices.applicationDeadline.validFrom, data.cuidados.notices.applicationDeadline.validFrom);
});

test("rankHealth y planTransport exponen la confianza del viaje", () => {
  const rows = rankHealth(data, { origin: "cerceda", healthCase: "traumatologia" });
  const byHospital = Object.fromEntries(rows.map((r) => [r.hospital, r]));
  assert.equal(byHospital.fjd.travelConfidence, "verificado");
  assert.equal(byHospital["la-paz"].travelConfidence, "verificado");
  assert.equal(byHospital["puerta-hierro"].travelConfidence, "parcial");
  assert.ok(rows.some((r) => r.travelConfidence === "parcial"));

  const withoutCorridor = structuredClone(data);
  withoutCorridor.transporte.corridors = withoutCorridor.transporte.corridors.filter((c) => c.origin !== "guadarrama");
  const estimated = rankHealth(withoutCorridor, { origin: "guadarrama", healthCase: "traumatologia" });
  assert.ok(estimated.every((r) => r.travelConfidence === "estimado"));

  const unknownData = structuredClone(data);
  delete unknownData.transporte.gatewayTravel.mataelpino;
  unknownData.transporte.corridors = unknownData.transporte.corridors.filter(
    (c) => !(c.origin === "mataelpino" && c.destinations.includes("hospital")));
  const unknown = rankHealth(unknownData, { origin: "mataelpino", healthCase: "traumatologia" });
  assert.ok(unknown.some((r) => r.travelConfidence === "por-verificar" && r.status === "por-verificar"));

  assert.equal(planTransport(data, { origin: "cerceda", destination: "fjd", arriveBy: "09:00" }).travelConfidence, "verificado");
  assert.equal(planTransport(data, { origin: "guadarrama", destination: "fjd", arriveBy: "10:00" }).travelConfidence, "parcial");
  assert.equal(planTransport(data, { origin: "guadarrama", destination: "plaza-castilla", arriveBy: "10:00" }).travelConfidence, "parcial");

  for (const row of rows) {
    const plan = planTransport(data, { origin: "cerceda", destination: row.hospital });
    assert.equal(row.route, plan.route);
    assert.equal(row.oneWayMin, plan.oneWayMin);
    assert.equal(row.transfers, plan.transfers);
    assert.equal(row.status, plan.status);
    assert.equal(row.travelConfidence, plan.travelConfidence);
  }
});

test("carePlan filtra centros con nearbyTowns de los datos, no con código", () => {
  const without = structuredClone(data);
  delete without.cuidados.nearbyTowns.guadarrama;
  const r = carePlan(without, { origin: "guadarrama", phase: "sin-solicitar" });
  assert.equal(r.centers.length, 0);
  assert.equal(r.privateCenters.length, data.cuidados.privateCenters.length);
  assert.ok(r.privateCenters.every((c) => !c.inNearbyTowns));
  const withAll = carePlan(data, { origin: "guadarrama", phase: "sin-solicitar" });
  assert.ok(withAll.centers.length > 0);
});

test("carePlan muestra todos los centros privados y ordena primero los de nearbyTowns", () => {
  const r = carePlan(data, { origin: "cerceda", phase: "valorado", grade: "II" });
  assert.equal(r.privateCenters.length, data.cuidados.privateCenters.length);
  assert.equal(r.privateCenters[0].inNearbyTowns, true);
  assert.ok(r.privateCenters.some((c) => c.inNearbyTowns));
  assert.ok(r.privateCenters.some((c) => !c.inNearbyTowns));
  const firstOutside = r.privateCenters.findIndex((c) => !c.inNearbyTowns);
  assert.ok(r.privateCenters.slice(0, firstOutside).every((c) => c.inNearbyTowns));
  assert.ok(r.privateCenters.slice(firstOutside).every((c) => !c.inNearbyTowns));
  assert.ok(r.privateCenters.some((c) => c.town === "Guadarrama" && !c.inNearbyTowns));
  const manzanares = carePlan(data, { origin: "manzanares-el-real", phase: "sin-solicitar" });
  assert.equal(manzanares.privateCenters.length, data.cuidados.privateCenters.length);
  assert.ok(manzanares.privateCenters.filter((c) => c.inNearbyTowns).every((c) => ["Colmenar Viejo", "Collado Villalba"].includes(c.town)));
  assert.ok(manzanares.privateCenters[0].inNearbyTowns);
});

test("con preferencia cerca, los privados con corredor verificado van antes dentro de cada grupo", () => {
  const mutated = structuredClone(data);
  mutated.cuidados.privateCenters = [
    { ...data.cuidados.privateCenters.find((c) => c.town === "Soto del Real"), name: "Privado fuera", travelStatus: "corredor-verificado" },
    { ...data.cuidados.privateCenters.find((c) => c.town === "Guadarrama"), name: "Privado fuera sin corredor", travelStatus: "viaje-por-verificar" },
    { ...data.cuidados.privateCenters.find((c) => c.town === "Moralzarzal"), name: "Privado cerca sin corredor", travelStatus: "viaje-por-verificar" },
    { ...data.cuidados.privateCenters.find((c) => c.town === "Collado Villalba"), name: "Privado cerca con corredor", travelStatus: "corredor-verificado" },
  ];
  const r = carePlan(mutated, { origin: "cerceda", phase: "sin-solicitar", preference: "cerca" });
  assert.deepEqual(r.privateCenters.map((c) => c.name), [
    "Privado cerca con corredor", "Privado cerca sin corredor", "Privado fuera", "Privado fuera sin corredor",
  ]);
});

test("el rideMin del corredor gobierna los tiempos de trayecto", () => {
  const mutated = structuredClone(data);
  mutated.transporte.corridors.find((c) => c.origin === "cerceda").rideMin += 10;
  const r = planTransport(mutated, { origin: "cerceda", destination: "fjd", arriveBy: "09:00" });
  assert.equal(r.recommended.dep, "7:28");
  assert.equal(r.recommended.arr, "8:43");
});

test("el directo se marca en los datos (direct: true), no por el sufijo de la línea", () => {
  const mutated = structuredClone(data);
  const c = mutated.transporte.corridors.find((x) => x.id === "cerceda-moncloa-672");
  for (const e of [...c.outbound, ...c.return]) delete e.direct;
  const r = planTransport(mutated, { origin: "cerceda", destination: "fjd", arriveBy: "09:00" });
  assert.notEqual(r.recommended.line, "672A");
});

test("los corredores viven en los datos: sin corridors no hay expediciones verificadas", () => {
  const without = structuredClone(data);
  without.transporte.corridors = [];
  const r = planTransport(without, { origin: "cerceda", destination: "fjd", arriveBy: "09:00" });
  assert.equal(r.verdict, "por-verificar");
  assert.equal(r.exact, false);
  const m = planTransport(without, { origin: "colmenar-viejo", destination: "la-paz", arriveBy: "10:00" });
  assert.equal(m.verdict, "por-verificar");
});

test("directHospitalGateways gobierna la opción directa estimada", () => {
  const without = structuredClone(data);
  without.transporte.corridors = without.transporte.corridors
    .filter((c) => !(c.origin === "guadarrama" && c.destinations.includes("villalba")));
  const base = planTransport(without, { origin: "guadarrama", destination: "villalba", arriveBy: "12:00" });
  assert.equal(base.oneWayMin, 17);
  assert.match(base.route, /680 directa/);
  delete without.transporte.directHospitalGateways.villalba;
  const mut = planTransport(without, { origin: "guadarrama", destination: "villalba", arriveBy: "12:00" });
  assert.notEqual(mut.route, base.route);
});

test("unverifiedOneWayMin de los datos gobierna la estimación sin rutas verificadas", () => {
  const without = structuredClone(data);
  delete without.transporte.gatewayTravel.guadarrama;
  const base = planTransport(without, { origin: "guadarrama", destination: "fjd", arriveBy: "10:00" });
  assert.equal(base.oneWayMin, 150);
  without.transporte.defaults.unverifiedOneWayMin = 200;
  const mutated = planTransport(without, { origin: "guadarrama", destination: "fjd", arriveBy: "10:00" });
  assert.equal(mutated.oneWayMin, 200);
});

test("fmt, parseTime y dur validan y normalizan horas", () => {
  assert.equal(parseTime("09:05"), 545);
  assert.equal(parseTime("7:28"), 448);
  assert.equal(parseTime("7:28e"), 448);
  assert.equal(parseTime("24:00"), 1440);
  assert.throws(() => parseTime("24:01"), /Hora inválida/);
  assert.throws(() => parseTime("9:60"), /Hora inválida/);
  assert.throws(() => parseTime("9:5"), /Hora inválida/);
  assert.throws(() => parseTime("7:28E"), /Hora inválida/);
  assert.equal(fmt(448), "7:28");
  assert.equal(fmt(1440), "0:00");
  assert.equal(dur(59), "59 min");
  assert.equal(dur(59.6), "1 h 00 min");
  assert.equal(dur(60), "1 h 00 min");
  assert.equal(dur(119.6), "2 h 00 min");
});

test("resolveDayType aplica fin de semana, festivo regional y festivo local por entidad", () => {
  const local = resolveDayType({ date: "2026-05-04", holidayScope: "023:02", festivos: data.festivos });
  assert.equal(local.dayType, "domingo");
  assert.equal(local.source, "festivo-local");
  assert.equal(local.holidayName, "Cerceda");
  assert.equal(local.holidays[0].kind, "local");

  const otherEntity = resolveDayType({ date: "2026-05-04", holidayScope: "023:00", festivos: data.festivos });
  assert.equal(otherEntity.dayType, "laborable");
  assert.equal(otherEntity.source, "laborable");

  const otherLocal = resolveDayType({ date: "2026-05-15", holidayScope: "023:00", festivos: data.festivos });
  assert.equal(otherLocal.dayType, "domingo");
  assert.match(otherLocal.holidayName, /El Boalo/);

  const regional = resolveDayType({ date: "2026-05-01", holidayScope: "023:02", festivos: data.festivos });
  assert.equal(regional.dayType, "domingo");
  assert.equal(regional.source, "festivo-regional");
  assert.match(regional.holidayName, /Fiesta del Trabajo/);

  const saturdayHoliday = resolveDayType({ date: "2026-05-02", holidayScope: "023:02", festivos: data.festivos });
  assert.equal(saturdayHoliday.dayType, "sabado");
  assert.equal(saturdayHoliday.source, "sabado");
  assert.match(saturdayHoliday.holidayName, /Comunidad de Madrid/);

  const sunday = resolveDayType({ date: "2026-05-03", holidayScope: "023:02", festivos: data.festivos });
  assert.equal(sunday.dayType, "domingo");
  assert.equal(sunday.source, "domingo");

  assert.throws(() => resolveDayType({ date: "2026-02-30", holidayScope: "023:02", festivos: data.festivos }), /Fecha no válida/);
  assert.equal(seasonForDate("2026-08-15"), "agosto");
  assert.equal(seasonForDate("2026-07-15"), "jul-sep");
  assert.equal(seasonForDate("2026-09-30"), "jul-sep");
  assert.equal(seasonForDate("2026-06-30"), "oct-jun");
});

test("resolveDayType pide modo manual si el año no está publicado y respeta el override", () => {
  const missing = resolveDayType({ date: "2027-01-04", holidayScope: "023:02", festivos: data.festivos });
  assert.equal(missing.calendarAvailable, false);
  assert.equal(missing.needsManual, true);
  assert.equal(missing.reason, "año-sin-publicar");

  const manual = resolveDayType({ date: "2027-01-04", holidayScope: "023:02", festivos: data.festivos, manualDayType: "domingo" });
  assert.equal(manual.dayType, "domingo");
  assert.equal(manual.source, "manual");
  assert.equal(manual.needsManual, false);

  const forced = resolveDayType({ date: "2026-05-04", holidayScope: "023:02", festivos: data.festivos, manualDayType: "laborable" });
  assert.equal(forced.dayType, "laborable");
  assert.equal(forced.source, "manual");
});

test("con 2027 publicado usa festivos regionales y locales sin pedir modo manual", () => {
  const festivos = structuredClone(data.festivos);
  festivos.years["2027"] = {
    regional: [{ date: "2027-01-01", name: "Año Nuevo" }],
    local: { "023:02": { name: "Cerceda", dates: ["2027-05-03"] } },
  };
  const regional = resolveDayType({ date: "2027-01-01", holidayScope: "023:02", festivos });
  assert.equal(regional.dayType, "domingo");
  assert.equal(regional.source, "festivo-regional");
  assert.equal(regional.calendarAvailable, true);
  assert.equal(regional.needsManual, false);
  const local = resolveDayType({ date: "2027-05-03", holidayScope: "023:02", festivos });
  assert.equal(local.dayType, "domingo");
  assert.equal(local.source, "festivo-local");
  assert.equal(local.holidayName, "Cerceda");
  const plan = planTransport({ ...data, festivos }, { origin: "cerceda", destination: "fjd", date: "2027-05-03", arriveBy: "09:00" });
  assert.equal(plan.dayInfo.calendarAvailable, true);
  assert.equal(plan.dayInfo.source, "festivo-local");
  assert.ok(!plan.warnings.some((w) => /Calendario de festivos no disponible para 2027/.test(w)));
});

test("planTransport resuelve ida y vuelta con el ámbito de cada extremo", () => {
  const outboundLocal = planTransport(data, { origin: "cerceda", destination: "fjd", date: "2026-05-04", arriveBy: "09:00" });
  assert.equal(outboundLocal.dayType, "domingo");
  assert.equal(outboundLocal.returnDayType, "laborable");
  assert.equal(outboundLocal.recommended.line, "672");
  assert.equal(outboundLocal.recommended.dep, "7:30");
  assert.equal(outboundLocal.recommended.arr, "8:35");
  assert.equal(outboundLocal.firstReturn.dep, "10:20");
  assert.equal(outboundLocal.dayInfo.holidayName, "Cerceda");
  assert.ok(outboundLocal.warnings.some((w) => /Cerceda/.test(w)));

  const returnLocal = planTransport(data, { origin: "cerceda", destination: "fjd", date: "2026-05-15", arriveBy: "09:00" });
  assert.equal(returnLocal.dayType, "laborable");
  assert.equal(returnLocal.returnDayType, "domingo");
  assert.equal(returnLocal.recommended.line, "672A");
  assert.equal(returnLocal.recommended.dep, "7:28");
  assert.equal(returnLocal.firstReturn.line, "672");
  assert.equal(returnLocal.firstReturn.dep, "11:30");
  assert.match(returnLocal.returnDayInfo.holidayName, /Madrid/);
});

test("un sábado festivo mantiene horario de sábado; el viernes festivo pasa a domingo", () => {
  const saturday = planTransport(data, { origin: "cerceda", destination: "fjd", date: "2026-05-02", arriveBy: "09:00" });
  assert.equal(saturday.dayType, "sabado");
  assert.equal(saturday.returnDayType, "sabado");
  assert.match(saturday.dayInfo.holidayName, /Comunidad de Madrid/);

  const friday = planTransport(data, { origin: "cerceda", destination: "fjd", date: "2026-05-01", arriveBy: "09:00" });
  assert.equal(friday.dayType, "domingo");
  assert.equal(friday.returnDayType, "domingo");
  assert.equal(friday.recommended.line, "672");
  assert.equal(friday.recommended.dep, "7:30");
});

test("la fecha fija la temporada salvo que se indique otra", () => {
  const agosto = planTransport(data, { origin: "cerceda", destination: "moncloa", date: "2026-08-15", arriveBy: "10:02" });
  assert.equal(agosto.season, "agosto");
  assert.equal(agosto.dayType, "sabado");
  const explicit = planTransport(data, { origin: "cerceda", destination: "moncloa", date: "2026-08-15", arriveBy: "10:02", season: "oct-jun" });
  assert.equal(explicit.season, "oct-jun");
});

test("fecha sin año publicado avisa y admite override manual", () => {
  const auto = planTransport(data, { origin: "cerceda", destination: "fjd", date: "2027-01-04", arriveBy: "09:00" });
  assert.equal(auto.dayInfo.calendarAvailable, false);
  assert.equal(auto.dayInfo.needsManual, true);
  assert.ok(auto.warnings.some((w) => /Calendario de festivos no disponible para 2027/.test(w)));

  const manual = planTransport(data, { origin: "cerceda", destination: "fjd", date: "2027-01-04", dayType: "domingo", arriveBy: "09:00" });
  assert.equal(manual.dayType, "domingo");
  assert.equal(manual.returnDayType, "domingo");
  assert.equal(manual.recommended.line, "672");
  assert.equal(manual.recommended.dep, "7:30");
  assert.throws(() => planTransport(data, { origin: "cerceda", destination: "fjd", date: "04/05/2026" }), /Fecha no válida/);
});

test("rankHealth expone día de ida, día de vuelta y veredicto conscientes de la fecha", () => {
  const rows = rankHealth(data, { origin: "cerceda", healthCase: "traumatologia", date: "2026-05-04" });
  assert.equal(rows.length, 12);
  const villalba = rows.find((r) => r.hospital === "villalba");
  assert.equal(villalba.dayType, "domingo");
  assert.equal(villalba.returnDayType, "laborable");
  assert.ok(["llegas-y-vuelves", "ida-verificada", "sin-vuelta", "ida-parcial", "por-verificar", "no-llegas"].includes(villalba.verdict));
  assert.equal(typeof villalba.score, "number");
  for (const row of rows) {
    assert.ok(["laborable", "sabado", "domingo"].includes(row.dayType));
    assert.ok(["laborable", "sabado", "domingo"].includes(row.returnDayType));
    assert.ok(typeof row.verdict === "string");
  }
});

test("nextFrequencyDeparture aplica espera máxima en reglas y horas exactas en listas", () => {
  const h1 = data.transporte.schedules.frequencyLines["224H1"];
  const sat = nextFrequencyDeparture(h1, { dayType: "sabado", season: "oct-jun", readyTime: parseTime("8:42") });
  assert.deepEqual(sat, { departure: parseTime("8:57"), waitMaxMin: 15, exact: false, dayKey: "sabado:sep-jul" });
  const early = nextFrequencyDeparture(h1, { dayType: "sabado", season: "oct-jun", readyTime: parseTime("6:30") });
  assert.equal(early.departure, parseTime("6:40"));
  assert.equal(early.exact, true);
  assert.equal(early.waitMaxMin, 10);
  assert.equal(nextFrequencyDeparture(h1, { dayType: "domingo", season: "agosto", readyTime: parseTime("24:00") + 1 }), null);
});

test("nextFrequencyDeparture resuelve temporada, fecha y extras de viernes", () => {
  const h1 = data.transporte.schedules.frequencyLines["224H1"];
  const ambiguous = nextFrequencyDeparture(h1, { dayType: "sabado", season: "jul-sep", readyTime: parseTime("8:42") });
  assert.equal(ambiguous.departure, parseTime("9:02"));
  assert.equal(ambiguous.dayKey, "sabado:jul-ago");

  const friday = nextFrequencyDeparture(h1, { dayType: "laborable", season: "jul-sep",
    date: "2026-07-17", readyTime: parseTime("14:50") });
  assert.equal(friday.departure, parseTime("15:00"));
  assert.equal(friday.exact, true);

  const monday = nextFrequencyDeparture(h1, { dayType: "laborable", season: "jul-sep",
    date: "2026-07-20", readyTime: parseTime("14:50") });
  assert.equal(monday.departure, parseTime("15:05"));
  assert.equal(monday.exact, false);

  const august = nextFrequencyDeparture(h1, { dayType: "laborable", season: "jul-sep",
    date: "2026-08-10", readyTime: parseTime("8:42") });
  assert.equal(august.departure, parseTime("8:52"));
  assert.equal(august.dayKey, "laborable:jul-ago:lunes-viernes");
});

test("Torrejón calcula la conexión conservadora de la 224 y muestra su detalle", () => {
  const r = planTransport(data, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00", durationMin: 60, marginMin: 15 });
  assert.equal(r.scheduleConfidence, "parcial");
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.recommended.line, "682");
  assert.equal(r.recommended.dep, "7:40");
  assert.equal(r.recommended.arr, "9:45");
  assert.deepEqual(r.onwardOutbound, {
    gateway: "moncloa", gatewayArr: parseTime("8:38"), readyAt: parseTime("8:52"),
    departure: parseTime("9:00"), latestDeparture: parseTime("9:00"), waitMaxMin: 8,
    hospitalArr: parseTime("9:45"), exact: false, table: "224H1", line: "224", accessMin: 14, busRideMin: 45,
  });
  assert.equal(r.firstReturn.line, "682");
  assert.equal(r.firstReturn.dep, "12:40");
  assert.equal(r.firstReturn.arr, "13:38");
  assert.deepEqual(r.onwardReturn, {
    gateway: "moncloa", hospitalReady: parseTime("11:05"), departure: parseTime("11:15"),
    waitMaxMin: 10, avAmericaArr: parseTime("12:00"), gatewayArr: parseTime("12:14"),
    exact: true, table: "224H2", line: "224", accessMin: 14, busRideMin: 45,
  });
  const h1 = r.frequencyDetails.find((f) => f.key === "224H1");
  const h2 = r.frequencyDetails.find((f) => f.key === "224H2");
  assert.equal(h1.summary, "Laborable: cada 6-20 min · Sábado: cada 15-20 min · Domingo: cada 20 min");
  assert.equal(h2.summary, "Laborable: horas exactas · Sábado: cada 15-20 min · Domingo: cada 20 min");
  assert.equal(h1.maxHeadwayMin, 20);
  assert.equal(h1.source.url, "https://www.crtm.es/datos_lineas/horarios/8224H1.pdf");
  assert.ok(h1.notes.some((n) => /La Zarzuela/.test(n)));
  assert.ok(h2.notes.some((n) => /Plaza de España/.test(n)));
});

test("si la 224 no tiene servicio tras el intercambiador no inventa conexión", () => {
  const mutated = structuredClone(data);
  mutated.transporte.schedules.frequencyLines["224H1"].days = {
    "domingo:jul-ago": { rules: [{ from: "6:40", to: "6:40", everyMin: 20 }] },
  };
  const r = planTransport(mutated, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00" });
  assert.equal(r.verdict, "por-verificar");
  assert.equal(r.estimateReason, "sin-conexion");
  assert.equal(r.onwardOutbound, null);
  assert.match(r.headline, /Sin salida de la 224 tras llegar al intercambiador/);
});

test("Torrejón usa laborable orientativo sin filtrar por día de semana si falta calendario o es manual", () => {
  const cases = [
    { date: "2027-01-09" },
    { date: "2026-12-12", dayType: "laborable" },
  ];
  for (const opts of cases) {
    const r = planTransport(data, { origin: "guadarrama", destination: "torrejon",
      arriveBy: "10:00", durationMin: 60, marginMin: 15, ...opts });
    assert.equal(r.dayType, "laborable");
    assert.notEqual(r.estimateReason, "sin-conexion");
    assert.notEqual(r.verdict, "por-verificar");
    assert.ok(r.onwardOutbound);
    assert.ok(r.onwardReturn);
  }
});

test("si no hay vuelta tras una conexión sin salida no formatea NaN", () => {
  const mutated = structuredClone(data);
  mutated.transporte.schedules.frequencyLines["224H2"].days = {};
  mutated.transporte.schedules.lines["682H1"].laborable["oct-jun"] = "";
  const r = planTransport(mutated, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00" });
  assert.equal(r.returnVerified, false);
  assert.equal(r.noReturn, true);
  assert.deepEqual(r.firstReturn, { line: null, dep: null, arr: null, estimated: false, available: false });
});

test("frequencyDetails devuelve source null si falta el PDF referenciado", () => {
  const mutated = structuredClone(data);
  mutated.transporte.pdfSources = mutated.transporte.pdfSources.filter((s) => s.id !== "8224H1");
  const r = planTransport(mutated, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00" });
  const h1 = r.frequencyDetails.find((f) => f.key === "224H1");
  assert.equal(h1.source, null);
});

test("las tablas de líneas ajenas a la conexión 224 conservan sus salidas con sufijo x", () => {
  const r = planTransport(data, { origin: "guadarrama", destination: "moncloa", arriveBy: "8:55" });
  assert.equal(r.recommended.line, "682");
  assert.equal(r.recommended.dep, "7:40");
  assert.equal(r.recommended.arr, "8:38");
});

test("681H2 no usa la salida 23:00x limitada a viernes y vísperas de festivo", () => {
  for (const date of ["2026-12-07", "2026-12-04"]) {
    const r = planTransport(data, { origin: "alpedrete", destination: "moncloa", date,
      dayType: "laborable", arriveBy: "23:59", durationMin: 5, marginMin: 0 });
    assert.equal(r.recommended.line, "681");
    assert.equal(r.recommended.dep, "21:45");
  }
});

test("nextFrequencyDeparture excluye x/cx y extras no usables desde el hospital", () => {
  const h2 = data.transporte.schedules.frequencyLines["224H2"];
  const monday = { dayType: "laborable", season: "oct-jun", date: "2026-12-07", fromHospital: true };
  const skipX = nextFrequencyDeparture(h2, { ...monday, readyTime: parseTime("6:20") });
  assert.equal(skipX.departure, parseTime("7:05"));
  assert.equal(skipX.exact, true);

  const viaC = nextFrequencyDeparture(h2, { ...monday, readyTime: parseTime("7:20") });
  assert.equal(viaC.departure, parseTime("7:25"));
  assert.equal(viaC.exact, true);

  const table = structuredClone(h2);
  const day = table.days["laborable:jul-ago:lunes-viernes"];
  day.extras.push({ label: "Solo Plaza de España", days: "lunes-viernes", times: ["16:07"], excludeFromHospital: true });
  day.extras.push({ label: "Bus-VAO", days: "lunes-viernes", times: ["16:09"] });
  const julyMonday = { dayType: "laborable", season: "jul-sep", date: "2026-07-20", readyTime: parseTime("16:05") };
  const fromHospital = nextFrequencyDeparture(table, { ...julyMonday, fromHospital: true });
  assert.equal(fromHospital.departure, parseTime("16:09"));
  const fromPlaza = nextFrequencyDeparture(table, { ...julyMonday, fromHospital: false });
  assert.equal(fromPlaza.departure, parseTime("16:07"));
});
