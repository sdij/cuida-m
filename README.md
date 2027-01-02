# CuidaM — despliegue estático con GitHub Actions + Pages

Beta para la Sierra Noroeste de Madrid (10 orígenes, 12 hospitales) con tres
capas: **Transporte** (llegar y volver el mismo día), **Salud** (espera oficial
+ viaje) y **Cuidados** (dependencia en Madrid). Sin cuentas para quien la usa
y sin guardar datos de visitantes.

La identidad visible es **CuidaM** (*Movilidad · Salud · Cuidados · Madrid*).
El símbolo de corazón y latido, las variantes de logo y el icono PWA viven en
`public/brand/` y `public/icon*.png`. Los tokens de color están en
`public/styles.css`: coral `#FF5666`, cyan `#00B4D8`, navy `#112233` y blanco
`#FFFFFF`, con derivados accesibles para texto y botones (coral oscuro
`#C92F40` y cyan oscuro `#007A94`). La app arranca en modo claro y ofrece un selector para activar el modo oscuro; se mantienen la impresión,
la CSP sin recursos externos y las rutas relativas; el identificador técnico
`puedo-llegar-` del service worker no cambia; el repositorio es
`sdij/cuida-m`.

Al abrir la raíz se muestra el landing de CuidaM con las tres opciones
(**Transporte**, **Salud** y **Cuidados**); al elegir una se abre la
herramienta correspondiente y se puede volver al inicio o cambiar de pestaña.
Los enlaces compartidos con hash (`#tab=…`) siguen abriendo directamente la
herramienta y restaurando sus controles.

**Elección de Sergio:** despliegue estático con GitHub Actions y GitHub Pages.
No hay servidor Node en producción: Actions construye `dist/` y Pages sirve
HTML, JS y JSON. El repositorio está en
https://github.com/sdij/cuida-m; la publicación en Pages se
activa una sola vez en *Settings → Pages → Source: GitHub Actions* y el primer
workflow de despliegue.

## Cómo funciona

- `npm run build` (`scripts/build.mjs`) valida los datos y genera `dist/` con
  la UI (`public/`), el motor (`src/calc.mjs`), `data/current/*.json` +
  `data/current/datasets/` + `data/manifest.json`, manifest PWA, service worker con versión de caché
  estampada por build y `.nojekyll`. Si existe un archivo `CNAME` en la raíz,
  también se copia.
- Todas las rutas son **relativas**, así que la misma build funciona en
  `https://usuario.github.io/repo/` y en un dominio propio en la raíz.
- La UI lee el JSON al abrir y muestra banner con fecha/fuente por capa. Si
  una capa o el dataset de festivos está `stale`, avisa y sirve la última
  versión verificada.
- El botón «Limpiar» de cada pestaña restaura sus controles por defecto,
  quita el hash de la URL y vacía el panel de resultados: la página vuelve al
  estado inicial sin calcular nada.
- Datos iniciales extraídos de la beta verificada el 21-12-2026 y actualizados
  el 01-01-2027: Transporte (horarios CRTM), Salud (54 casos y 607 esperas de
  noviembre de 2026) y Cuidados (listas a 30-11-2026). Los avisos legales y fechados viven en
  `notices` dentro de cada capa JSON con `source`, `url`, `dataDate` y
  `validFrom`. Fuentes y licencias en `docs/FUENTES.md`.
- Los ajustables del motor viven en los datos, no en el código: tiempos de
  trayecto y plantillas de estimación en `transporte.json > defaults`, y
  pueblos cercanos por origen en `cuidados.json > nearbyTowns`. Se editan a
  mano y pasan por la misma validación (un candidato que los toque queda en
  cuarentena en Cuidados; en Transporte toda promoción ya es revisión humana).
- Cuidados muestra al final un bloque de centros privados sin plazas
  concertadas (`cuidados.json > privateCenters`), separado en «En tu zona» y
  «Otros municipios cercanos»; no se filtra por `nearbyTowns` y enlaza al
  registro oficial de centros de la Comunidad de Madrid.
- Transporte y Salud aceptan una fecha (y tipo de día manual si el año no está
  publicado). El tipo de día se resuelve con festivos regionales y locales por
  entidad: la ida usa el ámbito del origen y la vuelta el del destino. Un
  sábado festivo sigue siendo sábado; un festivo en laborable pasa a
  domingo/festivo. La fecha también determina la temporada de autobús. El
  calendario vive en `data/current/datasets/cam-festivos.json` y puede quedar
  `stale` de forma independiente a las capas.
