# Tramo 224 de Torrejón: frecuencia, variantes y conexión Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Calcular la conexión estimada de ida y vuelta con la 224 desde `schedules.frequencyLines` y mostrar su frecuencia, variantes y fuente en la UI, manteniendo Torrejón como viaje parcial.

**Architecture:** Se añade un helper puro de expansión conservadora de `frequencyLines` en `src/calc.mjs`, se desglosan los tiempos de `onwardTravel` (`accessMin`/`busRideMin`) y se conectan ida/vuelta parciales con las tablas `224H1`/`224H2`. `planTransport` expone la conexión y los detalles de frecuencia; `public/app.js` los renderiza en un `<details>`.

**Tech Stack:** Node.js ESM, `node:test`, Playwright, HTML/CSS/JS sin dependencias.

**Spec:** `docs/superpowers/specs/2026-12-29-224-frecuencia-conexion-design.md`

## Global Constraints

- No hacer commit ni push sin petición explícita del usuario.
- Mantener Torrejón como `parcial`; no convertir el Metro ni el tiempo del 224 en verificados.
- Criterio conservador en intervalos: `everyMaxMin` si existe; si no, `everyMin`.
- Excluir siempre tokens con sufijo `x` (también `cx`) y extras marcados como no usables desde el hospital.
- Temporadas oficiales: `sep-jul` = 1 sep–15 jul; `jul-ago` = 16 jul–31 ago.
- Comandos de verificación: `npm test`, `npm run validate`, `npm run coverage`, `npm run test:e2e`.

## Review Focus

- Variantes `lectivo`/`no-lectivo` sin fecha: debe elegirse la conexión más tardía, no la más temprana.
- Temporada `jul-sep` sin fecha: deben considerarse ambos periodos y quedarse con el más conservador.
- Llegada al intercambiador después de la última salida del 224 o sin salida: no inventar enlace; devolver `sin-conexion`/sin vuelta.
- Sufijo `cx` o extra de Plaza de España colado como salida desde el hospital: debe excluirse.
- Extra de bus-VAO de viernes: solo debe usarse si la fecha es viernes; con fecha lunes no debe colarse.

---

### Task 1: Helper conservador de `frequencyLines`

**Files:**
- Modify: `src/calc.mjs` (junto a `frequencyHeadway`, sobre la línea 70)
- Test: `tests/calc.test.mjs`

**Interfaces:**
- Consumes: `t.schedules.frequencyLines[tableKey]` con `days[...]` (`rules`, `exact`, `extras`), `parseTime`.
- Produces: `export function nextFrequencyDeparture(table, { dayType, season, date = null, readyTime, fromHospital = false } = {}) -> { departure, waitMaxMin, exact, dayKey } | null`.

- [ ] **Step 1: Write the failing tests**

Añadir `nextFrequencyDeparture` al import de `tests/calc.test.mjs` y estos tests:

