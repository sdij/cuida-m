import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function request(port, requestPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path: requestPath }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on("error", reject);
  });
}

test("server devuelve 400 ante URL malformada o traversal y sigue atendiendo /healthz", async (t) => {
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => child.kill());
  const port = await new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => reject(new Error("El servidor no arrancó a tiempo")), 5000);
    child.stdout.on("data", (chunk) => {
      out += chunk;
      const match = /:(\d+)\s*$/.exec(out);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
    child.on("exit", (code) => reject(new Error(`El servidor terminó con código ${code}`)));
  });

  const bad = await request(port, "/%E0%A4%A");
  assert.equal(bad.status, 400);
  assert.equal(bad.body, "Petición inválida");
  const traversal = await request(port, "/%2e%2e%2fpackage.json");
  assert.equal(traversal.status, 400);
  const health = await request(port, "/healthz");
  assert.equal(health.status, 200);
  const healthJson = JSON.parse(health.body);
  assert.equal(healthJson.ok, true);
  assert.equal(healthJson.datasets["cam-festivos"].stale, false);
  const dataset = await request(port, "/data/current/datasets/cam-festivos.json");
  assert.equal(dataset.status, 200);
  assert.equal(dataset.headers["content-type"], "application/json; charset=utf-8");
  assert.ok(JSON.parse(dataset.body).years["2026"]);
  const unknown = await request(port, "/data/current/datasets/desconocido.json");
  assert.equal(unknown.status, 404);
  const icon = await request(port, "/icon-192.png");
  assert.equal(icon.status, 200);
  assert.equal(icon.headers["content-type"], "image/png");
  assert.equal(icon.headers["x-content-type-options"], "nosniff");
  assert.match(icon.headers["content-security-policy"] ?? "", /default-src 'self'/);
  assert.match(icon.headers["content-security-policy"] ?? "", /font-src 'self'/);

  const panelRedirect = await request(port, "/panel");
  assert.equal(panelRedirect.status, 302);
  assert.equal(panelRedirect.headers.location, "/panel/");
  const panelPage = await request(port, "/panel/");
  assert.equal(panelPage.status, 200);
  assert.equal(panelPage.headers["content-type"], "text/html; charset=utf-8");
  assert.match(panelPage.body, /id="app-view"/);
  const font = await request(port, "/fonts/nunito-latin.woff2");
  assert.equal(font.status, 200);
  assert.equal(font.headers["content-type"], "font/woff2");
  for (const img of ["hero-transporte.jpg", "hero-salud.jpg", "hero-cuidados.jpg"]) {
    const hero = await request(port, `/images/${img}`);
    assert.equal(hero.status, 200);
    assert.equal(hero.headers["content-type"], "image/jpeg");
  }
});