- La cobertura esperada (orígenes, corredores, tablas de líneas, matriciales y
  de frecuencia, fuentes PDF, casos y hospitales) se declara en
  `config/coverage.json`; la aplica `scripts/validate.mjs` y se resume con
  `npm run coverage`. La extracción de horarios desde PDF CRTM es asistida:
  `npm run extract:transporte` genera un candidato en `/tmp` con avisos,
  rejillas normalizadas y revisión humana obligatoria, sin tocar
  `data/current`; `--strict` falla si el tamaño o SHA-256 no coinciden.
- Salud extrae los 54 casos del corte mensual desde la API pública de ES·pera
  con `npm run extract:salud -- --out /tmp/salud.json`, sin tocar
  `data/current`. El candidato descarta totales y filas sin espera publicada y
  conserva datos dispersos (cada caso debe tener al menos una espera). La UI
  agrupa el selector en Consultas externas, Pruebas diagnósticas y terapéuticas
  y Cirugías, con Traumatología como opción por defecto y tras «Limpiar».
- Cuidados extrae las cinco tablas de cuantías de la guía práctica con
  `npm run extract:cuidados -- --out-dir /tmp/cuidados-candidato` (o
  `--out /tmp/cuidados.json`), sin tocar `data/current`. La fuente se firma
  solo por esas tablas: el ruido de UUIDs, menús, noticias, mapas y scripts
  que rota el HTML no cuenta como cambio. Un cambio real de cuantías queda en
  cuarentena normativa y solo se promueve en local, tras revisar el candidato,
  con `--approve-normative`.
- Estado de cobertura (29-12-2026): 46 corredores, 27 tablas de líneas, 19
  matriciales, 2 tablas de frecuencia (`8224H1`/`8224H2`, línea 224) y 22 PDF
  (ninguno pendiente); 245 escenarios (195 verificados, 50 parciales,
  0 estimados) y 0 huecos. Salud: 54 casos (31 consultas, 11 pruebas,
  12 cirugías), 12 hospitales y 607 esperas publicadas (01-01-2027).

### Workflows

| Workflow | Cuándo | Qué hace |
|---|---|---|
| `.github/workflows/deploy.yml` | Push a `main`, manual o llamado por el de actualización | `npm test` + `npm run build` + despliegue a Pages (permisos mínimos: `contents: read` para construir; `pages: write` + `id-token: write` solo en el job de despliegue) |
| `.github/workflows/update.yml` | Transporte diario 05:15 UTC · Salud lunes 05:30 UTC · Cuidados día 2 05:45 UTC · Festivos día 3 06:00 UTC · manual (`transporte`, `salud`, `cuidados`, `festivos` o `todas`) | Comprueba la fuente oficial con `scripts/update.mjs`, usa peticiones condicionales y extracción semántica específica de Cuidados (solo las tablas de cuantías), guarda un informe por capa como artefacto y decide cuarentena/issue por capa. Con `todas` ejecuta las tres capas en orden y hace un único commit y despliegue. `festivos` actualiza su dataset derivado sin candidato manual |
| `.github/workflows/ci.yml` | Pull request a `main` o manual | `npm run validate` + `npm run coverage` + `npm test` + `npm run build` antes de integrar cambios |

Resultados posibles de una comprobación:

- **Sin cambios:** no se commitea nada (evita commits diarios vacíos).
- **Cambio válido no normativo promovido** (solo con JSON candidato ya
  extraído y validado): tests + build, commit de `data/current`,
  `data/state.json` y `data/changelog.json` con `[skip ci]` para no disparar
  otro despliegue (con reintentos de push y rebase si main avanzó), y
  despliegue a Pages una sola vez desde este workflow. La promoción es
  atómica con rollback, copia solo la capa validada y reconstruye el manifest
  desde la versión actual sin confiar en el manifest candidato; la versión se
  numera (`.2`, `.3`…) si ya hubo una promoción ese día, para que la caché del
  service worker cambie en cada promoción. Si una promoción muere a medias y
  falta `data/current`, la siguiente ejecución restaura `data/current.old`
  automáticamente antes de leer.
