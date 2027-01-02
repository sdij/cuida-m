# Fuentes oficiales y licencias

Configuración máquina en `config/sources.json`. URLs verificadas el
23-12-2026 y el 29-12-2026 contra la beta exportada y los portales oficiales.

## Transporte — CRTM (diario)

- Datos abiertos: https://datos.crtm.es
- Conjunto GTFS interurbanos: https://datos.comunidad.madrid/dataset/red_de_autobuses_interurbanos_horarios_topologia
  (licencia personalizada: https://www.crtm.es/licencia-de-uso)
- Horarios PDF por línea: `https://www.crtm.es/datos_lineas/horarios/{id}.pdf`;
  22 PDF con SHA-256 y tamaño en `data/current/transporte.json > pdfSources`.
  Reediciones alternativas del mismo contenido se declaran en
  `config/sources.json > crtm-pdfs.alternateSha256` (ver «Cartel 224 con doble reedición»).
  Los PDF históricos del operador para pasos intermedios de la 720 se declaran
  aparte en `data/current/transporte.json > archiveSources`; no forman parte
  de `pdfSources` ni del seguimiento diario de CRTM.
- Limitación conocida: el GTFS es parcial (sin viajes completos 720/724 y con
  mezcla de tipos de día en la 672). Por eso el pipeline detecta cambios pero
  no regenera horarios sin extracción y validación de cobertura.
- Extracción repetible: `npm run extract:transporte -- --id 8653H1 --pdf-dir /tmp/crtm --out /tmp/candidato.json`
  descarga si falta (o usa `--no-download`), con timeout de 30 s y límite de
  10 MiB, comprueba tamaño/SHA-256 contra `pdfSources` (con `--strict` falla
  si no coinciden), ejecuta `pdftotext -layout` y deja un candidato con
  rejillas, horas, reglas de frecuencia, `normalizedGrids` (horas deduplicadas
  y ordenadas por rejilla) y avisos. El candidato **no** modifica
  `data/current`: se contrasta con el PDF y se promociona a mano.
- Horarios promovidos desde PDF: 653H1/H2 y 655H1/H2 ya están en
  `schedules.lines` (27 tablas). Notas de revisión: en 653H2 el PDF imprime
  `19:19` literal y un `15:45` duplicado (se conserva el primero y se
  deduplica el segundo); el esquema no distingue fin de semana de agosto, así
  que 653 usa la rejilla general de septiembre-julio para sábado/domingo.
- Lote 224 (29-12-2026): se promocionan `8224H1`/`8224H2` en
  `schedules.frequencyLines` (`224H1`/`224H2`), tras revalidar con `--strict`
  sus hashes y tamaños canónicos (`dffa261a…`/270955 B y
  `b66ee983…`/406309 B) y comprobar que el texto extraído coincide con el
  revisado. El esquema nuevo admite reglas de frecuencia por día/temporada,
  listas de horas exactas, extras y sufijos `c` (por Carretera Vieja), `x`
  (sólo hasta/desde La Zarzuela; no llega al Hospital) y `cx`, con temporadas
  `sep-jul` (1 sep–15 jul) y `jul-ago` (16 jul–31 ago). `224H1` guarda las
  reglas L-J/V lectivos, L-V no lectivos y verano, con extras de bus-VAO;
  `224H2` guarda las 4 rejillas laborables, los refuerzos desde Plaza de
  España y los horarios de fin de semana (reglas + horas exactas). Ambos
  declaran `maxHeadwayMin: 20`, que se usa como cota conservadora del enlace
  al Hospital de Torrejón (`onwardTravel.moncloa/plaza.torrejon` referencian
  `224H1`/`224H2`). El motor ya calcula la conexión de ida y vuelta con
  `224H1`/`224H2`: usa la espera máxima en reglas, las horas exactas en
  rejillas y excluye los sufijos `x` y los extras de Plaza de España desde el
  hospital; esa exclusión de tokens `x` es solo para la conexión 224 y no
  afecta a las tablas de líneas de otros trayectos (681/682/655), que
  conservan sus salidas `x`. `onwardTravel` declara `accessMin` y `busRideMin`
  para separar el acceso al intercambiador del trayecto en autobús. La UI
  muestra frecuencia,
  variantes, fuente y conexión estimada en el desplegable de la 224,
  manteniendo Torrejón como trayecto parcial. La 224 no es un corredor de los
  10 orígenes de la beta: sigue siendo un tramo posterior estimado, pero su
  frecuencia ya está verificada y documentada.
- Sufijos `x` en tablas de líneas (revisado el 30-12-2026 contra los PDF): en
  `682H1`/`682H2` significan «Exprés, sin parada en Collado Villalba» y se
  conservan como salidas válidas para Guadarrama/Moncloa (incluida la conexión
  de Torrejón); en `681H1` el `23:15x` «Continúa a Guadarrama» y sigue pasando
  por Alpedrete; en `655H2` el `x` indica descenso en la calle de la Princesa
  (esa tabla no la usa ningún corredor actual). En `681H2` el `23:00x` es «Sólo
  viernes laborables y vísperas de festivo» y se omite de la tabla laborable
  general para no ofrecerlo como verificado en lunes-jueves. Esa exclusión vive
  en `config/transport-curation.json > lineTokenExclusions`: el pipeline la
  aplica al candidato de Transporte antes de validar y promover (el detalle
  queda en `curation` del informe) y `scripts/validate.mjs` rechaza los datos
  que aún la incumplan, de modo que una actualización que arrastre el token
  desde una copia antigua no lo reintroduce en `data/current`.
- Cartel 224 con doble reedición (revisado el 23-12-2026): el CDN de CRTM
  sirve de forma alternante el cartel del 2-ago (`8224H1` `dffa261a…`,
  270955 B; `8224H2` `b66ee983…`, 406309 B, «vigente desde el 03/08/26») y el
  del 25-ago (`3f142f6f…`, 259203 B; `190efbf4…`, 393635 B, «vigente desde el
  01/09/26»). El servicio es idéntico; la reedición nueva retira las
  anotaciones «bus-VAO» (nota «Servicios por el bus-VAO» y listas de salidas
  de verano) y renombra «AVDA. CANILLEJAS» a «AVENIDA DE CANILLEJAS». Por eso
  `pdfSources` fija el hash canónico (2-ago) y `alternateSha256` declara el de
  la otra reedición: el ciclo entre nodos del CDN no dispara cuarentenas, pero
  un tercer hash sí se detectaría como cambio real.
- Lote 724 (28-12-2026): se añaden corredores verificados El Boalo → Colmenar
  y Mataelpino → Colmenar con las columnas de la matriz 724; Manzanares el
  Real → Colmenar combina 728 (laborable) y 724 (fin de semana) con las mismas
  tablas. Para los orígenes con corredor a Plaza de Castilla se añade el enlace
  estimado `onwardTravel.plaza.moncloa` (25 min, Metro L9/L6) para calcular
  Moncloa como trayecto parcial: la salida es verificada y la llegada al
  intercambiador es estimada. La 720 solo publica horas de salida en sus dos
  cabeceras (Colmenar y Collado); sus pasos intermedios se añadieron después
  con los PDF archivados (ver «Lote 720 con pasos archivados»).
- Lote 685 y enlace Moncloa → Plaza (28-12-2026): se añaden corredores
  verificados Alpedrete → Collado y Guadarrama → Collado con la matriz 685
  (columnas de Collado Villalba). Para Alpedrete, Guadarrama y Moralzarzal se
  añade `onwardTravel.moncloa.plaza-castilla` (25 min, Metro L6/L9) y Plaza de
  Castilla se calcula como trayecto parcial desde sus corredores a Moncloa.
- Lote urbano Collado Villalba → Hospital (28-12-2026): se añade el corredor
  `collado-hospital-urbano-l3-l4` con las líneas urbanas L3 (laborable) y L4
  (laborable y sábado) desde Collado Villalba al Hospital General de Villalba.
  Las salidas y los pasos por el hospital se toman de los PDF oficiales
  93047H1/H2 y 94047H1/H2: la matriz `L3H1` guarda las horas de paso exactas
  (incluido el 8:00e desde la estación de autobuses Rafael Alberti, que llega
  a las 8:30) y la tabla `L4H1` usa los 30 min constantes entre salida y
  hospital. El corredor solo publica la ida: los PDF dan pasos por el hospital,
  no salidas verificadas del hospital hacia la estación. L3 y L4 no tienen
  servicio en domingo/festivo.
- Lote 720 con pasos archivados (29-12-2026): se añaden las tablas matriciales
  `720H1` y `720H2` con los horarios de paso de los PDF históricos oficiales
  del operador archivados en Wayback Machine (`archiveSources`): aviso del
  12-01-2023 (19 salidas laborables por sentido, con paradas intermedias) y
  horario del 01-04-2022 (19 laborables y 5 de fin de semana por sentido). Las
  salidas de cabecera laborables y de fin de semana coinciden con los PDF
  actuales 8720H1/H2. Columnas: H1 Colmenar → Soto → Manzanares → Cerceda →
  Moralzarzal → Collado; H2 Collado → Moralzarzal → Cerceda → Manzanares →
  Soto → Colmenar. Las horas de paso son aproximadas: el PDF no publica la
  parada del Hospital, así que la llegada se acota por el paso posterior
  (Moralzarzal en H1, Cerceda en H2) y El Boalo se acota por Manzanares
  (salida anterior en H1, llegada posterior en H2). Se añaden 10 corredores
  (Cerceda, El Boalo, Manzanares y Soto a Collado y Hospital; Moralzarzal a
  Colmenar y Hospital) y se completan 3 existentes (Soto → Colmenar,
  Moralzarzal → Collado y Collado → Hospital). En ese momento quedaban 10
  huecos, todos de Mataelpino (cerrados después con el lote combinado de
  Mataelpino). Como el primer H2 de fin de semana sale de Collado a las 10:05,
  los escenarios con llegada a las 10:00 pueden pasar a `no-llegas`
  verificado en vez de `por-verificar`. Las filas H2 que cruzan medianoche se
  normalizan en el motor sumando 1440 minutos a la llegada cuando queda antes
  que la salida.
- Límite de la 720 (28-12-2026): el GTFS interurbano completo de CRTM
  (`https://www.arcgis.com/sharing/rest/content/items/885399f83408473c8d815e40c5e702b7/data`,
  zip de 74 MB / 311 MB descomprimido, `feed_version` 20261205) declara las
  rutas 720/724/728 en `routes.txt` pero no tiene ningún viaje suyo en
  `trips.txt`; el GTFS de datos.comunidad.madrid tampoco incluye viajes
  completos. Los PDF 8720H1/H2 y las imágenes de madridbuses/interbus solo
  traen salidas de cabecera. `GetLinesTimePlanning.php?codLine=8__720___`
  devuelve vacío y `GetLinesInformation.php`/`GetStops.php` no traen horarios;
  `GetStopsTimes.php` solo da predicciones en tiempo real (como máximo unas 3
  por línea, con segundos en paradas intermedias). `M8_Tramos` de ArcGIS solo
  tiene longitud y velocidad, sin horas.
- Otras vías descartadas (28-12-2026): la web del operador
  (madrid.interbus.es) no publica datos de paso; hjcolmenarejo.com está caído
  (sus PDF se consultan en Wayback Machine) y horariosmad.es no resuelve. Navega por Madrid (EMT) no sirve:
  `maas/travelplan` responde código 83 (`travelMode=0` no implementado), su
  frontend solo implementa caminar y `busemtmad/travelplan` es solo EMT
  urbana. El simulador `ctmulti.metromadrid.es` solo calcula Metro, EMT y
  Cercanías; el interruptor interurbano solo enlaza a la web de CRTM. El PDF
  especial de Navidad VCM702 solo da primeros y últimos servicios.
- Lote combinado de Mataelpino (29-12-2026): se añaden 4 tablas matriciales
  (`mataelpinoHospital`, `hospitalMataelpino`, `mataelpinoCollado`,
  `colladoMataelpino`) y 2 corredores (`mataelpino-hospital-672-670-720` y
  `mataelpino-collado-672-720`) que cierran los 10 huecos restantes. La 672
  no llega a la estación de Collado ni al hospital y la 876 termina en Collado
  Los Valles, no en la estación, así que se enlaza con 670/720 en paradas
  compartidas.
  Las salidas de la 672 son las oficiales de `cercedaMoncloa672` y
  `moncloaCerceda672` (PDF 8672H2/H1); los pasos por Mataelpino, estación de
  Moralzarzal, Los Linarejos y El Roble se estiman con medianas del GTFS
  oficial por variante de día: en H2, `+7.6/+14.5/+17.4/+21.1` min en
  laborable y domingo y `+8.3/+15.7/+18.8/+22.8` en sábado; en H1,
  `+54.23/+47.05/+44.03/+40.15` min desde Moncloa hasta Mataelpino, estación,
  Los Linarejos y El Roble. La variante 1 de H1 en el GTFS es anómala
  (114.5 min de recorrido total frente a 75 min del PDF y 62.6 min de las
  variantes 2/3), así que se usan los offsets coherentes de H1 2/3. Las
  salidas se redondean a la baja y las llegadas al alza, y se exigen 5 min de
  transbordo en la parada compartida.
  La 670 solo usa viajes `e` (estación de Moralzarzal) con 11 min estación →
  hospital y 10 min hospital → estación según el GTFS oficial; el diagrama PDF
  redondea a 25 min. El corredor `moralzarzal-hospital-670-720` usa
  `rideMin: 15` como cota conservadora (10-11 min en viajes `e` y 15 min con
  Polideportivo; ver ajuste posterior). La 720 aporta la alternativa de
  domingo: a Collado, 672 H2 → El Roble + 720H1 (`col4 → col5`) y vuelta
  720H2 (`col0 → col1`) + 672 H1; a Hospital, 672 H2 → Los Linarejos + 720H1
  con cotas conservadoras (`col3` Cerceda como salida mínima y `col4`
  Moralzarzal como llegada máxima) y vuelta 720H2 (`col1` como salida mínima
  del hospital y `col2` Cerceda como llegada máxima a Los Linarejos) + 672 H1.
  El motor matricial admite ahora claves `laborable:<temporada>`, `sabado` y
  `domingo`, con fallback a `laborable`/`finde`; la validación acepta esas
  claves. No se encadenan viajes 672 del día siguiente para no asumir otro
  tipo de día: las filas combinadas que cruzarían medianoche se omiten.
  Resultado de `npm run coverage`: 46 corredores, 19 tablas matriciales,
  2 tablas de frecuencia y 245 escenarios (195 verificados, 50 parciales,
  0 estimados); 224 `llegas-y-vuelves`, 14 `no-llegas`, 7 `ida-verificada`
  y 0 huecos.
- Ajuste de la 670 (29-12-2026): el GTFS oficial da 10-11 min en los viajes
  `e` estación ↔ hospital y 15 min en los trayectos con Polideportivo; el
  diagrama PDF redondea 25 min. Se fija `rideMin: 15` en
  `moralzarzal-hospital-670-720` y `gatewayTravel.moralzarzal.villalba.min`
  (antes 22). Los viajes `e` de la 670 siguen siendo los únicos usados en los
  enlaces de Mataelpino. El corredor `moralzarzal-villalba-670` queda solo con
  la 720 hacia la estación de Collado: la 670 termina en el Hospital y no en la
  estación, así que no debe ofrecerse como ida ni vuelta desde la estación;
  `originLines.moralzarzal.collado` queda en `720`. Se añaden pruebas de
  670/720 para Moralzarzal.
- Cobertura del motor: `npm run coverage` resume corredores, tablas, fuentes
  PDF, escenarios verificados/parciales/estimados y PDFs pendientes; los
  recuentos esperados viven en `config/coverage.json`. Devuelve código 1 si
  hay discrepancias, también con `--json`.

## Salud — Comunidad de Madrid / SERMAS (semanal)

- Detector (`salud-listas`): seis datasets JSON mensuales del portal de datos
  abiertos (quirúrgica, consultas externas y pruebas diagnósticas/terapéuticas,
  agregadas y por hospitales), p. ej.
  https://datos.comunidad.madrid/dataset/5adfb9ef-7444-4347-9498-70f8115007b2/resource/04d8e513-d682-456e-a509-0020333f4f5a/download/lista-de-espera-quirurgica-por-hospitales.json
  (lista completa en `config/sources.json`; verificados 200 y hash estable el
  23-12-2026).
- Las páginas HTML de listas de espera
  (https://www.comunidad.madrid/salud/lista-espera-sanitaria y similares)
  **dejaron de monitorizarse**: rotan contenido entre peticiones (2 versiones
  en 6 descargas consecutivas) y provocaban cuarentenas falsas. Siguen siendo
  la referencia humana y la fuente del dato ya extraído.
- Extracción detallada de los 54 casos (31 consultas externas, 11 pruebas
  diagnósticas y terapéuticas y 12 procesos quirúrgicos) mediante la API pública
  de ES·pera, que publica las observaciones oficiales de la Comunidad de Madrid
  por centro y periodo:
  - `GET https://es-pera.org/api/v1/waiting/releases/current`
  - `GET https://es-pera.org/api/v1/waiting/facets?community=madrid&period=2026-11`
  - `GET https://es-pera.org/api/v1/waiting/observations?community=madrid&period=2026-11&centreId=<id>&limit=200`
  La API limita a 20 peticiones por minuto; `scripts/extract-health.mjs` hace
  14 peticiones (release, facets y los 12 hospitales de la beta) con pausa
  (`--delay-ms 400`) y sin tocar `data/current`. Los dominios `consultation`,
  `diagnostic_test` y `surgery` se mapean a `consulta`, `prueba` y `cirugia`;
  se descartan las filas `Total` y las filas sin espera publicada (pacientes o
  demora a 0). El catálogo conserva los identificadores ya publicados y marca
  `guarantee180` solo en cataratas, prótesis de cadera y prótesis de rodilla.
- Corte de los datos actuales: noviembre de 2026 (release ES·pera
  `waiting-94573538fc09`). La extracción a JSON candidato sigue siendo manual y
  se valida antes de promover con:
  `npm run extract:salud -- --out /tmp/salud.json`.
  Resultado verificado: 54 casos, 12 hospitales y 607 esperas (648
  observaciones no totales menos 41 filas sin espera publicada). Los datos son
  dispersos: cada caso tiene al menos una espera y no se exige la matriz
  completa caso × hospital.

## Cuidados — Comunidad de Madrid, dependencia (mensual)

- Detector (`cuidados-listas`): datasets JSON del SAD en el portal de datos
  abiertos, la fuente máquina estable más próxima (solicitudes/resoluciones y
  beneficiarios/prestaciones), p. ej.
  https://datos.comunidad.madrid/dataset/e01de9fe-38a4-4786-8ff9-ee1c1dcc66e1/resource/481eb2aa-64a6-4760-aa48-cc88f593fd39/download/solicitudes-y-resoluciones-del-sistema-para-la-autonomia-y-atencion-a-la-dependencia.json
  (ambas URLs en `config/sources.json`; verificadas 200 y hash estable el
  23-12-2026).
- La página de listas
  (https://www.comunidad.madrid/asuntos-sociales/lista-espera-servicios-prestaciones-atencion-dependencia,
  corte actual del dato: 30 de noviembre de 2026) **dejó de monitorizarse**
  por el mismo motivo: rota contenido entre peticiones.
- Detector de cuantías (`cuidados-guia`, `normative: true`): guía práctica
  https://www.comunidad.madrid/asuntos-sociales/guia-practica-dependencia,
  consultada el 02-01-2027 (fecha visible de la guía: 03-11-2026). El HTML
  rota UUIDs de menús, noticias, mapas y configuración de scripts entre
  peticiones y horas, y su `Last-Modified` es dinámico; por eso no se usa hash
  del HTML ni petición condicional. `cuidados-guia` extrae solo las cinco
  tablas estables de cuantías (PEVS SAD, residencia y centro de día, PECEF y
  PEAP) y firma su JSON normalizado. Cinco comprobaciones seguidas dieron dos
  hashes de HTML distintos pero las mismas tablas, y los 34 importes
  coincidieron con `data/current/cuidados.json`. Un cambio real en las tablas
  queda en cuarentena normativa; la revisión humana prepara el candidato con
  `npm run extract:cuidados -- --out-dir candidatos/cuidados` y lo promueve en
  local con `--approve-normative` (el workflow programado nunca usa ese flag).
  El trámite de la sede
  (https://sede.comunidad.madrid/prestacion-social/reconocimiento-dependencia)
  sigue **sin detector automático**; plazos, copagos y derechos se revisan a
  mano.
- Registro de centros de atención social (datos abiertos, CC BY 4.0):
  https://datos.comunidad.madrid/dataset/atencion_social_registro_centros
  (CSV/JSON actualizado el 15-12-2026; consultado el 23-12-2026). Los
  `privateCenters` se derivan de `sector = Personas mayores`, residencias y
  centros de día, y `tipo_gestion` `PRIVADA TOTAL` o `PRIVADA + PEVS` (sin
  plazas concertadas). Se excluyen la gestión pública, `PRIVADA CON PLAZAS
  CONCERTADAS`, los centros ya presentes en `centers` y los casos con
  contradicción oficial (Solsalud: su ficha de la Comunidad cita
  financiación total). `PRIVADA + PEVS` no equivale a concierto y se indica
  en `funding`. La lista se revisa a mano y no se autopromociona.
- Política de promoción: un candidato solo se promueve si cambia `waitingLists`
  o los metadatos permitidos (`meta.dataDate`, `meta.cut`, `meta.checkedOn`,
  `meta.source`, `meta.stale`). `amounts` está declarado en `reviewablePaths`:
  solo se acepta con aprobación explícita y un cambio real en `amounts`.
  Cualquier cambio en copagos, plazos, derechos, corredores, centros o avisos
  queda en cuarentena para revisión humana.
- Un cambio en las fuentes marcadas `normative` (hoy `cuidados-guia`) fuerza
  cuarentena aunque el candidato solo modifique listas. Nunca se autoaplican
  cambios normativos: retirar la cuarentena exige ejecutar en local
  `node scripts/update.mjs cuidados --candidate candidatos/cuidados --approve-normative`
  tras revisar las tablas extraídas. La compuerta se cubre en tests con la guía
  real simulada y con una fuente normativa sintética.

## Festivos — Comunidad de Madrid, datos abiertos (mensual)

- Portal: https://datos.comunidad.madrid/dataset/f160eb6c-6715-471e-9bc0-38497aae950f
  (consultado el 28-12-2026; `Last-Modified` de los recursos: 13-01-2026).
- Estado a 28-12-2026: el portal solo publica `2026` (12 festivos regionales,
  338 filas locales y 169 ámbitos); **2027 aún no está publicado**. La
  comprobación automática mensual es el día 3 a las 06:00 UTC y, cuando
  aparezca, descarga ambos JSON, normaliza, valida y promueve. Si solo uno de
  los dos recursos anuncia 2027 o falta algún ámbito local usado por
  transporte/salud, el candidato va a cuarentena y se conserva el dataset
  bueno con una issue de revisión.
- Recursos JSON:
  - Locales: `.../resource/db6a3cb0-5504-4db8-9fe7-e42af1ae329b/download/festivos_locales.json`.
  - Regionales: `.../resource/975f579d-92c2-42de-bfa9-aff5bd164586/download/festivos_regionales.json`.
  - Licencia: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
- Esquema de origen: listas `data`; los locales traen
  `municipio_codigo`, `entidad_codigo`, `municipio_nombre`, `entidad_nombre`,
  `año` y `fecha_festivo`; los regionales traen `festividad`, `año` y
  `fecha_festivo`. El campo es `año` (no `year`) y los códigos son texto con
  ceros a la izquierda.
- Dataset normalizado: `data/current/datasets/cam-festivos.json` (incluye todos
  los municipios publicados, no solo los orígenes de la beta).
  `meta` guarda fuente, URLs, licencia, `dataDate`, `checkedOn`, `stale` y
  limitaciones; `years["2026"].regional` es una lista `{date, name}` y
  `years["2026"].local["municipio:entidad"]` es `{name, dates}`. `years` admite
  varios años: al promover uno nuevo se conservan los años ya verificados
  aunque la fuente deje de servirlos, y cada año debe contener todos los
  ámbitos `holidayScope` referenciados por `transporte.json` y `salud.json`.
- En 2026 El Boalo agrupa tres entidades con festivos locales distintos:
  `023:00` El Boalo, `023:02` Cerceda y `023:03` Mataelpino. Cada origen,
  hospital e intercambiador de `transporte.json`/`salud.json` declara su
  `holidayScope`; la ida usa el ámbito del origen y la vuelta el del destino.
- Reglas de tipo de día: sábado → `sabado`; domingo o festivo regional/local
  en laborable → `domingo`; un sábado festivo sigue siendo `sabado`. La fecha
  también fija la temporada (`agosto`, `jul-sep` u `oct-jun`) salvo indicación
  expresa. Si el año no está publicado o falla el dataset, la UI pide elegir el
  tipo de día manual y no extrapola calendarios.
- Extracción/actualización: `npm run extract:festivos -- --out /tmp/festivos.json`
  (o `node scripts/extract-dataset.mjs cam-festivos ...`) y
  `npm run update:festivos -- --dry-run` / `node scripts/update.mjs festivos`.
  El pipeline descarga ambos recursos, normaliza, valida y promueve solo si
  cambia el contenido normalizado; un fallo o candidato inválido conserva el
  último dataset bueno y marca solo `manifest.datasets["cam-festivos"].stale`.
  Una promoción posterior de una capa no limpia ese stale.
- Preparación de 2027 (sin tocar datos todavía): la transición está cubierta
  por tests de año nuevo completo (conserva 2026), año parcial con ámbito de
  la beta ausente y año con un solo recurso publicado. Cuando el portal lo
  publique: ejecutar `npm run update:festivos -- --dry-run`, comprobar
  `years["2027"]` (regionales, locales y ámbitos de la beta), lanzar el
  workflow «Actualizar datos abiertos» con `festivos` o esperar la ejecución
  mensual, y verificar en producción una fecha de 2027 sin aviso de modo
  manual.
- Limitación: un festivo local no garantiza por sí solo horario de domingo en
  el autobús interurbano; confirma en CRTM. Los avisos de 24 y 31 de diciembre,
  y de 25 de diciembre y 1 de enero, se mantienen como en el resto del motor.

## Ajustables del motor (curados a mano, no extraídos)

- `transporte.json > corridors`: corredores con expediciones verificadas
  (origen, destinos, `rideMin`, tablas `outbound`/`return` con `direct: true`
  en las expediciones directas preferentes, o tabla de dobles horas `matrix`
  con `line` y `arrivalAdjust` por destino, `returnOffset` por destino para
  ajustar solo la salida de la vuelta y `zeroWalkDestinations`). Añadir un
  corredor es solo datos: el motor y la validación lo recogen sin tocar
  código.
- `transporte.json > schedules.frequencyLines`: tablas de frecuencia con
  `sourceId` (debe existir en `pdfSources`), `maxHeadwayMin`, `periods`,
  `notes` y `days`; cada día admite `rules` (`from`/`to`/`everyMin`/
  `everyMaxMin`), `exact` (horas con sufijos `c`/`x`/`cx`) y `extras`.
  Cada extra admite `excludeFromHospital` booleano opcional para no contar
  desde el hospital los refuerzos que solo salen de Plaza de España. Las
  entradas de `onwardTravel` pueden declarar `frequencyTables.outbound/return`
  para elevar el `gap` al `maxHeadwayMin` de las tablas referenciadas, junto
  con `accessMin` (acceso al intercambiador) y `busRideMin` (trayecto en
  autobús) para calcular la conexión estimada.
- `transporte.json > directHospitalGateways`: hospital → clave de
  `gatewayTravel` con la opción directa estimada cuando no hay expedición
  verificada.
- `transporte.json > defaults`: estimación común (caminata por defecto
  `defaultWalkMin`, ruta sin verificar `unverifiedOneWayMin`, ventana de
  preferencia de directos `directPreferenceMin` y plantilla de intercambio).
- `cuidados.json > nearbyTowns`: pueblos cercanos por origen para filtrar
  los centros públicos/concertados; todo pueblo listado debe tener centros en
  `cuidados.centers`.
- `cuidados.json > privateCenters`: centros privados sin plazas concertadas
  con el mismo esquema que `centers`. No se filtran por `nearbyTowns`: se
  muestran todos, primero los del municipio/origen en `nearbyTowns` y después
  los de otros municipios cercanos; con preferencia «cerca» se ordenan antes
  los de corredor verificado dentro de cada grupo. Se validan y no pueden
  duplicar centros de `centers`.
- `config/coverage.json`: cuántos orígenes, corredores, tablas de líneas,
  tablas matriciales, tablas de frecuencia, fuentes PDF, casos y hospitales
  debe tener cada capa; lo verifica `scripts/validate.mjs`.

No forman parte de las fuentes oficiales: se editan a mano y quedan cubiertos
por la validación. En Cuidados no están entre las rutas promocionables, así
que un candidato que los toque va a cuarentena; `amounts` solo es revisable con
aprobación explícita. En Transporte toda promoción ya exige revisión humana.

## Actualización a demanda de todas las capas

`node scripts/update.mjs todas` (o `npm run update:all`) y la opción `todas`
del workflow manual ejecutan las comprobaciones en orden fijo `transporte →
salud → cuidados`; `festivos` se actualiza aparte (cron mensual o
`npm run update:festivos`) porque es un dataset derivado compartido por
Transporte y Salud. Cada capa conserva su política de promoción y cuarentena;
un fallo de fuente o una cuarentena no impide comprobar las capas siguientes.
Cada capa deja su informe en `update-reports/<capa>.json` y su issue
independiente. Si varias capas promueven en la misma ejecución, comparten un
único commit/push y un único despliegue. Para aportar candidatos se usa
`--candidate-root` (local) o `candidate_dir` (Actions) con una carpeta raíz
que puede contener subcarpetas opcionales `transporte/`, `salud/` y
`cuidados/`; cada una debe incluir un snapshot candidato completo.

## Atribución

Citar siempre organismo, fecha de corte y enlace a la fuente (la UI lo muestra
en el banner y el pie). Comprobar la licencia vigente de cada portal antes de
publicar; no se redistribuyen datos personales ni plazas libres, que no
constan en abierto.
