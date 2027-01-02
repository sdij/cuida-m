import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CUIDADOS_GUIDE_URL,
  buildCuidadosCandidate,
  fetchCuidadosGuide,
  formatCheckedOn,
} from "./lib/extract-cuidados.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const valueOf = (name) => {
  const index = args.indexOf(name);
  return index > -1 && index + 1 < args.length ? args[index + 1] : null;
};
const usage = "Uso: node scripts/extract-cuidados.mjs [--out FILE | --out-dir DIR] [--url URL] [--checked-on FECHA]";
if (args.includes("--help")) {
  console.error(usage);
  process.exit(0);
}
const outArg = valueOf("--out");
const outDirArg = valueOf("--out-dir");
if (outArg && outDirArg) {
  console.error("Usa --out o --out-dir, no ambos.");
  process.exit(2);
}
const outPath = outArg ? path.resolve(outArg) : null;
const outDirPath = outDirArg ? path.resolve(outDirArg) : null;
const currentDir = path.join(root, "data/current");
if (outDirPath && outDirPath === currentDir) {
  console.error("--out-dir no puede ser data/current.");
  process.exit(2);
}
const base = JSON.parse(await readFile(path.join(currentDir, "cuidados.json"), "utf8"));
let extracted;
try {
  extracted = await fetchCuidadosGuide({ url: valueOf("--url") ?? CUIDADOS_GUIDE_URL });
} catch (error) {
  console.error(`Extracción de Cuidados fallida: ${error?.message ?? error}`);
  process.exit(1);
}
const changed = JSON.stringify(extracted.amounts) !== JSON.stringify(base.amounts);
const data = buildCuidadosCandidate({
  base,
  amounts: extracted.amounts,
  checkedOn: changed ? (valueOf("--checked-on") ?? formatCheckedOn()) : base.meta.checkedOn,
});
const json = JSON.stringify(data, null, 2) + "\n";
console.error(`Guía actualizada: ${extracted.guideUpdatedAt ?? "sin fecha"}; ${changed ? "cuantías con cambios" : "sin cambios en cuantías"}.`);
if (changed) {
  for (const [key, grades] of Object.entries(extracted.amounts)) {
    for (const [grade, value] of Object.entries(grades)) {
      const previous = base.amounts?.[key]?.[grade];
      if (JSON.stringify(previous) === JSON.stringify(value)) continue;
      const before = previous ? `${previous.min}–${previous.max}` : "nuevo";
      console.error(`${key}/${grade}: ${before} -> ${value.min}–${value.max}`);
    }
  }
}
if (outDirPath) {
  await rm(outDirPath, { recursive: true, force: true });
  await mkdir(path.dirname(outDirPath), { recursive: true });
  await cp(currentDir, outDirPath, { recursive: true });
  await writeFile(path.join(outDirPath, "cuidados.json"), json);
  console.error(`Candidato escrito en ${outDirPath}`);
} else if (outPath) {
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, json);
  console.error(`Candidato escrito en ${outPath}`);
} else {
  process.stdout.write(json);
}