- **Cuarentena, candado normativo o fuente caída:** no se promueven datos; se
  marca la capa como `stale` en `data/current/manifest.json` (solo metadatos,
  sin tocar el JSON bueno) y se commitea ese aviso para que la web lo muestre.
  No se commitean `data/state.json` ni `data/changelog.json` en ese caso. El
  informe queda como artefacto de la ejecución (90 días) y se abre o actualiza
  una issue «Datos \<capa\>: revisión pendiente» para que una persona lo revise;
  cuando la capa se recupera, el workflow cierra la issue automáticamente.
- **Cambio normativo de Cuidados:** un cambio en las tablas de la guía
  (`cuidados-guia`, marcada `normative`) o cualquier cambio fuera de
  `waitingLists`/metadatos permitidos va siempre a cuarentena, aunque el
  candidato solo modifique listas. El workflow programado nunca aprueba
  cuantías: prepara la revisión humana y, tras validar el candidato, la
  promoción local exige `--approve-normative`.
- **Primera comprobación (`first-check`):** guarda el baseline de hashes en
  `data/state.json` sin modificar los datos publicados.

La opción manual `todas` (y `npm run update:all`) ejecuta `transporte → salud →
cuidados` en orden fijo dentro de un mismo job. Cada capa tiene su propio
informe en `update-reports/<capa>.json`, su cuarentena y su issue; un fallo o
cuarentena en una capa no impide comprobar las siguientes. Si alguna capa
promueve, todas las promociones válidas comparten un único commit/push y un
único despliegue.

### Qué se actualiza solo y qué sigue semiautomático

| Capa | Cadencia | Automático de verdad | Semiautomático y por qué |
|---|---|---|---|
| Transporte | Diario | Detectar cambios en GTFS/PDF CRTM por hash y avisar con issue | Regenerar horarios: el GTFS de interurbanos es parcial (sin 720/724 completas) y los PDF exigen extracción; hace falta preparar un JSON candidato, validarlo y relanzar el workflow manual con `candidate_dir` |
| Salud | Semanal | Detectar nuevo corte en las páginas oficiales y avisar | Extraer demora por hospital/caso: `npm run extract:salud` consulta la API pública de ES·pera y prepara el candidato; se valida y promueve igual que Transporte |
| Cuidados | Mensual | Detectar cambios en listas y en las cinco tablas de cuantías de la guía por firma semántica, avisar y promover un candidato que solo cambie `waitingLists` y metadatos permitidos | Cuantías: `npm run extract:cuidados -- --out-dir …` prepara el candidato y la promoción local exige `--approve-normative` tras revisión humana. Copagos, plazos, derechos, corredores y centros siguen siempre en cuarentena |
| Festivos | Mensual | Descargar los JSON oficiales, normalizar, validar y promover el calendario por entidad; conserva años ya verificados y exige los ámbitos de la beta en cada año; avisar si falla o el candidato no valida | Si falta el año publicado o el dataset está `stale`, la UI pide tipo de día manual; no se extrapolan calendarios |

Es decir: la app **nunca sirve datos viejos como si fueran nuevos**; o están
actualizados y validados, o el banner dice la fecha y que hay actualización
pendiente, y la issue deja constancia para revisarlo.

## Pasos que solo puede hacer Sergio con su cuenta de GitHub

El repositorio ya existe en `sdij/cuida-m`. Quedan los pasos
de publicación y operación:

1. **Activar Pages** (si aún no está): en el repo, *Settings → Pages → Build and
   deployment → Source: **GitHub Actions***. No elijas «Deploy from a branch».
2. **Comprobar el despliegue:** pestaña *Actions* → workflow
   «Desplegar en GitHub Pages». Al terminar, la URL será
   `https://sdij.github.io/cuida-m/`
   (también aparece en *Settings → Pages* y en el job de despliegue).
3. **Probar la URL real** en el móvil: Transporte Cerceda → Fundación Jiménez
   Díaz para estar a las 9:00 debe recomendar la 672A de las 7:28.
4. **QR y difusión, solo con la URL real ya funcionando:** genera el QR sobre
   esa dirección exacta (la propia beta tiene sección «Difundir la beta» para
   pegarla y obtener QR, texto de WhatsApp y cartel). No imprimas QR de una
   URL prevista: si cambia el usuario o el nombre del repo, el QR muere.
