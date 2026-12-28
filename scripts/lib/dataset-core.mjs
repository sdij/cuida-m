// Pipeline de actualización para datasets derivados (cam-festivos).
// Descarga los recursos oficiales, normaliza un candidato y solo promueve si
// valida. Un fallo o candidato inválido deja el último dataset bueno intacto y
// marca únicamente manifest.datasets[id].stale.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { markDatasetStale } from "./update-core.mjs";
import { collectHolidayScopes, normalizeFestivos, validateFestivos, validateFestivosCoverage } from "./datasets/festivos.mjs";

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

function bumpVersion(manifest, now) {
  const date = String(now).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return manifest.version;
  const prev = /^(\d{4}-\d{2}-\d{2})(?:\.(\d+))?$/.exec(String(manifest.version ?? ""));
  manifest.version = prev && prev[1] === date ? `${date}.${Number(prev[2] ?? 1) + 1}` : date;
  manifest.generatedAt = date;
  return manifest.version;
}

function checkedOnEs(now) {
  const date = String(now).slice(0, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(parsed);
}

function headerDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

function sameDatasetData(a, b) {
  return JSON.stringify(a?.years) === JSON.stringify(b?.years)
    && a?.meta?.dataDate === b?.meta?.dataDate
    && a?.meta?.source === b?.meta?.source
    && a?.meta?.url === b?.meta?.url
    && JSON.stringify(a?.meta?.resources) === JSON.stringify(b?.meta?.resources);
}

async function appendChangelog(root, report) {
  const file = path.join(root, "data/changelog.json");
  const log = existsSync(file) ? await readJson(file) : [];
  log.push(report);
  await writeFile(file, JSON.stringify(log.slice(-200), null, 2));
}

async function writeReport(reportPath, report) {
  if (!reportPath) return;
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
}

export async function runDatasetUpdate({
  root,
  datasetId = "cam-festivos",
  dryRun = false,
  reportPath = null,
  fetchImpl = globalThis.fetch,
  now = new Date().toISOString(),
}) {
  const currentDir = path.join(root, "data/current");
  const oldDir = path.join(root, "data/current.old");
  if (!existsSync(currentDir) && existsSync(oldDir)) await rename(oldDir, currentDir);

  const config = await readJson(path.join(root, "config/sources.json"));
  const source = (config.datasets ?? []).find((d) => d.id === datasetId);
  if (!source) throw new Error(`Dataset no configurado: ${datasetId}`);
  if (source.extractor !== "cam-festivos") throw new Error(`Extractor no soportado: ${source.extractor}`);
  const urls = [source.url, ...(source.also ?? [])].filter(Boolean);
  if (urls.length !== 2) throw new Error(`cam-festivos requiere dos recursos (local y regional), hay ${urls.length}`);

  const datasetPath = path.join(currentDir, "datasets", `${datasetId}.json`);
  const manifestPath = path.join(currentDir, "manifest.json");
  const statePath = path.join(root, "data/state.json");
  const manifest = await readJson(manifestPath);
  if (!manifest.datasets?.[datasetId]) throw new Error(`manifest.datasets.${datasetId}: falta`);
  const state = existsSync(statePath) ? await readJson(statePath) : { sources: {} };
  if (!state.sources) state.sources = {};

  const report = {
    dataset: datasetId,
    at: now,
    changes: [],
    failures: [],
    promoted: false,
    quarantined: false,
    outcome: null,
  };
  const finish = async () => {
    await writeReport(reportPath, report);
    return report;
  };

  const fetched = [];
  for (const url of urls) {
    try {
      const res = await fetchImpl(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(30000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; puedo-llegar-beta/1.0; +https://github.com/sdij/puedo-llegar-de-verdad)" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      let json;
      try { json = JSON.parse(buf.toString("utf8")); } catch { throw new Error("respuesta JSON inválida"); }
      fetched.push({ url, buf, json, etag: res.headers.get("etag"), lastModified: res.headers.get("last-modified") });
    } catch (error) {
      report.failures.push({ url, source: datasetId, error: String(error?.message ?? error) });
    }
  }

  if (report.failures.length) {
    const reason = `Fuente no disponible (${report.failures.length} fallo/s): se sirve la última versión buena del dataset.`;
    report.quarantined = true;
    report.reason = reason;
    report.outcome = "source-failure";
    if (!dryRun) {
      const next = markDatasetStale(manifest, datasetId, true, reason);
      await writeFile(manifestPath, JSON.stringify(next, null, 2) + "\n");
      const qdir = path.join(root, "data/quarantine");
      await mkdir(qdir, { recursive: true });
      await writeFile(path.join(qdir, `${datasetId}-${String(now).slice(0, 10)}.json`), JSON.stringify(report, null, 2) + "\n");
      await appendChangelog(root, report);
    }
    return finish();
  }

  let firstCheck = false;
  for (const item of fetched) {
    const prev = state.sources[item.url];
    const hash = createHash("sha256").update(item.buf).digest("hex");
    if (!prev) {
      firstCheck = true;
      report.changes.push({ url: item.url, dataset: datasetId, note: "primera comprobación registrada" });
    } else if (prev.sha256 !== hash) {
      report.changes.push({ url: item.url, dataset: datasetId, from: prev.sha256, to: hash });
    }
    item.hash = hash;
  }
  const realChanges = report.changes.filter((c) => c.from);
  const nextState = structuredClone(state);
  for (const item of fetched) {
    nextState.sources[item.url] = {
      sha256: item.hash,
      etag: item.etag,
      lastModified: item.lastModified ?? nextState.sources[item.url]?.lastModified ?? null,
      size: item.buf.length,
      checkedAt: now,
    };
  }
  nextState.updatedAt = now;

  if (!realChanges.length) {
    report.outcome = firstCheck ? "first-check" : "no-change";
    if (!dryRun) {
      await writeFile(statePath, JSON.stringify(nextState, null, 2) + "\n");
      const next = markDatasetStale(manifest, datasetId, false);
      await writeFile(manifestPath, JSON.stringify(next, null, 2) + "\n");
      if (firstCheck) await appendChangelog(root, report);
    }
    return finish();
  }

  const [local, regional] = fetched;
  const sourceDates = fetched.map((f) => headerDate(f.lastModified)).filter(Boolean).sort();
  const sourceDate = sourceDates.at(-1) ?? String(now).slice(0, 10);
  const checkedOn = checkedOnEs(now);
  const currentDataset = await readJson(datasetPath);
  let candidate = null;
  let reason = null;
  try {
    candidate = normalizeFestivos({
      local: local.json,
      regional: regional.json,
      sourceDate,
      checkedOn,
      source: source.source,
      landing: source.landing,
      urls: { local: source.url, regional: source.also[0] },
      license: source.license,
      licenseUrl: source.licenseUrl,
    });
    const preservedYears = Object.keys(currentDataset?.years ?? {}).filter((year) => !candidate.years[year]);
    for (const year of preservedYears) candidate.years[year] = currentDataset.years[year];
    candidate.years = Object.fromEntries(Object.keys(candidate.years).sort().map((year) => [year, candidate.years[year]]));
    const scopeDocs = await Promise.all([
      readJson(path.join(currentDir, "transporte.json")).catch(() => null),
      readJson(path.join(currentDir, "salud.json")).catch(() => null),
    ]);
    const scopes = collectHolidayScopes(scopeDocs[0], scopeDocs[1]);
    const problems = [...validateFestivos(candidate), ...validateFestivosCoverage(candidate, scopes)];
    if (problems.length) reason = `Candidato rechazado por validación: ${problems.slice(0, 5).join("; ")}`;
  } catch (error) {
    reason = `Candidato rechazado: ${error?.message ?? error}`;
  }

  if (reason) {
    report.quarantined = true;
    report.reason = reason;
    report.outcome = "quarantine";
    if (!dryRun) {
      const next = markDatasetStale(manifest, datasetId, true, reason);
      await writeFile(manifestPath, JSON.stringify(next, null, 2) + "\n");
      const qdir = path.join(root, "data/quarantine");
      await mkdir(qdir, { recursive: true });
      await writeFile(path.join(qdir, `${datasetId}-${String(now).slice(0, 10)}.json`), JSON.stringify(report, null, 2) + "\n");
      await appendChangelog(root, report);
    }
    return finish();
  }

  if (sameDatasetData(candidate, currentDataset)) {
    report.outcome = "no-change";
    if (!dryRun) {
      await writeFile(statePath, JSON.stringify(nextState, null, 2) + "\n");
      const next = markDatasetStale(manifest, datasetId, false);
      await writeFile(manifestPath, JSON.stringify(next, null, 2) + "\n");
    }
    return finish();
  }

  if (dryRun) {
    report.wouldPromote = true;
    report.outcome = "changed";
    return finish();
  }

  await mkdir(path.dirname(datasetPath), { recursive: true });
  const backupDir = path.join(root, "data/versions", `backup-${String(now).slice(0, 10)}-${datasetId}`);
  const oldDatasetText = await readFile(datasetPath, "utf8");
  const oldManifestText = await readFile(manifestPath, "utf8");
  await rm(backupDir, { recursive: true, force: true });
  await mkdir(backupDir, { recursive: true });
  await writeFile(path.join(backupDir, `${datasetId}.json`), oldDatasetText);

  const nextManifest = structuredClone(manifest);
  bumpVersion(nextManifest, now);
  nextManifest.datasets[datasetId] = {
    ...(nextManifest.datasets[datasetId] ?? {}),
    layers: source.layers ?? nextManifest.datasets[datasetId]?.layers ?? [],
    dataDate: candidate.meta.dataDate,
    checkedOn: candidate.meta.checkedOn,
    source: candidate.meta.source,
    scope: candidate.meta.scope,
    stale: false,
  };
  delete nextManifest.datasets[datasetId].staleReason;
  const finalManifest = markDatasetStale(nextManifest, datasetId, false);

  const tmpDataset = path.join(currentDir, "datasets", `.${datasetId}.tmp`);
  const tmpManifest = path.join(currentDir, ".manifest.tmp");
  try {
    await writeFile(tmpDataset, JSON.stringify(candidate, null, 2) + "\n");
    await rename(tmpDataset, datasetPath);
    await writeFile(tmpManifest, JSON.stringify(finalManifest, null, 2) + "\n");
    await rename(tmpManifest, manifestPath);
  } catch (error) {
    await rm(tmpDataset, { force: true });
    await rm(tmpManifest, { force: true });
    await writeFile(datasetPath, oldDatasetText);
    await writeFile(manifestPath, oldManifestText);
    throw error;
  }

  await writeFile(statePath, JSON.stringify(nextState, null, 2) + "\n");
  report.promoted = true;
  report.outcome = "promoted";
  await appendChangelog(root, report);
  return finish();
}