```js
test("nextFrequencyDeparture aplica espera máxima en reglas y horas exactas en listas", () => {
  const h1 = data.transporte.schedules.frequencyLines["224H1"];
  const sat = nextFrequencyDeparture(h1, { dayType: "sabado", season: "oct-jun", readyTime: parseTime("8:42") });
  assert.deepEqual(sat, { departure: parseTime("8:57"), waitMaxMin: 15, exact: false, dayKey: "sabado:sep-jul" });
  const early = nextFrequencyDeparture(h1, { dayType: "sabado", season: "oct-jun", readyTime: parseTime("6:30") });
  assert.equal(early.departure, parseTime("6:40"));
  assert.equal(early.exact, true);
  assert.equal(early.waitMaxMin, 10);
  assert.equal(nextFrequencyDeparture(h1, { dayType: "domingo", season: "agosto", readyTime: parseTime("24:00") + 1 }), null);
});

test("nextFrequencyDeparture resuelve temporada, fecha y extras de viernes", () => {
  const h1 = data.transporte.schedules.frequencyLines["224H1"];
  const ambiguous = nextFrequencyDeparture(h1, { dayType: "sabado", season: "jul-sep", readyTime: parseTime("8:42") });
  assert.equal(ambiguous.departure, parseTime("9:02"));
  assert.equal(ambiguous.dayKey, "sabado:jul-ago");

  const friday = nextFrequencyDeparture(h1, { dayType: "laborable", season: "jul-sep",
    date: "2026-07-17", readyTime: parseTime("14:50") });
  assert.equal(friday.departure, parseTime("15:00"));
  assert.equal(friday.exact, true);

  const monday = nextFrequencyDeparture(h1, { dayType: "laborable", season: "jul-sep",
    date: "2026-07-20", readyTime: parseTime("14:50") });
  assert.equal(monday.departure, parseTime("15:05"));
  assert.equal(monday.exact, false);

  const august = nextFrequencyDeparture(h1, { dayType: "laborable", season: "jul-sep",
    date: "2026-08-10", readyTime: parseTime("8:42") });
  assert.equal(august.departure, parseTime("8:52"));
  assert.equal(august.dayKey, "laborable:jul-ago:lunes-viernes");
});

test("nextFrequencyDeparture excluye x/cx y extras no usables desde el hospital", () => {
  const h2 = data.transporte.schedules.frequencyLines["224H2"];
  const monday = { dayType: "laborable", season: "oct-jun", date: "2026-12-07", fromHospital: true };
  const skipX = nextFrequencyDeparture(h2, { ...monday, readyTime: parseTime("6:20") });
  assert.equal(skipX.departure, parseTime("7:05"));
  assert.equal(skipX.exact, true);

  const viaC = nextFrequencyDeparture(h2, { ...monday, readyTime: parseTime("7:20") });
  assert.equal(viaC.departure, parseTime("7:25"));
  assert.equal(viaC.exact, true);

  const table = structuredClone(h2);
  const day = table.days["laborable:jul-ago:lunes-viernes"];
  day.extras.push({ label: "Solo Plaza de España", days: "lunes-viernes", times: ["16:07"], excludeFromHospital: true });
  day.extras.push({ label: "Bus-VAO", days: "lunes-viernes", times: ["16:09"] });
  const julyMonday = { dayType: "laborable", season: "jul-sep", date: "2026-07-20", readyTime: parseTime("16:05") };
  const fromHospital = nextFrequencyDeparture(table, { ...julyMonday, fromHospital: true });
  assert.equal(fromHospital.departure, parseTime("16:09"));
  const fromPlaza = nextFrequencyDeparture(table, { ...julyMonday, fromHospital: false });
  assert.equal(fromPlaza.departure, parseTime("16:07"));
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern="nextFrequencyDeparture" tests/calc.test.mjs`
Expected: FAIL con `nextFrequencyDeparture is not a function` o export ausente.

- [ ] **Step 3: Implement `nextFrequencyDeparture` in `src/calc.mjs`**

Algoritmo exacto:
- Parsear token con `^(\d{1,2}):(\d{2})([a-z]*)$` (no usar `parseTime`, que no admite `cx`); descartar si hora inválida o el sufijo contiene `x`.
- Periodos: con fecha válida, `jul-ago` si mes 8 o (mes 7 y día ≥ 16), si no `sep-jul`; sin fecha, `oct-jun → ["sep-jul"]`, `agosto → ["jul-ago"]`, `jul-sep → ["sep-jul", "jul-ago"]`.
- Claves de día: `parts[0] === dayType`, contiene uno de los periodos, y si hay fecha + `dayType === "laborable"` y la clave tiene parte de semana, comprobar día UTC: `lunes-jueves` L-J, `viernes` V, `lunes-viernes` L-V. Sin fecha no filtrar semana.
- Extras: solo `dayType === "laborable"`; descartar `extra.excludeFromHospital` si `fromHospital`; `days === "viernes"` solo con fecha viernes; `days === "lunes-viernes"` con fecha solo L-V, sin fecha permitir.
- Candidato de cada día: mínimo entre horas exactas/extras ≥ `readyTime` y reglas:
  - `readyTime < from → from`;
  - `readyTime <= to → Math.min(readyTime + (everyMaxMin ?? everyMin), to)`;
  - `readyTime > to → sin candidato`.
- Entre claves de día compatibles elegir el candidato con `departure` **mayor** (conservador); en empate preferir `exact: true`.
- Si no hay candidato devolver `null`; si lo hay `{ departure, waitMaxMin: departure - readyTime, exact, dayKey }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test --test-name-pattern="nextFrequencyDeparture" tests/calc.test.mjs`
Expected: PASS.

