# Implementación: dominio del museo 3D (`src/domain/museum/`)

> Spec: `docs/specs/museum-graph.md` · Tareas: P5.T2 (dominio), P5.T3 (datos) · Decisión: ADR-0006

Lógica pura del museo hecho de piezas: validación, geometría, rieles, rutas, carteles, plano y museo provisorio. Sin Payload, React ni three.js. Cobertura del 100 % (`pnpm exec vitest run --project unit src/domain/museum --coverage`).

## Archivos

| Archivo          | Responsabilidad                                                                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`       | Formato de `hall.museum` (`MuseumGraph`), `MuseumContext` (áreas, depósito, objetos visuales que arma el servidor) y `MuseumIssue`                             |
| `constants.ts`   | Medidas fijas (720 de ancho, 500 de alto, 750 entre pisos…), topes, `SIDE_VEC`, `levelY`                                                                       |
| `graph-index.ts` | `indexOf(g)`: mapas por id y tramos de cada cruce por lado. Cacheado por objeto en un `WeakMap`                                                                |
| `path.ts`        | `edgePath` (recorrido por el centro; curva = bezier cúbica muestreada), `curvatureRadii`, `wallLine` (paredes L/R), `pointAt`, `sidePoint`, `leftOf`/`rightOf` |
| `validate.ts`    | `validateMuseum(g, ctx)` y `hasErrors`. Formato, lados, forma de los tramos, conexión, pasillos vacíos, acabados                                               |
| `overlap.ts`     | MG-06: huellas por piso (`footprints`) y choque por ejes separadores (`penetration`)                                                                           |
| `fixtures.ts`    | MG-08/09/10/11/13/14/16, `visibleFixtures`, `resolveWall`, `resolveFloor`, `wallAnchor`, tamaños de puertas y decoraciones                                     |
| `geometry.ts`    | `museumGeometry(g, ctx)`: cuadriláteros con rol, acabado y UV; `placeFixtures`, `placeSpots`, `resolveFinish`, `rotate`                                        |
| `rails.ts`       | Rieles de centro a centro: `railOf`, `step`, `heading`, `slope`, `exitsAt`, `arrowFor`, `entryPosition`                                                        |
| `route.ts`       | `routeTo(g, from, doorId)`: Dijkstra sobre los rieles; para 420 antes de la puerta                                                                             |
| `signs.ts`       | `signsAt(g, ctx, nodeId)`: carteles de los cruces con 3 o más tramos                                                                                           |
| `plan.ts`        | `planOf(g, ctx, level)`: huellas, puertas y escaleras de un piso, en planta                                                                                    |
| `names.ts`       | Nombres por defecto de cruces, tramos y pisos; `doorLabel`                                                                                                     |
| `refs.ts`        | Referencias hacia afuera: `referencedVisuals`, `visualUsesInMuseum` (R-18), `withoutAreaDoors` (R-15), `issuesMessage` (error del campo)                       |
| `seed.ts`        | `seedMuseum(ctx)`: museo provisorio válido con una puerta por área activa y el depósito                                                                        |
| `demo-museum.ts` | El museo de la demo F (`demoMuseum()`, `demoContext()`): datos de prueba y ejemplo de un museo válido                                                          |

## Flujo de datos

1. El servidor lee `hall.museum` y arma `MuseumContext` (áreas con estado y dibujo de puerta, depósito, objetos visuales referidos con su proporción). Eso es P5.T3.
2. **Editor:** `validateMuseum` con cada cambio; muestra los problemas (`ref` dice qué pieza marcar). `planOf` dibuja el plano.
3. **Guardar:** `saveMuseumGraph` vuelve a llamar a `validateMuseum` y rechaza si `hasErrors` (P5.T6).
4. **Visor:** `museumGeometry` → mallas de three.js agrupadas por `finish`; `visibleFixtures` filtra las puertas que el visitante no ve; `placeFixtures` ubica dibujos; rieles para moverse; `signsAt`, `routeTo` y `planOf` para guiar (P5.T4, P5.T5).

## Dónde se aplica cada regla

| ID                 | Dónde (archivo:función)                                              | Test                                              |
| ------------------ | -------------------------------------------------------------------- | ------------------------------------------------- |
| R-19 (MG-01)       | `validate.ts:formatIssues`                                           | `validate.test.ts` ("R-19 MG-01 format")          |
| R-20 (MG-02)       | `validate.ts:connectionIssues`                                       | `validate.test.ts` (AC-mg-03)                     |
| R-21…23 (MG-03…05) | `validate.ts:edgeShapeIssues`, `straightRun`                         | `validate.test.ts` (AC-mg-04, AC-mg-05)           |
| R-24 (MG-06)       | `overlap.ts:overlapIssues`                                           | `overlap.test.ts` (AC-mg-06)                      |
| R-25 (MG-07)       | `validate.ts:reachIssues`                                            | `validate.test.ts` (AC-mg-07)                     |
| R-26 (MG-08)       | `fixtures.ts:wallItems` + choques en `fixtureIssues`                 | `fixtures.test.ts` (AC-mg-08, AC-mg-18)           |
| R-27…29 (MG-09…11) | `fixtures.ts:fixtureIssues`, `visibleFixtures`                       | `fixtures.test.ts` (AC-mg-09)                     |
| R-30 (MG-12)       | `validate.ts:deadEndIssues`                                          | `validate.test.ts`                                |
| R-31 (MG-13)       | `fixtures.ts:fixtureIssues` (piso), `diskInvadesBand`                | `fixtures.test.ts` (AC-mg-19)                     |
| R-32 (MG-14)       | `fixtures.ts:fixtureIssues` (techo)                                  | `fixtures.test.ts` (AC-mg-20)                     |
| R-33 (MG-15)       | `validate.ts:finishIssues`; `geometry.ts:resolveFinish` (provisorio) | `validate.test.ts`, `geometry.test.ts` (AC-mg-21) |
| R-34 (MG-16)       | `fixtures.ts:fixtureIssues` (escondites)                             | `fixtures.test.ts` (AC-mas-12)                    |

## Datos (P5.T3)

| Archivo                            | Qué hace                                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `src/globals/Hall.ts`              | Campo `museum` (JSON) con `validate: validateMuseumField`; `beforeChange` `bumpHallVersionOnMuseum`                     |
| `src/collections/VisualObjects.ts` | Categoría `surface` y grupo `surface { kind, repeat }` (R-33)                                                           |
| `src/server/museum/shape.ts`       | `parseMuseumShape`: forma del JSON con zod antes del dominio                                                            |
| `src/server/museum/context.ts`     | `loadMuseumContext(payload, graph, req)`: áreas, depósito y objetos visuales usados (con su proporción, `visualAspect`) |
| `src/hooks/museum/museum.ts`       | `validateMuseumField`, `bumpHallVersionOnMuseum`, `removeAreaDoors` (`beforeDelete` de áreas, R-15)                     |
| `src/server/queries/usages.ts`     | R-18 también mira `hall.museum`                                                                                         |
| `scripts/seed/seed-museum-lib.ts`  | `seedMuseumGraph`: el museo provisorio si `hall.museum` está vacío (último paso de `pnpm seed`)                         |
| `src/migrations/…_museum_graph.ts` | Columnas nuevas; el `down` borra antes los acabados                                                                     |

Guardar `hall.museum` (admin, Local API o la futura `saveMuseumGraph`): `validateMuseumField` → si el valor no cambió, pasa → forma → `loadMuseumContext` (con `req`) → `validateMuseum` → con errores, el campo responde 400 con `issuesMessage`. Después `bumpHallVersionOnMuseum` sube `layoutVersion`.

Contexto `museumTrusted` (`MUSEUM_TRUSTED`): saltea la validación. Solo lo usa `removeAreaDoors`. Contexto `museumSave`: no sube la versión (la acción del editor hace su compare-and-swap).

Tests: `tests/int/museum-field.int.spec.ts` (AC-mg-17, R-18, R-33, seed) y `tests/int/museum-area-delete.int.spec.ts` (AC-mg-16).

## Cómo depurar

- **"¿Por qué este museo no es válido?"** `validateMuseum(g, ctx)` devuelve `{ code, level, ref, message }`. El `ref` dice la pieza. Si solo hay `MG-01`, el resto no se evaluó.
- **Un choque raro (MG-06):** `footprints(g)` da los polígonos por piso; `penetration(p, q)` dice cuánto se meten (> 1 es choque).
- **Una puerta que "no entra" (MG-08):** `resolveWall(g, at)` da el largo de la pared y el centro; el alto sale de `doorSize` (proporción del dibujo; sin dibujo, 2).
- **"El siguiente campo es inválido: Museo 3D":** el detalle está en `data.errors[0].message` del 400 (regla y pieza). En el log: `[museum] invalid errors=N`.
- **El museo de ejemplo:** `demoMuseum()` es válido sin avisos. Sirve para probar el visor y el editor sin base de datos.

## Trampas encontradas

- **Coordenadas en la grilla:** `x`/`z` múltiplos de 100. En los tests, un valor fuera de la grilla dispara MG-01 y tapa la regla que se quería probar.
- **El grafo es inmutable:** `indexOf`, `edgePath` y `railOf` cachean por objeto. Si se modifica un grafo en el lugar (en vez de armar uno nuevo), los cálculos quedan viejos. El editor arma uno nuevo por cambio; los tests usan `demoMuseum()` (copia).
- **Sentido de los cuadriláteros:** `geometry.ts` los da en sentido antihorario visto desde su normal (lo que espera three.js). `push` lo corrige solo si hace falta.
- **Tests de integración y `hall.museum`:** `resetContent` lo vacía. Sin eso apuntaría a áreas con ids reiniciados.
- **Un área borrada por SQL** (sin hooks) deja una puerta colgada: el museo se sigue leyendo, pero el próximo cambio del museo no se guarda hasta quitarla.
- **Escaleras que bajan:** el extremo bajo puede ser `a` o `b`; la geometría (`stairs`) usa siempre el de menor piso para el dintel y los escalones.