5. **Dominio propio (opcional, después):** compra el dominio donde quieras,
   crea un archivo `CNAME` en la raíz del repo con solo el dominio
   (p. ej. `puedollegar.example.org`), configúralo también en
   *Settings → Pages → Custom domain*, apunta el DNS según indique GitHub
   (CNAME a `sdij.github.io` para subdominio) y activa *Enforce HTTPS*
   cuando el certificado esté listo. El build copia `CNAME` a `dist/`
   automáticamente. Si ya repartiste QR con la URL de github.io, seguirá
   funcionando; el QR nuevo debería usar el dominio.
6. **Revisión de cuarentena:** decide quién mira las issues
   «Datos …: revisión pendiente» y con qué aviso (GitHub notifica por correo
   a quien siga el repo). Sin esa revisión, un cambio de horarios o de listas
   se detecta y se avisa, pero no se aplica solo.
7. **Secreto `DATA_UPDATE_TOKEN`:** el workflow de datos necesita un token con
   permiso de escritura en `Contents` y capacidad de saltar la protección de
   `main` (el `GITHUB_TOKEN` de Actions no puede saltarla). Está configurado
   como secreto del repositorio; si se rota o caduca, actualízalo en
   *Settings → Secrets and variables → Actions*.

### Costes y límites a comprobar al crear la cuenta

- GitHub Pages y Actions tienen niveles gratuitos con límites (minutos de
  Actions, tamaño de sitio, ancho de banda) que cambian con el tiempo:
  compruébalos en la página de precios/límites de GitHub antes de decidir
  repo público o privado.
- Los workflows programados solo corren en la rama por defecto (`main`) y
  GitHub puede desactivarlos si el repo está inactivo mucho tiempo; el
  workflow manual siempre queda disponible en la pestaña *Actions*.
- Las horas cron son UTC y pueden retrasarse en horas punta de GitHub.

## Desarrollo local

```bash
npm ci              # instala solo dependencias de desarrollo (Playwright)
npx playwright install chromium
npm test            # cálculo + pipeline + build estático
npm run test:e2e    # navegador real: fecha/festivos, Salud, enlace y accesibilidad
npm run build       # genera dist/ (validando datos antes)
npm run validate    # esquema, rangos y cobertura de data/current
npm run coverage    # informe de cobertura y horarios verificados/parciales/estimados
npm run extract:transporte -- --id 8653H1 --pdf-dir /tmp/crtm --out /tmp/candidato.json
npm run extract:salud -- --out /tmp/salud.json
npm run extract:cuidados -- --out-dir /tmp/cuidados-candidato
npm run update:transporte   # o update:salud / update:cuidados
npm run update:festivos     # dataset de festivos regionales y locales
npm run extract:festivos -- --out /tmp/festivos.json
npm run update:all          # las tres capas en orden (transporte → salud → cuidados)
npm start           # solo vista previa local con Node; producción es estática
```

