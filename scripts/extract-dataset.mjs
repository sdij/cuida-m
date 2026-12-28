// Extrae un dataset derivado a un candidato JSON sin tocar data/current.
// Uso: node scripts/extract-dataset.mjs cam-festivos [--out fichero] [--local-file f] [--regional-file f]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FESTIVOS_DEFAULTS, normalizeFestivos, validateFestivos } from "./lib/datasets/festivos.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};
if (id !== "cam-festivos") {
  console.error("Uso: node scripts/extract-dataset.mjs cam-festivos [--out fichero] [--local-file f] [--regional-file f] [--source-date YYYY-MM-DD] [--checked-on texto]");
  process.exit(1);
}

const config = JSON.parse(await readFile(path.join(root, "config/sources.json"), "utf8"));
const source = config.datasets?.find((d) => d.id === id);
if (!source) throw new Error(`Dataset no configurado: ${id}`);

const readJson = async (file) => JSON.parse(await readFile(path.resolve(file), "utf8"));
const download = async (url) => {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(30000),
    headers: { "user-agent": "Mozilla/5.0 (compatible; puedo-llegar-beta/1.0; +https://github.com/sdij/puedo-llegar-de-verdad)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
  return { json: await res.json(), lastModified: res.headers.get("last-modified") };
};

const localFile = option("local-file");
const regionalFile = option("regional-file");
const local = localFile ? await readJson(localFile) : await download(source.url);
const regional = regionalFile ? await readJson(regionalFile) : await download(source.also[0]);
const headerDate = (text) => {
  if (!text) return null;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
};
const dates = [local.lastModified, regional.lastModified].map(headerDate).filter(Boolean).sort();
const sourceDate = option("source-date") ?? dates.at(-1) ?? new Date().toISOString().slice(0, 10);
const checkedOn = option("checked-on") ?? new Intl.DateTimeFormat("es-ES", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
}).format(new Date(`${sourceDate}T00:00:00Z`));

const dataset = normalizeFestivos({
  local: local.json ?? local,
  regional: regional.json ?? regional,
  sourceDate,
  checkedOn,
  source: source.source ?? FESTIVOS_DEFAULTS.source,
  landing: source.landing ?? FESTIVOS_DEFAULTS.landing,
  urls: { local: source.url, regional: source.also?.[0] },
  license: source.license,
  licenseUrl: source.licenseUrl,
});
const errors = validateFestivos(dataset);
if (errors.length) {
  console.error(`Dataset inválido:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
const text = JSON.stringify(dataset, null, 2) + "\n";
const out = option("out");
if (out) {
  await mkdir(path.dirname(path.resolve(out)), { recursive: true });
  await writeFile(path.resolve(out), text);
  console.error(`Dataset ${id} escrito en ${path.resolve(out)}`);
} else {
  process.stdout.write(text);
}
