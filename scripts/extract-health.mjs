import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_HEALTH_PERIOD, extractHealth, HEALTH_CASES } from "./lib/extract-health.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const valueOf = (name) => {
  const index = args.indexOf(name);
  return index > -1 && index + 1 < args.length ? args[index + 1] : null;
};
const period = valueOf("--period") ?? DEFAULT_HEALTH_PERIOD;
const outPath = valueOf("--out") ? path.resolve(valueOf("--out")) : null;
const delayArg = valueOf("--delay-ms");
const delayMs = delayArg === null ? 400 : Number(delayArg);
if (!Number.isFinite(delayMs) || delayMs < 0) {
  console.error("--delay-ms debe ser un número no negativo.");
  process.exit(2);
}
const base = JSON.parse(await readFile(path.join(root, "data/current/salud.json"), "utf8"));
let result;
try {
  result = await extractHealth({ base, period, delayMs });
} catch (error) {
  console.error(`Extracción de Salud fallida: ${error?.message ?? error}`);
  process.exit(1);
}
const json = JSON.stringify(result.data, null, 2) + "\n";
const counts = result.data.waits.length;
console.error(`${HEALTH_CASES.length} casos, ${counts} esperas, release ${result.releaseId}, corte ${result.data.meta.dataDate}`);
if (outPath) {
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, json);
  console.error(`Candidato escrito en ${outPath}`);
} else {
  process.stdout.write(json);
}
