# Implementación: dominio puro (`src/domain/`)

> Spec: `docs/specs/domain-rules.md` · Tareas: P1.T1, P1.T2

## El patrón "dominio puro"

Cada regla del museo vive en **dos lugares**:

1. `src/domain/`: funciones **puras**. Reciben datos simples y devuelven una decisión o lanzan `DomainError`. No importan Payload, ni React, ni Next, ni tocan la base.
2. `src/hooks/` y `src/access/`: leen de la base lo que falta (siempre con `req`), traducen los documentos de Payload a las formas de `types.ts` y llaman al dominio.

Por qué así:

- **Se testea sin base ni servidor.** `pnpm test:unit` corre todo el dominio en segundos.
- **Cobertura 100 %** es un objetivo realista (`vitest.config.mts` mide `src/domain/**` y `src/lib/**`, menos `types.ts`).
- **Un solo lugar por regla.** El admin, el modo edición (Fase 3) y los scripts llaman a la misma función.
- Los hooks quedan finos: armar datos, llamar, traducir el error.

Convención para leer: las funciones `assert*` lanzan; las `plan*` devuelven "qué hay que hacer" y **no ejecutan** nada; las `validate*` combinan varios `assert*`.

## Los tipos (`types.ts`)

Solo tipos, sin código. Son las "formas mínimas" que los hooks arman antes de llamar:

| Tipo                              | Qué es                                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `Id`                              | `number` (Postgres con Payload usa enteros)                                             |
| `AreaRef`, `WorkRef`, `SeriesRef` | `{ id, status, … }`; `WorkRef` lleva `area`, `SeriesRef` lleva `works` (en orden, R-07) |
| `ShelfRef`                        | `{ id?, area, kind, work?, series?, grid }`                                             |
| `ShelfItem`                       | `{ work, scale, offsetX, offsetY }` (A-11)                                              |
| `GridRect`                        | `{ x, y, w, h }` en unidades de grilla (A-31)                                           |
| `WorkImage`                       | `{ media, role }`                                                                       |

## `errors.ts`

