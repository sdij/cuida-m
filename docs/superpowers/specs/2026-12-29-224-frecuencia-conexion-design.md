# Tramo 224 de Torrejón: frecuencia, variantes y conexión estimada

## Intención y por qué

Hoy `onwardTravel.moncloa/plaza.torrejon` usa un `min` fijo (68/58 min) y solo
aprovecha `maxHeadwayMin` de la 224 para subir el `gap` conservador a 20 min.
Las reglas y rejillas de `schedules.frequencyLines` (`224H1`/`224H2`) no se
usan para calcular la conexión ni se muestran en la UI.

Queremos que el resultado de Torrejón enseñe la frecuencia y variantes
verificadas de la 224 (`c`, `x`, `cx`, bus-VAO y refuerzos de Plaza de España)
y que la conexión de ida y vuelta se calcule con los horarios oficiales,
manteniendo el tramo como **parcial** porque el Metro, el tiempo de viaje del
224 y las reglas de intervalo siguen siendo estimaciones.

## Objetivos

- Calcular la siguiente salida usable del 224 en la ida (Avenida de América →
  Hospital) y en la vuelta (Hospital → Avenida de América).
- Aplicar criterio conservador cuando la regla sea un intervalo (`cada N` o
  `entre N-M` minutos): espera máxima, nunca la mínima.
- Excluir siempre las salidas con sufijo `x` (no llegan/salen del Hospital) y
  los extras que solo salen de Plaza de España en la vuelta.
- Mostrar en la UI un desplegable con frecuencia, variantes, fuente PDF y
  conexión estimada; el resultado sigue marcado como parcial.

## No objetivos

- Convertir el viaje a Torrejón en verificado (el Metro y el tiempo de viaje
  del 224 no son oficiales).
- Añadir calendario escolar para distinguir `lectivo` de `no-lectivo`.
- Usar la 224 como corredor de los orígenes de la beta.

## Restricciones

- H1 en laborable solo publica intervalos; H2 en laborable publica rejillas
  exactas. En fin de semana hay reglas + horas exactas.
- Sin fecha ni calendario escolar, pueden coincidir variantes
  `lectivo`/`no-lectivo` o de día de la semana: se elige la conexión más
  tardía (conservador). Si hay fecha, se filtra por día de la semana y se
  resuelve la temporada exacta (`sep-jul`: 1 sep–15 jul; `jul-ago`: 16 jul–31
  ago). Sin fecha, `oct-jun` → `sep-jul`, `agosto` → `jul-ago` y `jul-sep`
  considera ambos periodos.
- Los sufijos `x` se excluyen en ambos sentidos. Los extras de Plaza de España
  se marcan explícitamente para no usarse desde el Hospital; el bus-VAO sí
  puede usarse.

## Enfoques considerados

- **A. Motor + datos + UI (elegido).** Desglose de tiempos en `onwardTravel`,
  expansión de `frequencyLines` en `src/calc.mjs` y render en la UI.
- **B. Solo UI.** Mostrar frecuencia sin cambiar el cálculo; no resuelve el
  punto 2.
- **C. Precalcular rejillas en los datos.** Duplica datos y pierde las reglas
  originales.

## Decisiones del diseño (aproach A)

- Añadir `accessMin` (tramo gateway → Avenida de América) y `busRideMin`
  (224 Avenida de América ↔ Hospital) a `onwardTravel.moncloa/plaza.torrejon`:
  - Moncloa: `accessMin: 14` (Metro L6, 7 estaciones), `busRideMin: 45`.
  - Plaza: `accessMin: 10` (Metro L9, 6 paradas), `busRideMin: 45`.
  - `min` actual se conserva como referencia/fallback para entradas sin
    frecuencia y para el cálculo base de `oneWayMin`.
- En `src/calc.mjs`, helper puro de expansión de `frequencyLines`:
  - filtra claves de día por `dayType`, periodo y, si hay fecha, día de la
    semana;
  - excluye tokens con `x` y extras marcados como no usables desde el hospital;
  - para listas exactas devuelve la primera hora ≥ `readyTime`;
  - para reglas devuelve la salida conservadora: si `readyTime < from` → `from`;
    si está dentro de la franja → `min(readyTime + everyMaxMin ?? everyMin, to)`;
    si está después → siguiente regla/hora exacta;
  - entre variantes compatibles elige la salida más tardía.
- Ida parcial: la llegada al gateway se separa de `onward.min`; se suma
  `accessMin`, se busca la salida conservadora del 224 en `224H1`, se suma
  `busRideMin` y se devuelve la conexión estructurada (`gatewayArr`, `readyAt`,
  `departure`, `latestDeparture`, `waitMaxMin`, `hospitalArr`) en el candidato.
- Vuelta parcial: desde `fin cita + walkMin` se busca la salida conservadora en
  `224H2` (excluyendo `x` y extras de Plaza de España), se suma `busRideMin` y
  `accessMin` para obtener la hora de llegada al gateway y se elige la primera
  vuelta verificada del corredor que salga después. La conexión de vuelta se
  devuelve en `plan.onwardReturn`.
- `planTransport` expone `frequencyDetails` con las dos tablas usadas, su
  resumen de frecuencia, notas de variantes y URL de `pdfSources`.
- UI (`public/app.js`): `<details>` en el resultado de transporte con:
  - conexión estimada de ida y vuelta (horas con `≈`, espera máxima);
  - frecuencia máxima y periodos;
  - notas de variantes (`c`, `x`, `cx`, Plaza de España, bus-VAO);
  - enlace a la fuente oficial.
- Validación: admitir y validar `accessMin`, `busRideMin` y el marcado de
  extras no usables desde el hospital; exigirlos cuando haya `frequencyTables`.
- Documentar el comportamiento en `docs/FUENTES.md`.

## Qué queda para el constructor

- Implementar tests primero (TDD) para: regla conservadora, rejilla exacta,
  exclusión de `x`/extras, temporada y fecha, y render del desplegable.
- Añadir los campos a `data/current/transporte.json` y actualizar validación,
  cálculo, UI, tests y documentación.
- Mantener el resultado como `parcial` en todos los casos de Torrejón.