---

### Task 2: Datos y validación de desglose y extras

**Files:**
- Modify: `data/current/transporte.json` (`onwardTravel.moncloa.torrejon`, `onwardTravel.plaza.torrejon`, `schedules.frequencyLines.224H2.days.*.extras`)
- Modify: `scripts/validate.mjs` (`checkFrequencyDay`, bloque `onwardTravel`)
- Test: `tests/validate.test.mjs`

**Interfaces:**
- Consumes: `nextFrequencyDeparture` (Task 1) usará `accessMin`, `busRideMin`, `extras[].excludeFromHospital`.
- Produces: datos válidos con `accessMin`/`busRideMin` y extras de Plaza de España marcados.

- [ ] **Step 1: Write the failing validation tests**

Añadir al test de frecuencia existente en `tests/validate.test.mjs`:

```js
test("validate exige desglose de tiempos y extras usables desde el hospital", async () => {
  await assertRejected("transporte", [
    ["accessMin obligatorio con frecuencia", (t) => {
      delete t.onwardTravel.moncloa.torrejon.accessMin;
    }, /accessMin: obligatorio con frequencyTables/],
    ["busRideMin fuera de rango", (t) => {
      t.onwardTravel.plaza.torrejon.busRideMin = 0;
    }, /busRideMin: fuera de rango/],
    ["excludeFromHospital inválido", (t) => {
      t.schedules.frequencyLines["224H2"].days["laborable:jul-ago:lunes-viernes"].extras[0].excludeFromHospital = "sí";
    }, /excludeFromHospital: debe ser booleano/],
  ]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test --test-name-pattern="validate exige desglose" tests/validate.test.mjs`
Expected: FAIL porque la validación actual no rechaza esos casos.

- [ ] **Step 3: Update `data/current/transporte.json` and `scripts/validate.mjs`**

Datos:
- `onwardTravel.moncloa.torrejon`: añadir `"accessMin": 14, "busRideMin": 45`.
- `onwardTravel.plaza.torrejon`: añadir `"accessMin": 10, "busRideMin": 45`.
- En los cuatro extras de `224H2` con label `"Refuerzos desde Terminal Plaza de España (sólo desde allí)"` añadir `"excludeFromHospital": true`. No marcar los extras `Bus-VAO`.

Validación:
- En `checkFrequencyDay`, si `extra.excludeFromHospital !== undefined && typeof extra.excludeFromHospital !== "boolean"` → error `""${elabel}.excludeFromHospital: debe ser booleano"`.
- En el bloque `onwardTravel`, para cada entrada `v`:
  - `const hasFrequency = v?.frequencyTables !== undefined;`
  - Para `accessMin` y `busRideMin`: si definido y no `isNum(v[field], 1, 300)` → `""${label}.${field}: fuera de rango"`; si no definido y `hasFrequency` → `""${label}.${field}: obligatorio con frequencyTables"`.
  - Mantener `checkFrequencyRefs`.

- [ ] **Step 4: Run validation tests to verify they pass**

Run: `node --test --test-name-pattern="validate" tests/validate.test.mjs && npm run validate`
Expected: PASS y `Datos válidos`.

---

### Task 3: Conexión de ida/vuelta y detalles en `planTransport`

**Files:**
- Modify: `src/calc.mjs` (`entryDepartures`, `resolveOutbound`, `resolveReturn`, `planTransport`, helpers de detalle)
- Test: `tests/calc.test.mjs`

**Interfaces:**
- Consumes: `nextFrequencyDeparture` (Task 1), `accessMin`/`busRideMin`/`frequencyTables` (Task 2).
- Produces:
  - `plan.onwardOutbound`: `{ gateway, gatewayArr, readyAt, departure, latestDeparture, waitMaxMin, hospitalArr, exact, table, line, accessMin, busRideMin } | null` (`latestDeparture` es la salida conservadora devuelta por el helper, igual a `departure`).
  - `plan.onwardReturn`: `{ gateway, hospitalReady, departure, waitMaxMin, avAmericaArr, gatewayArr, exact, table, line, accessMin, busRideMin } | null`.
  - `plan.frequencyDetails`: `Array<{ key, label, direction, maxHeadwayMin, summary, periods, notes, source }>`.

- [ ] **Step 1: Write the failing integration test**

