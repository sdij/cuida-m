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
  await expect(page.locator("#landing-title")).toBeVisible();
}

async function openApp(page, path = "/panel/", tab = "transporte") {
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
  await expect(page.locator("#app-view")).toBeVisible();
  await expect(page.locator("#freshness")).toContainText("Datos:");
  if (tab && !path.includes("#")) {
    await page.click(`#tab-btn-${tab}`);
  }
}

test("transporte usa el festivo local del origen en la ida", async ({ page }) => {
  await openApp(page);
  await page.selectOption("#t-origin", "cerceda");
  await page.selectOption("#t-dest", "fjd");
  await page.fill("#t-date", "2026-05-04");
  await expect(page.locator("#t-day")).toBeDisabled();
  await page.click("#t-go");
  const out = page.locator("#t-out");
  await expect(out).toContainText(
    "Calendario: 2026-05-04 · ida domingo/festivo (Cerceda) · vuelta laborable · temporada oct-jun.",
  );
  await expect(out).toHaveClass(/verdict-ok/);
  await expect(out.locator(".travel-card")).toHaveCount(3);
  await expect(out.locator(".travel-headline .info-chip")).toHaveCount(2);
  await expect(out).toContainText("Ida recomendada");
  await expect(out).toContainText("Primera vuelta tras la cita");
  await expect(out).toContainText("Viaje de ida");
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
  await expect(page).toHaveURL(/\/panel\/$/);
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
  await expect(out.locator(".health-card")).toHaveCount(12);
  const first = out.locator(".health-card").first();
  await expect(first).toBeVisible();
  await expect(first).toHaveClass(/health-card--best/);
  await expect(first).toContainText("Mejor opción según tu preferencia");
  await expect(first).toContainText("Espera media");
  await expect(first).toContainText("Viaje aprox.");
  await expect(first).toContainText("Transbordos");
  await expect(first.locator("progress")).toHaveCount(2);
  await expect(out.locator(".health-summary h2")).toContainText("12 hospitales para");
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
  expect(sharedUrl).toContain("/panel/#");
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
  await expect(page).toHaveURL(/\/panel\/$/);
});

