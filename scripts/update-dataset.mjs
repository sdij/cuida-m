// Actualiza un dataset derivado desde sus fuentes oficiales.
// Uso: node scripts/update-dataset.mjs cam-festivos [--dry-run] [--report FILE]
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runDatasetUpdate } from "./lib/dataset-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const datasetId = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--")) ?? "cam-festivos";
const valueFor = (flag) => {
  const index = args.indexOf(flag);
  return index > -1 && index + 1 < args.length ? args[index + 1] : null;
};
const reportArg = valueFor("--report");
const dryRun = args.includes("--dry-run");
const usage = "Uso: node scripts/update-dataset.mjs cam-festivos [--dry-run] [--report FILE]";
if (datasetId !== "cam-festivos") {
  console.error(usage);
  process.exit(2);
}
try {
  const report = await runDatasetUpdate({
    root,
    datasetId,
    dryRun,
    reportPath: reportArg ? path.resolve(reportArg) : null,
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.failures.length ? 1 : 0);
} catch (error) {
  console.error(String(error?.stack ?? error));
  process.exit(1);
}
