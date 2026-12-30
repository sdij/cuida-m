import { test, expect } from "@playwright/test";

async function openLanding(page, path = "/") {
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(Navigator.prototype, "clipboard", {
      configurable: true,
      get() {
        return { writeText: async (text) => { window.__copied.push(text); } };
      },
    });
  });
  await page.goto(path);
  await expect(page.locator("#freshness")).toContainText("Datos:");
}

async function openApp(page, path = "/", tab = "transporte") {
  await openLanding(page, path);
  if (path.includes("#")) {
    await expect(page.locator("#app-view")).toBeVisible();
    return;
  }
  await page.click(`[data-open-tab="${tab}"]`);
  await expect(page.locator("#app-view")).toBeVisible();
}

test("transporte usa el festivo local del origen en la ida", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#t-origin", "cerceda");
  await page.selectOption("#t-dest", "fjd");
  await page.fill("#t-date", "2026-05-04");
  await expect(page.locator("#t-day")).toBeDisabled();
  await page.click("#t-go");
  await expect(page.locator("#t-out")).toContainText(
    "Calendario: 2026-05-04 · ida domingo/festivo (Cerceda) · vuelta laborable · temporada oct-jun.",
  );
  await expect(page.locator("#t-out")).toHaveClass(/verdict-ok/);
});

test("transporte usa el festivo local del destino en la vuelta", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#t-origin", "cerceda");
  await page.selectOption("#t-dest", "fjd");
  await page.fill("#t-date", "2026-05-15");
  await page.click("#t-go");
  await expect(page.locator("#t-out")).toContainText(
    "Calendario: 2026-05-15 · ida laborable · vuelta domingo/festivo (Madrid) · temporada oct-jun.",
  );
});

test("un año sin publicar avisa, permite modo manual y Limpiar restaura el transporte", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#t-origin", "cerceda");
  await page.selectOption("#t-dest", "fjd");
  await page.fill("#t-date", "2027-01-10");
  await expect(page.locator("#t-day")).toBeDisabled();
  await page.click("#t-go");
  await expect(page.locator("#t-out")).toContainText("Calendario de festivos no disponible para 2027");
  await expect(page.locator("#t-out")).toContainText("ida laborable · vuelta laborable");

  await page.check("#t-manual");
  await expect(page.locator("#t-day")).toBeEnabled();
  await page.selectOption("#t-day", "domingo");
  await page.click("#t-go");
  await expect(page.locator("#t-out")).toContainText(
    "Calendario: 2027-01-10 · ida domingo/festivo · vuelta domingo/festivo",
  );
  await expect(page.locator("#t-out")).toContainText("se usa el tipo de día manual seleccionado");

  await page.click("#t-clear");
  await expect(page.locator("#t-date")).toHaveValue("");
  await expect(page.locator("#t-manual")).not.toBeChecked();
  await expect(page.locator("#t-day")).toBeEnabled();
  await expect(page.locator("#t-out")).toBeEmpty();
  await expect(page).toHaveURL(/\/$/);
});

test("Salud comparte resultado y enlace, y el enlace reabre la pestaña Salud", async ({ page }) => {
  await openApp(page);
  await page.click("#tab-btn-salud");
  await expect(page.locator("#tab-salud")).toBeVisible();
  await page.selectOption("#s-origin", "cerceda");
  await page.selectOption("#s-case", "traumatologia");
  await page.fill("#s-date", "2026-05-15");
  await page.click("#s-go");

  const out = page.locator("#s-out");
  await expect(out.locator("ol > li").first()).toBeVisible();
  await expect(out).toContainText("2026-05-15: ida laborable, vuelta domingo/festivo (Madrid)");
  await expect(page.locator("#s-share-link")).toBeVisible();
  await expect(page.locator("#s-share-text")).toBeVisible();

  await page.click("#s-share-text");
  await expect(page.locator("#s-share-text")).toHaveText("Texto copiado");
  const sharedText = await page.evaluate(() => window.__copied.at(-1));
  const appUrl = page.url().split("#")[0];
  expect(sharedText).toContain(
    "Hospitales para Primera consulta de Traumatología desde Cerceda (preferencia: Equilibrio espera + viaje).",
  );
  expect(sharedText).toContain("Fecha: 2026-05-15.");
  expect(sharedText).toMatch(/1\. Hospital Universitario .* puntos/);
  expect(sharedText).toContain(`Verificado con CuidaM ${appUrl}`);

  await page.click("#s-share-link");
  await expect(page.locator("#s-share-link")).toHaveText("Enlace copiado");
  const sharedUrl = await page.evaluate(() => window.__copied.at(-1));
  expect(sharedUrl).toBe(page.url());
  expect(sharedUrl).toContain("tab=salud");
  expect(sharedUrl).toContain("sdate=2026-05-15");

  const reopened = await page.context().newPage();
  await reopened.goto(sharedUrl);
  await expect(reopened.locator("#tab-btn-salud")).toHaveAttribute("aria-selected", "true");
  await expect(reopened.locator("#tab-salud")).toBeVisible();
  await expect(reopened.locator("#s-date")).toHaveValue("2026-05-15");
  await expect(reopened.locator("#s-out ol > li").first()).toBeVisible();
  await reopened.close();

  await page.click("#s-clear");
  await expect(page.locator("#s-out")).toBeEmpty();
  await expect(page.locator("#s-date")).toHaveValue("");
  await expect(page.locator("#s-manual")).not.toBeChecked();
  await expect(page).toHaveURL(/\/$/);
});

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
  await expect(detail).toContainText("Ida: 224 salida ≈9:00 (espera máx. 8 min) → hospital ≈9:45.");
  await expect(detail).toContainText("Vuelta: 224 salida 11:15 (espera 10 min) → Av. América ≈12:00 → intercambiador ≈12:14.");
  await expect(detail).toContainText("Frecuencia máxima: 20 min.");
  await expect(detail).toContainText("Sólo hasta La Zarzuela");
  await expect(detail).toContainText("Refuerzos sólo desde Terminal Plaza de España");
  await expect(detail.locator('a[href="https://www.crtm.es/datos_lineas/horarios/8224H1.pdf"]')).toBeVisible();
});

