import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
test("build estático con rutas relativas para subruta de GitHub Pages", async () => {
  const out = await mkdtemp(path.join(tmpdir(), "dist-"));
  const r = spawnSync(process.execPath, ["scripts/build.mjs", "--out", out], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ["index.html","panel/index.html","landing.js","app.js","theme.js","brand-logo.js","styles.css","sw.js","manifest.webmanifest","icon.svg","icon-192.png","icon-512.png","icon-maskable-512.png","brand/logo-principal.svg","brand/logo-horizontal.svg","brand/logo-dark.svg","brand/logo-icon.svg","fonts/nunito-latin.woff2","fonts/nunito-latin-ext.woff2","src/calc.mjs","src/share.mjs","data/current/manifest.json","data/current/transporte.json","data/current/datasets/cam-festivos.json","data/manifest.json",".nojekyll"])
    await access(path.join(out, f));
  const html = await readFile(path.join(out, "index.html"), "utf8");
  const panelHtml = await readFile(path.join(out, "panel/index.html"), "utf8");
  const landingJs = await readFile(path.join(out, "landing.js"), "utf8");
  const js = await readFile(path.join(out, "app.js"), "utf8");
  assert.doesNotMatch(html, /(?:href|src)="\//);
  assert.doesNotMatch(panelHtml, /(?:href|src)="\//);
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /font-src 'self'/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.match(panelHtml, /http-equiv="Content-Security-Policy"/);
  assert.match(panelHtml, /name="referrer" content="no-referrer"/);
  assert.doesNotMatch(panelHtml, /180 días/);
  assert.match(js, /notices\?\.guarantee180/);
  assert.doesNotMatch(js, /from "\/|fetch\(`\//);
  assert.match(js, /data\/current\//);
  assert.match(js, /src\/share\.mjs/);
  assert.match(js, /retry-load/);
  const css = await readFile(path.join(out, "styles.css"), "utf8");
  assert.match(css, /color-scheme:\s*light/);
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.match(css, /@media print/);
  assert.match(css, /--color-coral:\s*#FF5666/i);
  assert.match(css, /--color-cyan:\s*#00B4D8/i);
  assert.match(css, /--color-navy:\s*#112233/i);
  assert.match(css, /--color-white:\s*#FFFFFF/i);
  assert.match(css, /--color-bg:\s*#FFFFFF/i);
  assert.match(css, /\.brand-img\{[^}]*height:3\.5rem/);
  assert.doesNotMatch(css, /\.pricing-grid|\.pricing-card|\.check-list|\.back-home|\.freshness-inline/);
  assert.match(css, /fonts\/nunito-latin\.woff2/);
  assert.match(css, /fonts\/nunito-latin-ext\.woff2/);
  assert.match(html, /Muévete y cuídate sin barreras en la Sierra Noroeste de Madrid/);
  assert.match(html, /La app que une transporte accesible, salud y cuidados a domicilio para ti y los tuyos\./);
  assert.match(html, /Beta centrada en la Sierra Noroeste de Madrid, con 10 municipios de origen y 12 hospitales\./);
  assert.match(html, /Descubre CuidaM/);
  assert.doesNotMatch(html, /Abrir panel/);
  assert.doesNotMatch(html, /id="freshness"/);
  assert.doesNotMatch(html, /id="sources"/);
  assert.match(html, /Uso gratuito y transparente/);
  assert.match(html, /Libre, sin registro y respetuosa con tu privacidad\./);
  assert.doesNotMatch(html, /siempre en la beta|Acceso ciudadano|Servicios externos|pricing-card|check-list/);
  assert.doesNotMatch(html, /id="header-access"/);
  assert.match(html, /data-theme-toggle/);
  assert.match(panelHtml, /data-theme-toggle/);
  assert.match(html, /src="theme\.js/);
  assert.match(panelHtml, /src="\.\.\/theme\.js/);
  assert.match(html, /<brand-logo variant="horizontal"/);
  assert.match(html, /<brand-logo variant="dark"/);
  assert.match(html, /brand\/logo-horizontal\.svg/);
  assert.match(html, /brand\/logo-dark\.svg/);
  assert.doesNotMatch(html, /images\/hero-/);
  for (const navLabel of ["Cómo funciona", "Servicios", "Tarifas", "Para cuidadores", "Contacto"]) {
    assert.ok(html.includes(navLabel), `falta el enlace ${navLabel}`);
  }
  assert.match(panelHtml, /Panel CuidaM — Transporte, Salud y Cuidados en la Sierra Noroeste de Madrid/);
  assert.match(panelHtml, /Panel · Sierra Noroeste de Madrid/);
  assert.match(panelHtml, /id="app-view"/);
  assert.doesNotMatch(panelHtml, /id="back-home"/);
  assert.match(panelHtml, /← Inicio/);
  assert.match(panelHtml, /id="freshness"/);
  assert.match(panelHtml, /id="sources"/);
  assert.match(panelHtml, /id="t-dur"[^>]*max="720"/);
  const manifest = JSON.parse(await readFile(path.join(out, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.short_name, "CuidaM");
  assert.equal(manifest.theme_color, "#FFFFFF");
  const sw = await readFile(path.join(out, "sw.js"), "utf8");
  assert.doesNotMatch(sw, /__BUILD_VERSION__/);
  assert.match(sw, /puedo-llegar-/);
  const info = JSON.parse(await readFile(path.join(out, "build-info.json"), "utf8"));
  assert.equal(info.cacheVersion, info.dataVersion);
  assert.doesNotMatch(sw, /CACHE = CACHE_PREFIX \+ \("dev"\)/);

  // Cache busting: URL versionadas en HTML e imports, y caché del SW por build.
  assert.match(html, /src="landing\.js\?v=[a-f0-9]{8}"/);
  assert.match(html, /href="styles\.css\?v=[a-f0-9]{8}"/);
  assert.match(panelHtml, /src="\.\.\/app\.js\?v=[a-f0-9]{8}"/);
  assert.match(panelHtml, /href="\.\.\/styles\.css\?v=[a-f0-9]{8}"/);
  assert.ok(html.includes(`href="icon.svg?v=${info.buildId}"`), "el favicon debe versionarse en la portada");
  assert.ok(html.includes(`href="icon-192.png?v=${info.buildId}"`), "el apple-touch-icon debe versionarse en la portada");
  assert.ok(panelHtml.includes(`href="../icon.svg?v=${info.buildId}"`), "el favicon debe versionarse en el panel");
  assert.ok(panelHtml.includes(`href="../icon-192.png?v=${info.buildId}"`), "el apple-touch-icon debe versionarse en el panel");
  for (const icon of manifest.icons) {
    assert.ok(icon.src.endsWith(`?v=${info.buildId}`), `el icono ${icon.src} del manifest debe estar versionado`);
  }
  const iconSvg = await readFile(path.join(out, "icon.svg"), "utf8");
  const maskableSvg = await readFile(path.join(out, "icon-maskable.svg"), "utf8");
  assert.doesNotMatch(iconSvg, /<rect\b/i, "el favicon debe tener fondo transparente");
  assert.match(iconSvg, /#FF5666/);
  assert.match(iconSvg, /#00B4D8/);
  assert.match(maskableSvg, /<rect[^>]*fill="#FFFFFF"/i, "el icono maskable debe tener fondo blanco");
  assert.match(landingJs, /import "\.\/brand-logo\.js\?v=[a-f0-9]{8}"/);
  assert.match(landingJs, /register\("sw\.js"\)/);
  assert.match(js, /import "\.\/brand-logo\.js\?v=[a-f0-9]{8}"/);
  assert.match(js, /from "\.\/src\/calc\.mjs\?v=[a-f0-9]{8}"/);
  assert.match(js, /from "\.\/src\/share\.mjs\?v=[a-f0-9]{8}"/);
  assert.match(js, /register\(`\$\{BASE\}sw\.js`\)/); // registro estable, sin versionar
  assert.ok(sw.includes(`const BUILD_VERSION = "${info.dataVersion}-${info.buildId}";`),
    "la caché del SW debe combinar versión de datos y buildId");
  assert.ok(sw.includes(`"app.js?v=${info.buildId}"`), "el precache debe usar las URL versionadas reales");
  assert.ok(sw.includes(`"landing.js?v=${info.buildId}"`), "el precache debe incluir landing.js versionado");
  assert.ok(sw.includes(`"theme.js?v=${info.buildId}"`), "el precache debe incluir theme.js versionado");
  assert.ok(sw.includes(`"theme.js?v=${info.buildId}"`) && html.includes(`theme.js?v=${info.buildId}`), "theme.js debe versionarse en HTML y precache");
  assert.ok(sw.includes('"panel/index.html"'), "el precache debe incluir panel/index.html");
  assert.doesNotMatch(sw, /images\/hero-/);
  assert.ok(sw.includes('"fonts/nunito-latin.woff2"'), "el precache debe incluir las fuentes Nunito");
  assert.ok(sw.includes(`"icon.svg?v=${info.buildId}"`) && sw.includes(`"icon-192.png?v=${info.buildId}"`) && sw.includes(`"icon-maskable-512.png?v=${info.buildId}"`), "el precache debe incluir los iconos versionados");
  assert.ok(sw.includes('"brand/logo-horizontal.svg"') && sw.includes('"brand/logo-dark.svg"'), "el precache debe incluir los logos de marca");
  assert.match(info.buildId, /^[a-f0-9]{8}$/);
});

test("el build es reproducible: mismos inputs, mismo buildId y mismos ficheros", async () => {
  const out1 = await mkdtemp(path.join(tmpdir(), "dist-a-"));
  const out2 = await mkdtemp(path.join(tmpdir(), "dist-b-"));
  const r1 = spawnSync(process.execPath, ["scripts/build.mjs", "--out", out1], { cwd: root, encoding: "utf8" });
  const r2 = spawnSync(process.execPath, ["scripts/build.mjs", "--out", out2], { cwd: root, encoding: "utf8" });
  assert.equal(r1.status, 0, r1.stderr);
  assert.equal(r2.status, 0, r2.stderr);
  const i1 = JSON.parse(await readFile(path.join(out1, "build-info.json"), "utf8"));
  const i2 = JSON.parse(await readFile(path.join(out2, "build-info.json"), "utf8"));
  assert.equal(i1.buildId, i2.buildId);
  for (const f of ["index.html", "panel/index.html", "landing.js", "app.js", "sw.js", "build-info.json"]) {
    assert.equal(await readFile(path.join(out1, f), "utf8"), await readFile(path.join(out2, f), "utf8"), `${f} difiere entre builds`);
  }
});