test("Cuidados muestra pasos, listas y centros con privados plegados en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await page.click("#tab-btn-cuidados");
  await page.selectOption("#c-origin", "cerceda");
  await expect(page.getByLabel("La persona vive sola")).toBeChecked();
  await expect(page.locator("#c-go")).toHaveText("Ver orientación");
  await page.click("#c-go");
  const out = page.locator("#c-out");
  await expect(out.locator(".care-result")).toBeVisible();
  await expect(out).toContainText("Pasos recomendados");
  await expect(out).toContainText("La persona vive sola");
  await expect(out.locator(".care-step")).toHaveCount(3);
  await expect(out.locator(".care-stat")).toHaveCount(7);
  await expect(out.locator(".care-stat").first()).toContainText("Atención residencial");
  const publicCenters = out.locator(".result-section")
    .filter({ hasText: "Centros cercanos con financiación pública o concertada" })
    .locator(".care-center");
  await expect(publicCenters).toHaveCount(6);
  const privateDetails = out.locator("details.care-private");
  expect(await privateDetails.evaluate((el) => el.open)).toBe(false);
  await expect(privateDetails.locator("summary")).toContainText("Centros privados (42)");
  await privateDetails.locator("summary").click();
  await expect(privateDetails.locator(".care-center")).toHaveCount(42);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("Salud muestra tarjetas comparativas sin desbordar en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await page.click("#tab-btn-salud");
  await page.selectOption("#s-origin", "cerceda");
  await page.selectOption("#s-case", "traumatologia");
  await page.click("#s-go");
  const out = page.locator("#s-out");
  await expect(out.locator(".health-card")).toHaveCount(12);
  await expect(out.locator(".health-card").first()).toBeVisible();
  await expect(out.locator(".health-chip").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("Salud agrupa los 54 casos y mantiene Traumatología por defecto", async ({ page }) => {
  await openApp(page);
  await page.click("#tab-btn-salud");
  await expect(page.locator("#s-case option")).toHaveCount(54);
  const groups = await page.locator("#s-case optgroup").evaluateAll((items) => items.map((item) => item.label));
  expect(groups).toEqual(["Consultas externas", "Pruebas diagnósticas y terapéuticas", "Cirugías"]);
  await expect(page.locator("#s-case")).toHaveValue("traumatologia");

  await page.selectOption("#s-case", "alergologia");
  await page.selectOption("#s-origin", "cerceda");
  await page.click("#s-go");
  await expect(page.locator("#s-out ol > li").first()).toBeVisible();
  await expect(page.locator("#s-out")).not.toContainText("No hay esperas publicadas");

  await page.click("#s-clear");
  await expect(page.locator("#s-case")).toHaveValue("traumatologia");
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

test("el landing CuidaM muestra identidad, mosaico hero con iconos y abre /panel/ sin botón Acceso", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openLanding(page);
  await expect(page).toHaveTitle(/CuidaM/);
  await expect(page.locator("header brand-logo")).toHaveAttribute("variant", "horizontal");
  await expect(page.locator("header .brand-img--light")).toBeVisible();
  await expect(page.locator("#header-access")).toHaveCount(0);
  await expect(page.locator("h1")).toHaveText("Muévete y cuídate sin barreras en la Sierra Noroeste de Madrid");
  await expect(page.locator(".hero-sub")).toContainText(
    "La app que une transporte accesible, salud y cuidados a domicilio para ti y los tuyos.",
  );
  await expect(page.locator(".hero-sub")).toContainText(
    "Beta centrada en la Sierra Noroeste de Madrid, con 10 municipios de origen y 12 hospitales.",
  );
  await expect(page.locator(".footer-tagline")).toContainText("Sierra Noroeste de Madrid");
  await expect(page.locator("#hero-cta")).toHaveText("Descubre CuidaM");
  await expect(page.locator('.hero-cta-row a[href="panel/"]')).toHaveCount(0);
  await expect(page.locator(".hero-cta-row")).not.toContainText("Abrir panel");
  await expect(page.locator("#freshness")).toHaveCount(0);
  await expect(page.locator("#sources")).toHaveCount(0);
  await expect(page.locator("#pricing-title")).toHaveText("Uso gratuito y transparente");
  await expect(page.locator("#tarifas .section-intro")).toContainText(
    "Libre, sin registro y respetuosa con tu privacidad.",
  );
  await expect(page.locator("#tarifas .pricing-card")).toHaveCount(0);
  await expect(page.locator("#tarifas")).not.toContainText("Acceso ciudadano");
  await expect(page.locator("#tarifas")).not.toContainText("Servicios externos");
  for (const label of ["Cómo funciona", "Servicios", "Tarifas", "Para cuidadores", "Contacto"]) {
    await expect(page.locator("#header-nav")).toContainText(label);
  }
  await expect(page.locator(".hero-mosaic .hero-tile")).toHaveCount(3);
  await expect(page.locator(".hero-tile--transporte")).toContainText("Transporte");
  await expect(page.locator(".hero-tile--salud")).toContainText("Salud");
  await expect(page.locator(".hero-tile--cuidados")).toContainText("Cuidados");
  await expect(page.locator(".hero-tile--transporte")).toHaveAttribute("href", "panel/#tab=transporte");
  await expect(page.locator(".hero-tile--salud")).toHaveAttribute("href", "panel/#tab=salud");
  await expect(page.locator(".hero-tile--cuidados")).toHaveAttribute("href", "panel/#tab=cuidados");
  await expect(page.locator(".hero-mosaic .hero-tile svg")).toHaveCount(3);
  await expect(page.locator(".hero-mosaic img")).toHaveCount(0);
  await expect(page.locator(".pillars-bar")).toHaveCount(0);
  await expect(page.locator(".option-card")).toHaveCount(0);
  await expect(page.locator('#header-nav a[href="#servicios"]')).toHaveCount(1);
  await expect(page.locator("#servicios.hero-mosaic")).toHaveCount(1);

  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => f.family.includes("Nunito") && f.status === "loaded");
  });
  expect(fontLoaded).toBe(true);

  await page.click('.site-footer a[href="panel/"]');
  await expect(page).toHaveURL(/\/panel\/$/);
  await expect(page.locator("#app-view")).toBeVisible();
  await expect(page.locator("#back-home")).toHaveCount(0);
  await expect(page.locator('.header-actions a[href="../"]')).toContainText("← Inicio");
  await expect(page.locator(".app-context")).toContainText("Sierra Noroeste de Madrid");
  await expect(page.locator("#freshness")).toContainText("Datos:");
  await expect(page.locator("#sources")).toContainText("Fuentes:");
  expect(errors).toEqual([]);
});

test("enlaces heredados con hash en la raíz redirigen al panel", async ({ page }) => {
  await page.goto("/#tab=cuidados&corig=cerceda");
  await expect(page).toHaveURL(/\/panel\/#tab=cuidados&corig=cerceda/);
  await expect(page.locator("#tab-btn-cuidados")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#tab-cuidados")).toBeVisible();
});

test("el logo CuidaM tiene fallback limpio si no cargan las imágenes", async ({ page }) => {
  await page.route("**/brand/*.svg", (route) => route.abort());
  await openLanding(page);
  await expect(page.locator(".brand")).toHaveClass(/brand--fallback/);
  await expect(page.locator(".brand .brand-fallback")).toBeVisible();
  await expect(page.locator(".brand .brand-fallback")).toHaveText("CuidaM");
});

test("en móvil el menú hamburguesa se despliega, mantiene el logo y no desborda", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLanding(page);
  let overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator("header .brand-img--light")).toBeVisible();
  await expect(page.locator("#header-access")).toHaveCount(0);
  await expect(page.locator("#nav-toggle")).toBeVisible();
  await expect(page.locator("#header-nav")).toBeHidden();

  await page.click("#nav-toggle");
  await expect(page.locator("#nav-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#header-nav")).toBeVisible();
  await expect(page.locator("#header-nav a")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(page.locator("#header-nav")).toBeHidden();

  await page.click('.site-footer a[href="panel/"]');
  await expect(page).toHaveURL(/\/panel\/$/);
  await expect(page.locator("#app-view")).toBeVisible();
  await expect(page.locator("#back-home")).toHaveCount(0);
  overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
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

test.describe("tema claro por defecto", () => {
  test.use({ colorScheme: "dark" });

  test("arranca en claro, permite activar oscuro y recuerda la preferencia en el panel", async ({ page }) => {
    await openLanding(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const toggle = page.locator("[data-theme-toggle]");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).toHaveAttribute("aria-label", "Activar modo oscuro");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#FFFFFF");

    await toggle.click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveAttribute("aria-label", "Activar modo claro");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#112233");

    await page.reload();
    await expect(page.locator("#landing-title")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.goto("/panel/");
    await expect(page.locator("#app-view")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("[data-theme-toggle]")).toHaveAttribute("aria-pressed", "true");

    await page.locator("[data-theme-toggle]").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.reload();
    await expect(page.locator("#app-view")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});
