import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeFestivos, validateFestivos } from "../scripts/lib/datasets/festivos.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixture = async (name) => JSON.parse(await readFile(path.join(root, "tests/fixtures", name), "utf8"));
const local = await fixture("festivos-local-2026.json");
const regional = await fixture("festivos-regional-2026.json");

function normalized(overrides = {}) {
  return normalizeFestivos({
    local: structuredClone(local),
    regional: structuredClone(regional),
    sourceDate: "2026-01-13",
    checkedOn: "27 de diciembre de 2026",
    ...overrides,
  });
}

test("normaliza festivos regionales y locales por municipio y entidad", () => {
  const dataset = normalized();
  assert.equal(dataset.meta.id, "cam-festivos");
  assert.equal(dataset.meta.dataDate, "2026-01-13");
  assert.equal(dataset.meta.license, "CC BY 4.0");
  assert.ok(dataset.meta.limitations.some((x) => /año/i.test(x)));
  const year = dataset.years["2026"];
  assert.deepEqual(year.regional.map((x) => x.date), ["2026-01-01", "2026-05-01", "2026-05-02", "2026-12-25"]);
  assert.equal(year.regional[0].name, "Año Nuevo");
  assert.deepEqual(year.local["023:02"], { name: "Cerceda", dates: ["2026-05-04", "2026-09-14"] });
  assert.deepEqual(year.local["023:00"].dates, ["2026-01-20", "2026-05-15"]);
  assert.deepEqual(year.local["023:03"].dates, ["2026-02-05", "2026-08-24"]);
  assert.deepEqual(year.local["090:00"].dates, ["2026-09-24", "2026-09-25"]);
  assert.deepEqual(validateFestivos(dataset), []);
});

test("rechaza fechas inválidas, año incoherente y claves de ámbito mal formadas", () => {
  const base = normalized();
  const cases = [
    ["fecha imposible", (d) => { d.years["2026"].regional[0].date = "2026-02-30"; }, /fecha inválida/],
    ["año incoherente", (d) => { d.years["2026"].regional[0].date = "2025-01-01"; }, /no coincide con el año/],
    ["clave de ámbito", (d) => { d.years["2026"].local["23:02"] = d.years["2026"].local["023:02"]; delete d.years["2026"].local["023:02"]; }, /clave de ámbito inválida/],
    ["sin años", (d) => { d.years = {}; }, /sin años/],
    ["duplicado", (d) => { d.years["2026"].local["023:02"].dates.push("2026-05-04"); }, /duplicad/],
    ["desordenado", (d) => { d.years["2026"].regional.reverse(); }, /desordenad/],
    ["metadato", (d) => { delete d.meta.source; }, /meta\.source/],
  ];
  for (const [name, mutate, re] of cases) {
    const d = structuredClone(base);
    mutate(d);
    assert.ok(validateFestivos(d).some((e) => re.test(e)), `${name}: ${JSON.stringify(validateFestivos(d))}`);
  }
});

test("la normalización rechaza esquemas de origen que no sean listas de datos", () => {
  assert.throws(() => normalized({ local: { data: null } }), /festivos locales/);
  assert.throws(() => normalized({ regional: {} }), /festivos regionales/);
  assert.throws(() => normalized({ local: { data: [{ ...local.data[0], "año": "20x6" }] } }), /año inválido/);
  assert.throws(() => normalized({ local: { data: [{ ...local.data[0], fecha_festivo: "04/05/2026" }] } }), /fecha inválida/);
});

test("la CLI offline genera un candidato normalizado sin tocar data/current", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "festivos-cli-"));
  try {
    const out = path.join(dir, "cam-festivos.json");
    const r = spawnSync(process.execPath, [
      "scripts/extract-dataset.mjs", "cam-festivos",
      "--local-file", path.join(root, "tests/fixtures/festivos-local-2026.json"),
      "--regional-file", path.join(root, "tests/fixtures/festivos-regional-2026.json"),
      "--source-date", "2026-01-13", "--checked-on", "27 de diciembre de 2026", "--out", out,
    ], { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const dataset = JSON.parse(await readFile(out, "utf8"));
    assert.deepEqual(validateFestivos(dataset), []);
    assert.equal(dataset.years["2026"].local["023:02"].dates.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
