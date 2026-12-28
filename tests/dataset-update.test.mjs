import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runDatasetUpdate } from "../scripts/lib/dataset-core.mjs";
import { markLayerStale } from "../scripts/lib/update-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function makeRoot() {
  const dir = await mkdtemp(path.join(tmpdir(), "puedo-dataset-"));
  await cp(path.join(root, "config"), path.join(dir, "config"), { recursive: true });
  await cp(path.join(root, "data"), path.join(dir, "data"), { recursive: true });
  await rm(path.join(dir, "data/quarantine"), { recursive: true, force: true });
  await rm(path.join(dir, "data/versions"), { recursive: true, force: true });
  const manifestPath = path.join(dir, "data/current/manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.version = "2026-12-22";
  manifest.generatedAt = "2026-12-22";
  manifest.status = "ok";
  for (const item of [...Object.values(manifest.layers), ...Object.values(manifest.datasets ?? {})]) {
    item.stale = false;
    delete item.staleReason;
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  return dir;
}

async function datasetUrls() {
  const config = JSON.parse(await readFile(path.join(root, "config/sources.json"), "utf8"));
  const ds = config.datasets.find((d) => d.id === "cam-festivos");
  return { local: ds.url, regional: ds.also[0] };
}

function rawFromCurrent(ds) {
  const bucket = ds.years["2026"];
  const local = Object.entries(bucket.local).flatMap(([key, scope]) => {
    const [municipio_codigo, entidad_codigo] = key.split(":");
    return scope.dates.map((fecha_festivo) => ({
      municipio_codigo, entidad_codigo, municipio_nombre: scope.name, entidad_nombre: scope.name,
      año: "2026", fecha_festivo,
    }));
  });
  const regional = bucket.regional.map((h) => ({ festividad: h.name, año: "2026", fecha_festivo: h.date }));
  return { local: { data: local }, regional: { data: regional } };
}

async function baselineState(raw) {
  const { local, regional } = await datasetUrls();
  const entry = (text) => {
    const buf = Buffer.from(text);
    return { sha256: createHash("sha256").update(buf).digest("hex"), etag: '"base"', size: buf.length, checkedAt: "2026-12-21T00:00:00.000Z" };
  };
  return { updatedAt: "2026-12-21T00:00:00.000Z", sources: {
    [local]: entry(JSON.stringify(raw.local)),
    [regional]: entry(JSON.stringify(raw.regional)),
  } };
}

function fakeFetch(raw, { fail = null, lastModified = "Tue, 13 Jan 2026 00:00:00 GMT" } = {}) {
  return async (url) => {
    if (url === fail) throw new Error("network down");
    const { local, regional } = await datasetUrls();
    if (url === local) return new Response(JSON.stringify(raw.local), { status: 200, headers: { "content-type": "application/json", "last-modified": lastModified } });
    if (url === regional) return new Response(JSON.stringify(raw.regional), { status: 200, headers: { "content-type": "application/json", "last-modified": lastModified } });
    return new Response("no", { status: 404 });
  };
}

async function readManifest(dir) {
  return JSON.parse(await readFile(path.join(dir, "data/current/manifest.json"), "utf8"));
}

test("dataset sin cambios limpia solo su stale y conserva la versión", async () => {
  const dir = await makeRoot();
  try {
    const current = JSON.parse(await readFile(path.join(dir, "data/current/datasets/cam-festivos.json"), "utf8"));
    const raw = rawFromCurrent(current);
    await writeFile(path.join(dir, "data/state.json"), JSON.stringify(await baselineState(raw), null, 2));
    const manifestPath = path.join(dir, "data/current/manifest.json");
    const manifest = await readManifest(dir);
    manifest.datasets["cam-festivos"].stale = true;
    manifest.datasets["cam-festivos"].staleReason = "fallo previo";
    manifest.status = "stale";
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

    const report = await runDatasetUpdate({ root: dir, fetchImpl: fakeFetch(raw), now: "2026-12-28T10:00:00.000Z" });
    assert.equal(report.outcome, "no-change");
    assert.equal(report.promoted, false);
    const after = await readManifest(dir);
    assert.equal(after.version, "2026-12-22");
    assert.equal(after.status, "ok");
    assert.equal(after.datasets["cam-festivos"].stale, false);
    assert.equal(after.datasets["cam-festivos"].staleReason, undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("dataset con cambio válido promueve, versiona y actualiza manifest y estado", async () => {
  const dir = await makeRoot();
  try {
    const current = JSON.parse(await readFile(path.join(dir, "data/current/datasets/cam-festivos.json"), "utf8"));
    const raw = rawFromCurrent(current);
    await writeFile(path.join(dir, "data/state.json"), JSON.stringify(await baselineState(raw), null, 2));
    raw.regional.data.push({ festividad: "Festivo de prueba", año: "2026", fecha_festivo: "2026-12-24" });

    const report = await runDatasetUpdate({ root: dir, fetchImpl: fakeFetch(raw, { lastModified: "Sun, 20 Dec 2026 08:00:00 GMT" }), now: "2026-12-28T10:00:00.000Z" });
    assert.equal(report.outcome, "promoted");
    assert.equal(report.promoted, true);
    assert.equal(report.changes.length, 1);
    const updated = JSON.parse(await readFile(path.join(dir, "data/current/datasets/cam-festivos.json"), "utf8"));
    assert.ok(updated.years["2026"].regional.some((h) => h.date === "2026-12-24"));
    assert.equal(updated.meta.dataDate, "2026-12-20");
    assert.equal(updated.meta.checkedOn, "28 de diciembre de 2026");
    const manifest = await readManifest(dir);
    assert.equal(manifest.version, "2026-12-28");
    assert.equal(manifest.generatedAt, "2026-12-28");
    assert.equal(manifest.datasets["cam-festivos"].dataDate, "2026-12-20");
    assert.equal(manifest.datasets["cam-festivos"].checkedOn, "28 de diciembre de 2026");
    assert.equal(manifest.datasets["cam-festivos"].stale, false);
    assert.equal(manifest.status, "ok");
    const state = JSON.parse(await readFile(path.join(dir, "data/state.json"), "utf8"));
    assert.equal(state.updatedAt, "2026-12-28T10:00:00.000Z");
    await access(path.join(dir, "data/versions/backup-2026-12-28-cam-festivos/cam-festivos.json"));
    const log = JSON.parse(await readFile(path.join(dir, "data/changelog.json"), "utf8"));
    assert.equal(log.at(-1).dataset, "cam-festivos");
    assert.equal(log.at(-1).outcome, "promoted");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("fallo de fuente marca solo el dataset stale y una capa no lo limpia", async () => {
  const dir = await makeRoot();
  try {
    const datasetPath = path.join(dir, "data/current/datasets/cam-festivos.json");
    const beforeDataset = await readFile(datasetPath, "utf8");
    const current = JSON.parse(beforeDataset);
    const raw = rawFromCurrent(current);
    await writeFile(path.join(dir, "data/state.json"), JSON.stringify(await baselineState(raw), null, 2));
    const { regional } = await datasetUrls();

    const report = await runDatasetUpdate({ root: dir, fetchImpl: fakeFetch(raw, { fail: regional }), now: "2026-12-28T10:00:00.000Z" });
    assert.equal(report.outcome, "source-failure");
    assert.equal(report.quarantined, true);
    assert.equal(report.failures.length, 1);
    assert.equal(await readFile(datasetPath, "utf8"), beforeDataset);
    const manifest = await readManifest(dir);
    assert.equal(manifest.datasets["cam-festivos"].stale, true);
    assert.match(manifest.datasets["cam-festivos"].staleReason, /Fuente no disponible/);
    assert.equal(manifest.layers.transporte.stale, false);
    assert.equal(manifest.layers.salud.stale, false);
    assert.equal(manifest.status, "stale");

    const clearedLayer = markLayerStale(manifest, "transporte", false);
    assert.equal(clearedLayer.status, "stale");
    assert.equal(clearedLayer.datasets["cam-festivos"].stale, true);
    await access(path.join(dir, "data/quarantine/cam-festivos-2026-12-28.json"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("candidato inválido queda en cuarentena, no avanza estado y conserva el dataset bueno", async () => {
  const dir = await makeRoot();
  try {
    const datasetPath = path.join(dir, "data/current/datasets/cam-festivos.json");
    const beforeDataset = await readFile(datasetPath, "utf8");
    const current = JSON.parse(beforeDataset);
    const raw = rawFromCurrent(current);
    const baseline = await baselineState(raw);
    await writeFile(path.join(dir, "data/state.json"), JSON.stringify(baseline, null, 2));
    raw.regional.data.push({ festividad: "Fecha imposible", año: "2026", fecha_festivo: "2026-02-30" });

    const report = await runDatasetUpdate({ root: dir, fetchImpl: fakeFetch(raw), now: "2026-12-28T10:00:00.000Z" });
    assert.equal(report.outcome, "quarantine");
    assert.equal(report.quarantined, true);
    assert.match(report.reason, /Candidato rechazado/);
    assert.equal(await readFile(datasetPath, "utf8"), beforeDataset);
    const manifest = await readManifest(dir);
    assert.equal(manifest.datasets["cam-festivos"].stale, true);
    assert.match(manifest.datasets["cam-festivos"].staleReason, /Candidato rechazado/);
    assert.equal(manifest.status, "stale");
    const state = JSON.parse(await readFile(path.join(dir, "data/state.json"), "utf8"));
    assert.equal(state.updatedAt, baseline.updatedAt);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("dry-run de dataset con cambios no escribe nada", async () => {
  const dir = await makeRoot();
  try {
    const current = JSON.parse(await readFile(path.join(dir, "data/current/datasets/cam-festivos.json"), "utf8"));
    const raw = rawFromCurrent(current);
    await writeFile(path.join(dir, "data/state.json"), JSON.stringify(await baselineState(raw), null, 2));
    const beforeManifest = await readFile(path.join(dir, "data/current/manifest.json"), "utf8");
    const beforeState = await readFile(path.join(dir, "data/state.json"), "utf8");
    raw.regional.data.push({ festividad: "Festivo de prueba", año: "2026", fecha_festivo: "2026-12-24" });

    const report = await runDatasetUpdate({ root: dir, dryRun: true, fetchImpl: fakeFetch(raw), now: "2026-12-28T10:00:00.000Z" });
    assert.equal(report.outcome, "changed");
    assert.equal(report.wouldPromote, true);
    assert.equal(report.promoted, false);
    assert.equal(await readFile(path.join(dir, "data/current/manifest.json"), "utf8"), beforeManifest);
    assert.equal(await readFile(path.join(dir, "data/state.json"), "utf8"), beforeState);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