Casos verificados en tests: Cerceda→Fundación Jiménez Díaz estar 9:00
(672A 7:28, llegada ≈8:33; vuelta verificada 672 10:20→≈11:18 →
`llegas-y-vuelves`); Colmenar Viejo→La Paz 10:00 (726 9:10, ≈9:39, vuelta verificada 724
11:06→11:30 → `llegas-y-vuelves`); cita tardía sin vuelta → `sin-vuelta`;
margen insuficiente → `no-llegas`; corredor sin expediciones verificadas →
`por-verificar`; entradas inválidas con error en español; traumatología desde
Cerceda con Villalba primero (25,6); Cuidados sin solicitar viviendo sola
(Mancomunidad Las Cañadas, S13, teleasistencia, centros filtrados por
municipio cercano, centros privados sin concierto mostrados todos y ordenados
por zona, cuantías y horas); pipeline con `fetch` simulado en
directorios temporales (first-check, no-change, cuarentena, stale, dry-run,
promoción de listas, bloqueo normativo y manifest candidato no confiable,
aprobación explícita de cuantías y firmas estables ante ruido HTML);
extracción de cuantías por CLI contra un servidor local sin tocar `data/current`;
`runUpdateAll` con todas las capas, informes por capa, promoción y cuarentena
en la misma ejecución, aislamiento de fallos y dry-run; normalización y
validación de festivos, resolución de festivo local por entidad, ida/vuelta
con distinto tipo de día, fecha sin año publicado con override manual,
staleness independiente del dataset y promoción/cuarentena del calendario;
enlaces compartibles restaurados sin romper el arranque (selects, hora y
números validados); versión de datos secuencial cuando hay dos promociones
el mismo día; recuperación de `data/current` desde `current.old` si una
promoción murió a medias; fallo parcial de fuente que no pierde cambios
pendientes; `nearbyTowns`, `defaults`, `corridors` y `directHospitalGateways`
que gobiernan el cálculo desde los datos (incluido `direct: true` para
expediciones preferentes); validación que rechaza corredores, gateways, cobertura incompleta y datos
de salud/cuidados mal definidos; extracción de rejillas/frecuencias y
cobertura de escenarios; build con rutas relativas, service worker
versionado para subruta de Pages, iconos PNG precacheados, botón de reintento
en fallo de carga (con carga independiente por capa y reintento), selector de tema claro/oscuro e impresión, y enlace compartible (Transporte,
Salud y Cuidados) que se sincroniza al cambiar los controles e incluye la pestaña activa;
compartir resultado en Salud, vista previa local con el dataset de festivos y notas de fecha
asociadas con `aria-describedby`. Las pruebas E2E de Playwright cubren festivo local en
origen y destino, año sin publicar con override manual, compartir/reabrir Salud, «Limpiar»
y navegación por teclado; CI instala Chromium y las ejecuta.

Cache y service worker: el build calcula un `buildId` (hash del shell, el
manifest y los iconos; reproducible entre ejecuciones) y lo usa para versionar
las URL (`app.js?v=…`, imports, manifest) y como sufijo del nombre de caché del
SW (`BUILD_VERSION = <versiónDatos>-<buildId>`). En `dist/` queda
`build-info.json` con `dataVersion`, `cacheVersion` y `buildId`.

Para promover un candidato extraído a mano en local:
`node scripts/update.mjs transporte --candidate candidatos/transporte`
(valida esquema/rangos, aplica la política de la capa y guarda copia previa).
Para aplicar una revisión humana de cuantías de Cuidados, parte del candidato
completo que crea `npm run extract:cuidados -- --out-dir candidatos/cuidados` y
promuévelo en local con
`node scripts/update.mjs cuidados --candidate candidatos/cuidados --approve-normative`
(primero conviene comprobarlo con `--dry-run`); sin ese flag, o si el candidato
toca campos fuera de `amounts` y los metadatos permitidos, queda en cuarentena.
En Transporte, las exclusiones manuales de tokens declaradas en
`config/transport-curation.json` se aplican al candidato antes de validarlo y
quedan registradas en `curation` del informe (por ejemplo, el `23:00x`
condicional de `681H2`). Usa `--dry-run` para comprobar sin escribir nada. En
GitHub, lo mismo con el workflow manual «Actualizar datos abiertos» y el campo
`candidate_dir`.

Para comprobar las tres capas en local y guardar un informe por capa:
`node scripts/update.mjs todas --report-dir informes` (con `--candidate-root
candidatos`, la carpeta raíz puede tener subcarpetas opcionales `transporte/`,
`salud/` y `cuidados/`). En GitHub se usa el workflow manual «Actualizar datos
abiertos» con la capa `todas` y `candidate_dir` como esa carpeta raíz. Con
`todas`, `--candidate` y `--report` no se usan; el informe por capa se escribe
con `--report-dir`.

## Rollback

- **Datos:** cada promoción guarda copia en `data/versions/backup-<fecha>-<capa>`
  o `backup-<fecha>-cam-festivos` en local (ignorada por git); en GitHub, el historial de commits de
  `data/current` es el rollback: revierte el commit de datos y el push a
  `main` redespliega.
- **Web:** revierte el commit que rompió el build; Pages sirve el último
  despliegue bueno hasta que uno nuevo termine bien.
- La versión inicial de datos también está en `data/versions/2026-12-21/`
  si esa carpeta se conserva en el repo.

## Pendiente de Sergio

1. Confirmar que Pages está activo y que el primer despliegue funciona.
2. Decidir dominio propio o quedarse con `sdij.github.io/cuida-m` para el QR.
3. Quién revisa las issues de cuarentena y prepara candidatos semiautomáticos.