- `DomainError(code, message, details?)`: `code` estable para tests y logs, `message` en español para mostrar, `details` con datos de contexto.
- `isDomainError(e)`: type guard.
- `DomainErrorCode`: `R-02_VIOLATION`, `R-03_…`, `R-04_…`, `R-05_…`, `R-06_…`, `R-13_…`, `R-15_…`, `R-18_VIOLATION`, `GRID_OUT_OF_BOUNDS`, `GRID_OVERLAP`, `WORK_PUBLISH_NO_IMAGES`, `SERIES_PUBLISH_EMPTY`, `MEDIA_IN_USE`.
- Solo hay códigos que alguien lanza. `CONFLICT` (P3.T5) lo devuelve `saveAreaLayout` cuando `layoutVersion` ya no es la esperada (A-44', [`layout-save.md`](layout-save.md)).

## `shelves.ts`: validar un estante

| Función                                                   | Qué hace                                                                                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `validateShelfContent(shelf)`                             | R-02: `kind=work` exige `work` y prohíbe `series`. R-05: `kind=series` exige `series` y prohíbe `work`                                      |
| `validateShelfArea(shelf, work)`                          | R-03: el estante de obra vive en `work.area`. Las series van en cualquier área                                                              |
| `validateUniqueness(shelf, existing)`                     | R-04: una obra, un estante. R-06: una serie, un estante por área. Ignora al propio estante (por `id`)                                       |
| `validateShelf({ shelf, work, existing, checkOverlap? })` | Corre las tres + `assertWithinBounds` + (si `checkOverlap`, por defecto `true`) `assertNoOverlap` solo contra estantes **de la misma área** |

Decisión: `checkOverlap: false` existe para `saveAreaLayout` (Fase 3), que valida el layout completo antes y le avisa al hook con `context.layoutValidated`.

## `series.ts`

| Función                               | Qué hace                                                                                                                                                                                                                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visibleWorksOfSeries(series, works)` | Ids de obras `published`, en el orden de la serie. Omite ids desconocidos. R-12: las archivadas/borrador se ocultan pero siguen en `series.works`. R-17: el estado del **área** no cuenta                                                                                                      |
| `reconcileItems(workIds, items)`      | A-11: un item por id recibido (las obras de la serie o la del estante, **no** decide visibilidad); conserva `scale`/`offset`. **Orden (2026-12-08, AC-dom-13):** el del estante; las obras nuevas van al final en orden de serie (escala 1, offset 0); se descartan las ajenas y los repetidos |
| `applyMaxVisible(items, maxVisible?)` | D-14: las primeras N. Devuelve `{ shown, total, hasMore }`                                                                                                                                                                                                                                     |
| `assertCanPublishSeries({ works })`   | Publicar exige ≥1 obra (`SERIES_PUBLISH_EMPTY`)                                                                                                                                                                                                                                                |

Decisión: **`maxVisible` `null`/`undefined`/`0`/negativo = sin límite**; un valor fraccionario se redondea hacia abajo. Por eso el campo del admin tiene `min: 0` y vacío o 0 significan "todas".

## `visibility.ts`: qué ve un visitante

| Función                                       | Qué hace                                                                                                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isAreaVisible(area)`                         | R-16: solo `active`                                                                                                                                                              |
| `isSeriesVisible(series)`                     | R-16: solo `published`                                                                                                                                                           |
| `worksInPublishedSeries(series[])`            | Ids únicos de obras que están en alguna serie publicada. **Esta sí la usa `src/access/visibility.ts`**                                                                           |
| `isWorkVisible({ work, area, seriesOfWork })` | `{ visible, linkToArea }`. Borrador/archivada: nunca. Área activa: visible con link. Área no activa: visible solo si está en una serie publicada (R-17) y **sin** link a la sala |

## `lifecycle.ts`: estados y borrados

| Función                                                                           | Qué hace                                                                                                                                              |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEFAULT_AREA_STATUS` (`disabled`, F-10), `DEFAULT_CONTENT_STATUS` (`draft`)      | Los defaults que usan las colecciones                                                                                                                 |
| `assertCanPublishWork({ images })`                                                | Publicar exige ≥1 imagen (`WORK_PUBLISH_NO_IMAGES`)                                                                                                   |
| `planWorkStatusChange({ from, to, images })`                                      | Todas las transiciones valen. Si `to === published` exige imágenes. `{ deleteOwnShelf: true }` solo al **archivar** (R-12). Restaurar no crea estante |
| `planAreaChange({ previousArea, nextArea, hasOwnShelf })`                         | A-14: borra el estante propio si cambió el área                                                                                                       |
| `planHardDeleteWork({ workId, seriesContaining, workMedia, mediaUsedElsewhere })` | R-13: saca la obra de sus series y lista solo los medios huérfanos                                                                                    |
| `assertTitleConfirmation(title, typed)`                                           | R-13: hay que tipear el título (se hace `trim`)                                                                                                       |
| `planHardDeleteArea({ areaId, worksInArea, shelvesInArea })`                      | R-15: falla si hay obras (de cualquier estado); si no, lista los estantes a borrar                                                                    |
| `unplacedWorks({ works, shelvedWorkIds })`                                        | R-11: obras `published` sin estante propio                                                                                                            |

Decisión: restaurar una obra la deja `published` **sin estante**. Aparece en "sin ubicar".

`planHardDeleteWork`, `assertTitleConfirmation` y `planHardDeleteArea` **todavía no tienen consumidor**: los usa la zona de peligro (Fase 6, P6.T2). Hoy `works` y `areas` tienen `delete: nobody`.

## `usage.ts`

| Función                                        | Qué hace                                                        |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `Usage`                                        | `{ kind, id?, label, field }`: un lugar donde se usa algo       |
| `assertVisualObjectRemovable(id, usages)`      | R-18: con usos, lanza `R-18_VIOLATION` y el mensaje lista dónde |
| `assertMediaRemovable(id, usages)`             | Con usos, lanza `MEDIA_IN_USE` (extiende R-18, `AC-dom-52`)     |
| `orphanedMedia({ candidates, usedElsewhere })` | R-13: candidatos que nadie más usa (sin duplicados)             |

Las consultas que **arman** la lista de usos están en `src/server/queries/usages.ts` (usan Payload); acá solo la decisión.

## `slug.ts` (A-12)

- `slugify(title)`: minúsculas, sin tildes (NFD), todo no alfanumérico → `-`. Vacío → `sin-titulo`. `slugify('Árbol de Ñandú')` = `arbol-de-nandu`.
- `uniqueSlug(base, taken)`: `base`, o `base-2`, `base-3`… si está tomado.

## `grid.ts` (A-31, A-30, D-03)

Grilla de **24 columnas** (`GRID_COLUMNS`).

**Estante + cartela (AC-dom-09, ajuste 2026-12-05).** El lugar que ocupa un estante es su `grid` **más** la celda de su cartela (`textRect`: `left`/`right`/`below`, o `freeGrid` si es `free`). `assertNoOverlap` compara en este orden y informa el primer choque, con un mensaje que nombra al otro estante: estante↔estante ("El estante se pisa con el estante «X»."), estante propio↔cartela ajena ("El estante pisa el texto del estante «X»."), cartela propia↔estante ajeno ("El texto de este estante pisa al estante «X»."), cartela↔cartela. Todos son `GRID_OVERLAP`. `PlacedRect` / `ShelfRef` traen `text?: TextSpec | null` (**`null` = la cartela no se dibuja y no ocupa nada**) y `label?`. **Dentro de las 24 columnas:** `textRect` ya recorta el ancho a lo que queda a cada lado (sin lugar, cae a `below`), así que la cartela propia nunca sale de la grilla y no hace falta un error aparte (decisión propia).

| Función                                         | Qué hace                                                                                                                                                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assertWithinBounds(rect)`                      | enteros, `x,y ≥ 0`, `w,h ≥ 1`, `x + w ≤ 24` → si no, `GRID_OUT_OF_BOUNDS`                                                                                                                                                    |
| `overlaps(a, b)`                                | tocarse en el borde **no** cuenta como pisarse                                                                                                                                                                               |
| `assertNoOverlap(rect, others, selfId?, text?)` | `GRID_OVERLAP`; `selfId` evita compararse con uno mismo. Mira estante+cartela de cada lado (AC-dom-09)                                                                                                                       |
| `occupiedRects(grid, text?)`                    | `{ shelf, text }`: la grilla y la celda de la cartela (`textRect`), o `null` si no hay cartela                                                                                                                               |
| `readingOrder(items)`                           | orden por `y` y luego `x` (copia, no muta)                                                                                                                                                                                   |
| `findFreeSpot(occupied, size, fromY?, text?)`   | primer hueco libre, filas de arriba abajo, `x` de izquierda a derecha, **desde la fila `fromY`** (la visible en el editor; AC-flow-19). Con `text`, la cartela del estante nuevo también tiene que caber. Siempre existe uno |
| `occupiedCells(placed)`                         | grillas + cartelas dibujadas de una sala, aplanadas: lo que se le pasa a `findFreeSpot` (P4.T2)                                                                                                                              |
| `assertLayoutValid(items)`                      | límites + ningún par que se pise (con sus cartelas); para `saveAreaLayout`                                                                                                                                                   |

## `gallery.ts` y `navigation.ts`

- `sortGallery(images)` (D-13): `principal → detalle → proceso → ambiente`; dentro de cada rol conserva el orden manual (sort estable).
- `seriesNeighbors({ seriesWorks, current })` y `neighborsFromSeries(series, works, current)` (D-12): `{ prev, next }`, sin dar la vuelta; sin serie, serie no visible o obra fuera de la lista = sin flechas; salta obras no visibles.

## `work-size.ts` (D-18, P3.T4)

El tamaño de una obra no depende de su estante: alto = `scale × WORK_BASE_ROWS` (2,8, marco incluido; derivado del área de un estante de 4 filas con tabla por código, D-18 2026-12-09) filas de `--row-unit` (ancho de la sala / 32, `ROW_UNIT_DIVISOR`, igual que `--row-unit-divisor` de `tokens.css`); el ancho sale de la proporción de la imagen. Escala por defecto 1 = 2,8 filas (antes 3,25 sin el marco). El marco por código en el estante es 0,2 filas por lado (`FRAME_ROWS`), adentro de la caja. Sin migración: `items.scale` conserva su rango 0,2–3.

| Función                                     | Qué hace                                                                                                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workRows(scale)`                           | Filas de alto de la obra                                                                                                                                                                                  |
| `clampScale`, `stepScale`, `clampOffset`    | Límites 0,2–3 (paso 0,05); corrimiento redondeado a 0,01 con ±10 000 de red de seguridad (el límite real es el área, `work-placement.ts`); `NaN` → valor por defecto                                      |
| `overhangRows({ scale, offsetY }, rows)`    | Cuánto sobresale la obra por arriba del estante (el carrusel de P3.T7 lo usa para `--row-headroom`)                                                                                                       |
| `sinkRows({ scale, offsetY })`              | Cuánto baja la obra por debajo de la línea de apoyo (`--row-footroom` del carrusel)                                                                                                                       |
| `availableRows(shelfRows, supportLineY)`    | Filas entre la línea de apoyo y el borde de arriba del estante (el `availableRows` de `overhangRows`)                                                                                                     |     |
| `workImageSizes(rows, aspect, grid)`        | Atributo `sizes` de la imagen según su alto en filas (escritorio y celular con el tope de 2,5)                                                                                                            |
| `findOverlaps(box, others, tolerance)`      | Choques de cajas (aviso "obra encimada", AC-dom-67)                                                                                                                                                       |
| `workColumns(scale, aspect)`                | Ancho de la obra en columnas, marco incluido (`((filas − 0,4) × proporción + 0,4) × 24/32`)                                                                                                               |
| `minShelfColumns(works)`, `assertShelfFits` | Ancho mínimo del estante: la obra más ancha, para arriba (`SHELF_TOO_NARROW`, AC-dom-68)                                                                                                                  |
| `defaultShelfSize(target)`                  | Estante nuevo (P4.T2, AC-flow-20, decisión 3 de `content-flows.md`): 6 × 4 para una obra (o el mínimo de D-18 con escala 1 y la proporción de su imagen), 12 × 4 para una serie; nunca más de 24 columnas |

## `layout-diff.ts` y `history.ts` (Fase 3, escritos ahora porque son puros)

- `layoutDiff(saved, edited)` → `{ create, update, remove }` comparando `grid` y `extra` en profundidad.
- `createHistory`, `push`, `undo`, `redo`, `canUndo`, `canRedo`, `present`: historial inmutable con límite (default 100).

## Dónde se aplica cada regla

| ID               | Dónde (archivo:función)                                                                | Test                                     |
| ---------------- | -------------------------------------------------------------------------------------- | ---------------------------------------- |
| R-02, R-05       | `shelves.ts:validateShelfContent`                                                      | `shelves.test.ts`                        |
| R-03             | `shelves.ts:validateShelfArea`                                                         | `shelves.test.ts`                        |
| R-04, R-06       | `shelves.ts:validateUniqueness`                                                        | `shelves.test.ts`                        |
| R-07             | orden de `SeriesRef.works`; `series.ts:visibleWorksOfSeries`                           | `series.test.ts`                         |
| R-11             | `lifecycle.ts:unplacedWorks`                                                           | `lifecycle.test.ts`                      |
| R-12             | `lifecycle.ts:planWorkStatusChange`, `series.ts:visibleWorksOfSeries`                  | `lifecycle.test.ts`, `series.test.ts`    |
| R-13             | `lifecycle.ts:planHardDeleteWork`, `assertTitleConfirmation`, `usage.ts:orphanedMedia` | `lifecycle.test.ts`, `usage.test.ts`     |
| R-15             | `lifecycle.ts:planHardDeleteArea`                                                      | `lifecycle.test.ts`                      |
| R-16, R-17       | `visibility.ts`                                                                        | `visibility.test.ts`                     |
| R-18             | `usage.ts:assertVisualObjectRemovable`                                                 | `usage.test.ts`                          |
| A-11             | `series.ts:reconcileItems`                                                             | `series.test.ts`                         |
| A-12             | `slug.ts`                                                                              | `slug.test.ts`                           |
| A-14             | `lifecycle.ts:planAreaChange`                                                          | `lifecycle.test.ts`                      |
| A-31, A-30, D-03 | `grid.ts`                                                                              | `grid.test.ts`                           |
| A-42             | `layout-diff.ts`, `history.ts`                                                         | `layout-diff.test.ts`, `history.test.ts` |
| D-12             | `navigation.ts`                                                                        | `navigation.test.ts`                     |
| D-13             | `gallery.ts`                                                                           | `gallery.test.ts`                        |
| D-14             | `series.ts:applyMaxVisible`                                                            | `series.test.ts`                         |

R-01, R-08, R-09, R-10 no tienen función de dominio: R-08/R-09/R-10 son "no restricciones" (se prueban en integración) y R-01 la garantizan los flujos de creación de la Fase 4 (A-13). R-14 (estados del área) es el enum + default en `Areas.ts`.

## Cómo depurar

- Todo error de dominio llega al admin como 400 con mensaje en español; el `code` queda en `data.code` y en el log `[domain-error] code=R-03_VIOLATION`. Ver [`hooks-and-access.md`](hooks-and-access.md#domainerror-al-admin).
- Para cambiar una regla: primero el test en `src/domain/<módulo>.test.ts` (rojo), después la función, después revisá el hook que la llama.

## Trampas encontradas

- `applyMaxVisible` con `0` **no** oculta todo: significa sin límite.
- `uniqueSlug` no sabe de la base: el campo `slug` (`src/fields/slug.ts`) le pasa los slugs ya existentes.
- `findFreeSpot` valida el ancho pedido con `assertWithinBounds`: un ancho 0 o > 24 lanza `GRID_OUT_OF_BOUNDS`.
- El único código excluido de cobertura (`c8 ignore`) es el `return` final de `findFreeSpot`, inalcanzable.