Añadir a `tests/calc.test.mjs`:

```js
test("Torrejón calcula la conexión conservadora de la 224 y muestra su detalle", () => {
  const r = planTransport(data, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00", durationMin: 60, marginMin: 15 });
  assert.equal(r.scheduleConfidence, "parcial");
  assert.equal(r.verdict, "llegas-y-vuelves");
  assert.equal(r.recommended.line, "682");
  assert.equal(r.recommended.dep, "7:30");
  assert.equal(r.recommended.arr, "9:37");
  assert.deepEqual(r.onwardOutbound, {
    gateway: "moncloa", gatewayArr: parseTime("8:28"), readyAt: parseTime("8:42"),
    departure: parseTime("8:52"), latestDeparture: parseTime("8:52"), waitMaxMin: 10,
    hospitalArr: parseTime("9:37"), exact: false, table: "224H1", line: "224", accessMin: 14, busRideMin: 45,
  });
  assert.equal(r.firstReturn.line, "682");
  assert.equal(r.firstReturn.dep, "12:40");
  assert.equal(r.firstReturn.arr, "13:38");
  assert.deepEqual(r.onwardReturn, {
    gateway: "moncloa", hospitalReady: parseTime("11:05"), departure: parseTime("11:15"),
    waitMaxMin: 10, avAmericaArr: parseTime("12:00"), gatewayArr: parseTime("12:14"),
    exact: true, table: "224H2", line: "224", accessMin: 14, busRideMin: 45,
  });
  const h1 = r.frequencyDetails.find((f) => f.key === "224H1");
  const h2 = r.frequencyDetails.find((f) => f.key === "224H2");
  assert.equal(h1.summary, "Laborable: cada 6-20 min · Sábado: cada 15-20 min · Domingo: cada 20 min");
  assert.equal(h2.summary, "Laborable: horas exactas · Sábado: cada 15-20 min · Domingo: cada 20 min");
  assert.equal(h1.maxHeadwayMin, 20);
  assert.equal(h1.source.url, "https://www.crtm.es/datos_lineas/horarios/8224H1.pdf");
  assert.ok(h1.notes.some((n) => /La Zarzuela/.test(n)));
  assert.ok(h2.notes.some((n) => /Plaza de España/.test(n)));
});

test("si la 224 no tiene servicio tras el intercambiador no inventa conexión", () => {
  const mutated = structuredClone(data);
  mutated.transporte.schedules.frequencyLines["224H1"].days = {
    "domingo:jul-ago": { rules: [{ from: "6:40", to: "6:40", everyMin: 20 }] },
  };
  const r = planTransport(mutated, { origin: "guadarrama", destination: "torrejon", arriveBy: "10:00" });
  assert.equal(r.verdict, "por-verificar");
  assert.equal(r.estimateReason, "sin-conexion");
  assert.equal(r.onwardOutbound, null);
  assert.match(r.headline, /Sin salida de la 224 tras llegar al intercambiador/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test --test-name-pattern="Torrejón calcula|no inventa conexión" tests/calc.test.mjs`
Expected: FAIL porque `onwardOutbound`, `onwardReturn` y `frequencyDetails` no existen y la llegada sigue usando `onward.min`.

- [ ] **Step 3: Implement connection and details in `src/calc.mjs`**

- `entryDepartures`:
  - En `entry.matrix`, calcular `const gatewayArr = arrBase - adjust;` y usar `gatewayArr + (onward ? onward.min : 0)` para `arr`; añadir `gatewayArr` al objeto cuando `onward`.
  - En tablas de líneas, calcular `gatewayArr = depOut + ride` en `direction === "out"` y usarlo como base de `arr` cuando `onward`; añadir `gatewayArr`.
