import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CUIDADOS_GUIDE_URL,
  buildCuidadosCandidate,
  cuidadosGuideSignature,
  extractCuidadosGuide,
} from "../scripts/lib/extract-cuidados.mjs";
import { cuidadosGuideHtml } from "./helpers/cuidados-guide.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function currentCuidados() {
  return JSON.parse(await readFile(path.join(root, "data/current/cuidados.json"), "utf8"));
}

function runNode(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("extrae las cinco tablas aunque rote el ruido HTML y detecta cambios reales", async () => {
  const { amounts } = await currentCuidados();
  const firstHtml = cuidadosGuideHtml(amounts, { version: "v1", noise: "uuid-111" });
  const secondHtml = cuidadosGuideHtml(amounts, {
    version: "v2",
    noise: "<script>nonce=uuid-222</script><p>noticias y mapas distintos</p>",
  });
  const first = extractCuidadosGuide(firstHtml);
  const second = extractCuidadosGuide(secondHtml);
  assert.equal(first.guideUpdatedAt, "2026-11-03");
  assert.deepEqual(first.amounts, amounts);
  assert.deepEqual(second.amounts, amounts);
  assert.deepEqual(cuidadosGuideSignature(firstHtml), cuidadosGuideSignature(secondHtml));

  const changedAmounts = structuredClone(amounts);
  changedAmounts.pecef.I.min += 1;
  changedAmounts.pecef.I.max += 1;
  const changedHtml = cuidadosGuideHtml(changedAmounts, { version: "v1", noise: "uuid-111" });
  assert.notDeepEqual(cuidadosGuideSignature(firstHtml), cuidadosGuideSignature(changedHtml));
  assert.equal(extractCuidadosGuide(changedHtml).amounts.pecef.I.min, 181);
});

test("rechaza tablas ausentes, rangos invertidos e importes inválidos", async () => {
  const { amounts } = await currentCuidados();
  assert.throws(() => extractCuidadosGuide("<html><body>sin tablas</body></html>"), /No se encontró la tabla/);
  const inverted = structuredClone(amounts);
  inverted.pecef.I = { min: 190, max: 180 };
  assert.throws(() => extractCuidadosGuide(cuidadosGuideHtml(inverted)), /Rango invertido/);
  const malformed = cuidadosGuideHtml(amounts).replace("180 €", "12.34 €");
  assert.throws(() => extractCuidadosGuide(malformed), /Importe inválido/);
});

test("el candidato de cuantías conserva listas y metadatos ajenos y limpia stale", async () => {
  const base = await currentCuidados();
  base.meta.stale = true;
  const amounts = structuredClone(base.amounts);
  amounts.pecef.I.min += 1;
  amounts.pecef.I.max += 1;
  const candidate = buildCuidadosCandidate({ base, amounts, checkedOn: "2 de enero de 2027" });
  assert.deepEqual(candidate.amounts, amounts);
  assert.deepEqual(candidate.waitingLists, base.waitingLists);
  assert.equal(candidate.meta.dataDate, base.meta.dataDate);
  assert.equal(candidate.meta.cut, base.meta.cut);
  assert.equal(candidate.meta.checkedOn, "2 de enero de 2027");
  assert.equal(candidate.meta.stale, false);
  assert.equal(base.meta.stale, true);
  assert.notEqual(base.amounts.pecef.I.min, amounts.pecef.I.min);
});

test("la CLI extrae un candidato por HTTP sin tocar data/current ni usar validadores condicionales", async () => {
  const current = await currentCuidados();
  const currentRaw = await readFile(path.join(root, "data/current/cuidados.json"), "utf8");
  const amounts = structuredClone(current.amounts);
  amounts.pecef.I.min += 1;
  amounts.pecef.I.max += 1;
  const seenHeaders = [];
  const server = createServer((req, res) => {
    seenHeaders.push(req.headers);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", etag: '"guia"' });
    res.end(cuidadosGuideHtml(amounts, { version: `uuid-${seenHeaders.length}` }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/guia`;
  const outDir = await mkdtemp(path.join(tmpdir(), "cuidados-candidato-"));
  try {
    const result = await runNode([
      "scripts/extract-cuidados.mjs", "--url", url, "--out-dir", outDir,
      "--checked-on", "2 de enero de 2027",
    ]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(await readFile(path.join(root, "data/current/cuidados.json"), "utf8"), currentRaw);
    const candidate = JSON.parse(await readFile(path.join(outDir, "cuidados.json"), "utf8"));
    assert.equal(candidate.amounts.pecef.I.min, current.amounts.pecef.I.min + 1);
    assert.equal(candidate.amounts.pecef.I.max, current.amounts.pecef.I.max + 1);
    assert.equal(candidate.meta.checkedOn, "2 de enero de 2027");
    assert.equal(candidate.meta.dataDate, current.meta.dataDate);
    assert.deepEqual(candidate.waitingLists, current.waitingLists);
    await access(path.join(outDir, "salud.json"));
    await access(path.join(outDir, "manifest.json"));
    assert.ok(seenHeaders.length >= 1);
    assert.ok(seenHeaders.every((headers) => !headers["if-none-match"] && !headers["if-modified-since"]));
    assert.ok(seenHeaders.every((headers) => headers["user-agent"]?.includes("cuida-m")));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(outDir, { recursive: true, force: true });
  }
});

test("la firma semántica usa solo las tablas y no la fecha visible de la guía", async () => {
  const { amounts } = await currentCuidados();
  const html = cuidadosGuideHtml(amounts);
  const signature = cuidadosGuideSignature(html);
  assert.equal(signature.toString("utf8"), JSON.stringify({ version: 1, amounts }));
  assert.equal(
    cuidadosGuideSignature(html.replace("2026-11-03T00:00:00Z", "2026-12-01T00:00:00Z")).toString("utf8"),
    signature.toString("utf8"),
  );
  assert.equal(CUIDADOS_GUIDE_URL, "https://www.comunidad.madrid/asuntos-sociales/guia-practica-dependencia");
});