test("el landing CuidaM presenta las tres opciones y abre cada herramienta", async ({ page }) => {
  await openLanding(page);
  await expect(page).toHaveTitle(/CuidaM/);
  await expect(page.locator(".brand-img--light")).toBeVisible();
  await expect(page.locator("#landing-view")).toBeVisible();
  await expect(page.locator("#app-view")).toBeHidden();
  await expect(page.locator("h1")).toHaveText("Muévete y cuídate sin barreras en Madrid");
  await expect(page.locator(".pillars li")).toHaveCount(4);
  await expect(page.locator(".pillars")).toContainText("Transporte Adaptado");
  await expect(page.locator(".pillars")).toContainText("Citas Médicas");
  await expect(page.locator(".pillars")).toContainText("Cuidado a Domicilio");
  await expect(page.locator(".pillars")).toContainText("Red Madrid");
  await expect(page.locator("[data-open-tab]")).toHaveCount(3);
  await expect(page.locator('[data-open-tab="transporte"]')).toContainText("¿Puedo llegar y volver?");
  await expect(page.locator('[data-open-tab="salud"]')).toContainText("Compara la espera");
  await expect(page.locator('[data-open-tab="cuidados"]')).toContainText("Organiza los cuidados");
  await expect(page.locator("#freshness")).toBeVisible();

  await page.click('[data-open-tab="salud"]');
  await expect(page.locator("#landing-view")).toBeHidden();
  await expect(page.locator("#app-view")).toBeVisible();
  await expect(page.locator("#tab-btn-salud")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#tab-salud")).toBeVisible();
  await expect(page.locator("#app-current-label")).toHaveText("Salud");

  await page.click("#header-cta");
  await expect(page.locator("#landing-view")).toBeVisible();
  await expect(page.locator("#app-view")).toBeHidden();
  await expect(page.locator("#opciones")).toBeInViewport();

  await page.click('.header-nav [data-goto-tab="cuidados"]');
  await expect(page.locator("#tab-btn-cuidados")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#tab-cuidados")).toBeVisible();
  await expect(page.locator("#app-current-label")).toHaveText("Cuidados");
  await page.click("#back-home");
  await expect(page.locator("#landing-view")).toBeVisible();
});

test("el logo CuidaM tiene fallback limpio si no cargan las imágenes", async ({ page }) => {
  await page.route("**/brand/*.svg", (route) => route.abort());
  await openLanding(page);
  await expect(page.locator(".brand")).toHaveClass(/brand--fallback/);
  await expect(page.locator(".brand-fallback")).toBeVisible();
  await expect(page.locator(".brand-fallback")).toHaveText("CuidaM");
});

test("la interfaz no desborda horizontalmente en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLanding(page);
  let overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator(".brand-img--light")).toBeVisible();
  await expect(page.locator("[data-open-tab]")).toHaveCount(3);
  await page.click('[data-open-tab="cuidados"]');
  await expect(page.locator("#app-view")).toBeVisible();
  overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator("#tab-btn-cuidados")).toBeVisible();
});

test("las notas de fecha están asociadas a sus controles y las pestañas responden al teclado", async ({ page }) => {
  await openApp(page);
  await expect(page.locator("#t-date")).toHaveAttribute("aria-describedby", "t-date-note");
  await expect(page.locator("#t-manual")).toHaveAttribute("aria-describedby", "t-date-note");
  await expect(page.locator("#t-date-note")).toBeVisible();
  await page.click("#tab-btn-salud");
  await expect(page.locator("#s-date")).toHaveAttribute("aria-describedby", "s-date-note");
  await expect(page.locator("#s-manual")).toHaveAttribute("aria-describedby", "s-date-note");
  await expect(page.locator("#s-date-note")).toBeVisible();

  await page.focus("#tab-btn-salud");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#tab-btn-cuidados")).toBeFocused();
  await expect(page.locator("#tab-btn-cuidados")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#tab-cuidados")).toBeVisible();
});