- `resolveOutbound(t, origin, destination, dayType, season, tpl, { date = null } = {})`:
  - En la rama parcial, si `onward.frequencyTables?.outbound` y `Number.isFinite(dep.gatewayArr) && Number.isFinite(onward.accessMin) && Number.isFinite(onward.busRideMin)`:
    - `readyAt = dep.gatewayArr + onward.accessMin`;
    - `next = nextFrequencyDeparture(t.schedules?.frequencyLines?.[onward.frequencyTables.outbound], { dayType, season, date, readyTime: readyAt, fromHospital: false })`;
    - si `!next`, marcar `connectionMissed` y `continue`;
    - si hay, fijar `dep.arr = next.departure + onward.busRideMin` y `dep.onwardOutbound = { gateway: corridor.onwardKey, gatewayArr: dep.gatewayArr, readyAt, departure: next.departure, latestDeparture: next.departure, waitMaxMin: next.waitMaxMin, hospitalArr: dep.arr, exact: next.exact, table: onward.frequencyTables.outbound, line: "224", accessMin: onward.accessMin, busRideMin: onward.busRideMin }`.
  - Devolver `frequencyTable` en la rama parcial; si no queda ningún candidato tras filtrar conexiones, devolver `{ mode: "none", reason: "sin-conexion" }`.
- `resolveReturn`: añadir al objeto parcial `onward` y `onwardKey: corridor.onwardKey`.
- En `planTransport`:
  - Llamar `resolveOutbound(..., { date: hasDate ? date : null })`.
  - Tras `returnInfo`: calcular `walkToStop = tpl.walkMin ?? 0`, `hospitalReady = end + walkToStop`, `readyForReturn = end + walkToStop + (returnInfo?.accessMin ?? 0)`.
  - Si `returnInfo?.partial && returnInfo.onward?.frequencyTables?.return` y los campos numéricos existen:
    - `next = nextFrequencyDeparture(t.schedules?.frequencyLines?.[returnInfo.onward.frequencyTables.return], { dayType: retDayType, season: effectiveSeason, date: hasDate ? date : null, readyTime: hospitalReady, fromHospital: true })`;
    - si `next`: `avAmericaArr = next.departure + busRideMin`, `gatewayArr = avAmericaArr + accessMin`, construir `onwardReturn` con los campos de la interfaz y `readyForReturn = gatewayArr`;
    - si no: `readyForReturn = Infinity`.
  - `frequencyDetails`: helper que use `t.schedules.frequencyLines[key]` y `t.pdfSources.find((s) => s.id === table.sourceId)`. `maxHeadwayMin: table.maxHeadwayMin`, `periods: Object.values(table.periods ?? {})`, `notes: Object.values(table.notes ?? {})`, `source: { label: pdf.label, url: pdf.url }`. `summary` por tipo de día: si hay `rules`, rango de `everyMin`/`everyMaxMin ?? everyMin` (`cada N min` o `cada N-M min`); si solo hay `exact`/extras, `horas exactas`; etiquetas `Laborable`, `Sábado`, `Domingo`, unidas con `" · "`.
  - Devolver `onwardOutbound: recommended?.onwardOutbound ?? null`, `onwardReturn`, `frequencyDetails` (claves `[outbound.frequencyTable, returnInfo?.partial ? returnInfo.onward?.frequencyTables?.return : null]` sin duplicados).
  - En `headline` y `warnings`, tratar `estimateReason === "sin-conexion"` como `Sin salida de la 224 tras llegar al intercambiador` (sin llamarlo «trayecto sin corredor»).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test --test-name-pattern="Torrejón|224|Torrejón calcula|no inventa conexión" tests/calc.test.mjs`
Expected: PASS.

- [ ] **Step 5: Run full unit tests**

Run: `npm test && npm run validate && npm run coverage`
Expected: todos PASS y cobertura sin huecos nuevos.

---

### Task 4: Render del desplegable en la UI

**Files:**
- Modify: `public/app.js` (import de `fmt`, render en `$("t-go")`, `REASON_LABELS`)
- Test: `tests/e2e/ui.spec.mjs`

**Interfaces:**
- Consumes: `plan.onwardOutbound` y `plan.onwardReturn` (Task 3).
- Produces: `<details id="t-224-detail">` dentro de `#t-out` con conexión, frecuencia, variantes y enlace PDF.

- [ ] **Step 1: Write the failing e2e test**

Añadir a `tests/e2e/ui.spec.mjs`:

```js
test("Torrejón muestra frecuencia, variantes y conexión de la 224", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#t-origin", "guadarrama");
  await page.selectOption("#t-dest", "torrejon");
  await page.click("#t-go");
  const out = page.locator("#t-out");
  const detail = out.locator("#t-224-detail");
  await expect(detail).toBeVisible();
  await expect(detail.locator("summary")).toContainText("Detalle de la 224");
  await detail.locator("summary").click();
  await expect(detail).toContainText("Ida: 224 salida ≈8:52 (espera máx. 10 min) → hospital ≈9:37.");
  await expect(detail).toContainText("Vuelta: 224 salida 11:15 (espera 10 min) → Av. América ≈12:00 → intercambiador ≈12:14.");
  await expect(detail).toContainText("Frecuencia máxima: 20 min.");
  await expect(detail).toContainText("Sólo hasta La Zarzuela");
  await expect(detail).toContainText("Refuerzos sólo desde Terminal Plaza de España");
  await expect(detail.locator('a[href="https://www.crtm.es/datos_lineas/horarios/8224H1.pdf"]')).toBeVisible();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx playwright test tests/e2e/ui.spec.mjs --grep "Torrejón muestra frecuencia"`
Expected: FAIL porque no existe `#t-224-detail`.

- [ ] **Step 3: Implement the detail block in `public/app.js`**

- Importar `fmt` desde `./src/calc.mjs`.
- Añadir `"sin-conexion": "no hay salida de la 224 tras llegar al intercambiador"` a `REASON_LABELS`.
- Antes de asignar `$("t-out").innerHTML`, construir `onwardDetail` si hay `r.onwardOutbound || r.onwardReturn || r.frequencyDetails?.length`:
  - `<details id="t-224-detail"><summary>Detalle de la 224: frecuencia, variantes y conexión estimada</summary> ... </details>`
  - Ida (si existe `r.onwardOutbound`):
    `Ida: 224 salida ${exact ? "" : "≈"}${fmt(departure)} (espera ${exact ? "" : "máx. "}${waitMaxMin} min) → hospital ≈${fmt(hospitalArr)}. Llegada al intercambiador ≈${fmt(gatewayArr)}; Metro ≈${accessMin} min.`
  - Vuelta (si existe `r.onwardReturn`):
    `Vuelta: 224 salida ${exact ? "" : "≈"}${fmt(departure)} (espera ${exact ? "" : "máx. "}${waitMaxMin} min) → Av. América ≈${fmt(avAmericaArr)} → intercambiador ≈${fmt(gatewayArr)}. Paseo desde el hospital ≈${r.walkMin} min.`
  - Para cada `f` de `r.frequencyDetails`:
    `<p><strong>${esc(f.label)}</strong> · ${esc(f.summary)} · Frecuencia máxima: ${esc(f.maxHeadwayMin)} min.</p>`
    + periodos si hay: `<p class="note">Periodos: ${esc(f.periods.join("; "))}.</p>`
    + notas en `<ul><li>...</li></ul>`
    + fuente con `link(f.source.url, f.source.label)`.
- Insertar `${onwardDetail}` en el HTML de `$("t-out")`, por ejemplo después de la línea de ruta.

- [ ] **Step 4: Run the e2e test to verify it passes**

Run: `npx playwright test tests/e2e/ui.spec.mjs --grep "Torrejón muestra frecuencia"`
Expected: PASS.

---

### Task 5: Documentación y verificación final

**Files:**
- Modify: `docs/FUENTES.md` (`Lote 224`, `Ajustables del motor`)

**Interfaces:**
- Consumes: comportamiento implementado en Tasks 1–4.
- Produces: documentación coherente con `accessMin`/`busRideMin`, `excludeFromHospital`, criterio conservador y desplegable UI.

- [ ] **Step 1: Update `docs/FUENTES.md`**

En «Lote 224», añadir que el motor ya calcula la conexión de ida/vuelta con `224H1`/`224H2` usando espera máxima en reglas, horas exactas en rejillas, exclusión de `x` y de los extras de Plaza de España desde el hospital, y que `onwardTravel` declara `accessMin`/`busRideMin`. Indicar que la UI muestra frecuencia, variantes, fuente y conexión, manteniendo Torrejón como parcial.

En «Ajustables del motor», documentar:
- `onwardTravel.*.frequencyTables` + `accessMin`/`busRideMin`;
- `frequencyLines.*.days.*.extras[].excludeFromHospital` booleano opcional.

- [ ] **Step 2: Run final verification**

Run: `npm run validate && npm run coverage && npm test && npm run test:e2e`
Expected: todos los comandos terminan con éxito y sin huecos nuevos.
