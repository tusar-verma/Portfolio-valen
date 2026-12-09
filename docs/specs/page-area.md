# Spec: sala de un área (`/area/[slug]`)

> Tarea(s): P2.T1, P2.T4, P2.T6 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: D-03, D-04, D-05, D-13, D-14, D-16, D-17, D-18, A-07', A-11, A-25, A-31, A-43, A-45, R-03, R-07, R-10, R-12, R-14, R-16, R-17, V-07, V-08
> Compartido: `docs/specs/public-shared.md`

## Comportamiento

**Escritorio.** Arriba, el nombre del área (título grande, `--font-display`) y su `intro` si tiene. Debajo, la sala crece hacia abajo con scroll vertical: el fondo del área (V-08) y la **grilla de estantes** (24 columnas, A-31). Cada estante muestra su obra o su serie apoyada sobre el estante dibujado (V-07), con su cartela de texto al lado o debajo. Todo lo clickeable tiene pista (D-04):

- Estante de obra → `/obra/[slug]`.
- Estante de serie: cada obra → `/obra/[slug]?serie=[slug]`; el título de la serie → `/serie/[slug]?desde=[slug-area]`; si hay más obras que `maxVisible`, "ver toda la serie (N)" (D-14).

**Celular (< 768 px).** Una columna en orden de lectura (D-03): estante → su texto → siguiente estante. Las obras de un estante de serie **se desplazan de costado dentro del estante** (el estante conserva su aspecto, con un tope de 2,5:1 para que un estante ancho no quede como una tira finita — ajuste del 2026-12-05).

**Sala sin estantes visibles:** cartela "Esta sala todavía está vacía" y link a la sala principal.

`MuseumNav`: "← Sala principal".

## Datos

`getArea(slug)` → `loadArea` en `src/server/queries/area.ts`, en lote (`public-shared.md`):

1. Área por `slug` (`depth: 2`): `id`, `name`, `slug`, `status`, `intro`, `background` (modo, capas, estados), `defaultShelfType` (`shelfParts`, `states`).
2. Estantes `where area = id`, `depth: 0`: `kind`, `work`, `series`, `grid`, `maxVisible`, `shelfType`, `items`, `text`.
3. Series de los estantes (`id in`): `title`, `slug`, `status`, `works` (ids en orden), `shortDescription`.
4. Obras (`id in`, las de estantes de obra + las de esas series), `depth: 1`: `title`, `slug`, `status`, `area`, `shortDescription`, `date.year`, `images` (media con `sizes`, `alt`, `width`, `height`; solo la primera tras `sortGallery`).
5. Tipos de estante (`shelfType` de cada estante) en lote.

## Reglas aplicadas

- R-14/R-16: área no `active` → 404. Estante de obra cuya obra no es visible (borrador, archivada) → no se dibuja.
- R-16: estante de serie con la serie no `published` → no se dibuja.
- R-12: dentro de la serie, obras archivadas o en borrador se ocultan (`visibleWorksOfSeries`), sin perder su lugar en el orden.
- R-17 / R-08: una obra de un área deshabilitada dentro de una serie **se muestra** y su link funciona (su detalle no da 404).
- A-11: las obras de un estante de serie salen de `series.works`; `items` solo aporta `scale`/`offset` y el orden del estante (un item ajeno se ignora; una obra sin item usa escala 1, offset 0).
- D-18 (2026-12-08; precisado 2026-12-09): cada obra mide `scale × 2,8` filas de alto (`--row-unit`) **con su marco por código adentro** (0,2 filas por lado, proporcional), con el ancho de su imagen; **no depende del tamaño del estante**. Se apoya en la línea del estante y, si es más alta, sobresale hacia arriba (no se recorta). En celular la unidad es el alto de la celda del estante / sus filas (misma proporción obra/estante).
- D-14: `applyMaxVisible` sobre las visibles; "ver toda la serie (N)" con N = total visible.
- D-03: orden del DOM = `readingOrder(shelves)`.
- Tipo de estante: `shelf.shelfType` → `area.defaultShelfType` → tabla por código.
- Texto: `mode = auto` → `shortDescription` (de la obra o la serie); `custom` → richText; vacío → sin cartela.
- A-25: `alt` = `media.alt` → título de la obra.
- D-14 (precisado 2026-12-08): las obras de un estante de serie van en el **orden del estante** (`items`); las nuevas de la serie, al final (AC-dom-13).
- D-16 (2026-12-08): filas de alto fijo; la cartela es un descriptor corto y, si no entra, se corta con "…" en su último renglón entero (`2h − 1` renglones de media fila, relleno intacto; `edit-mode.md`).
- D-18 (precisado 2026-12-08): un estante nunca es más angosto que su obra más ancha, y su dibujo mide exactamente su celda.
- D-17 (reescrita por D-18): si las obras de un estante de serie no entran a lo ancho → carrusel (`shelf-carousel.md`, P3.T7).

## Caché

Etiquetas: `area:{id}`, `areas` (búsqueda por slug), `series:{id}` de cada serie dibujada, `work:{id}` de cada obra dibujada, `visual:{id}` (fondo, tipos de estante), `media:{id}` (compactadas a ≤ 128). Componente de página cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag`, ver `public-shared.md`). Cubre: mover/borrar estantes (`area:{id}`), editar una obra de otra área dentro de una serie (`work:{id}`), cambiar el orden de una serie (`series:{id}`), desactivar el área (`area:{id}`).

## 404

- No existe un área con ese `slug`, o no está `active` (mismo 404, sin distinguir).
- `generateStaticParams`: slugs de áreas activas (al menos uno; si no hay, `__vacio__` → 404).

## Metadata

- `title`: nombre del área. `description`: texto plano de `intro` (160 caracteres) o `site.seo.description`.
- OG: imagen principal de la primera obra en orden de lectura, contenida en 1200×630; si no hay, tarjeta con el nombre.

## Rendimiento

- **Presupuesto: < 1,5 MB transferidos en la primera carga** (HTML + CSS + JS + imágenes + fuentes), medido **en CI** con los placeholders del seed (12 estantes, 2 de serie) a 1280×800 y a 390×844. El peso real de los dibujos queda a cargo del aviso del admin. Las animaciones fuera del viewport cargan de forma diferida (`lazy`).
- Imágenes con `sizes` según el ancho propio de la obra (D-18: `escala × 2,8` filas × proporción de la imagen / 32 del ancho de la sala; en celular, respecto del estante ampliado), de `thumb`/`shelf`; nunca `detail` en la sala.
- `priority` solo en los estantes que caen en el primer viewport (los primeros en orden de lectura con `y` < 16 filas); el resto `lazy`.
- Sin JS propio de la sala salvo el parallax del fondo `layers` (opcional).

## Criterios de aceptación

| ID         | Criterio                                                                                                                                                  | Test                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| AC-area-01 | R-16: `loadArea` de un área `disabled` o `archived` devuelve `null` para el visitante; con editor devuelve el área con su `status`                        | `tests/int/queries-area.int.spec.ts`                     |
| AC-area-02 | R-16: un estante de obra en borrador o archivada no se devuelve; uno de serie no publicada tampoco                                                        | `tests/int/queries-area.int.spec.ts`                     |
| AC-area-03 | R-12: en un estante de serie, una obra archivada se oculta y las demás conservan su orden                                                                 | `tests/int/queries-area.int.spec.ts`                     |
| AC-area-04 | R-17: una obra de un área deshabilitada dentro de una serie publicada se devuelve con su slug                                                             | `tests/int/queries-area.int.spec.ts`                     |
| AC-area-05 | D-14: con `maxVisible = 3` y 5 obras visibles, se dibujan 3 y el link "ver toda la serie (5)" apunta a `/serie/{slug}`                                    | `src/components/museum/SeriesShelf/SeriesShelf.test.tsx` |
| AC-area-06 | A-11 / D-18: `scale` fija el alto propio de la obra (`scale × 2,8` filas, marco incluido) y `offset` la corre (% de su caja); una obra sin item usa 1 y 0 | `src/components/museum/ShelfFrame/ShelfFrame.test.tsx`   |
| AC-area-07 | Etiquetas: `area:{id}`, `areas`, `series:{id}` y `work:{id}` de lo dibujado, `visual:`/`media:`; nunca más de 128                                         | `src/lib/page-tags.test.ts`                              |
| AC-area-08 | E2E: `/area/{slug-deshabilitada}` y `/area/no-existe` dan 404 con la página del tema                                                                      | `tests/e2e/visibility.e2e.spec.ts`                       |
| AC-area-09 | D-03: a 390×844 hay una sola columna y el orden visual es estante → texto → siguiente, igual al orden de lectura de escritorio                            | `tests/e2e/mobile.e2e.spec.ts`                           |
| AC-area-10 | A-07': en escritorio, la posición en pantalla de cada estante coincide con su `grid` (24 columnas)                                                        | `tests/e2e/area.e2e.spec.ts`                             |
| AC-area-11 | Presupuesto: la primera carga de la sala de prueba transfiere < 1,5 MB en escritorio y en celular                                                         | `tests/e2e/budget.e2e.spec.ts`                           |
| AC-area-12 | E2E: mover un estante en el admin (cambiar su `grid`) → la sala lo muestra en la posición nueva en la visita siguiente                                    | `tests/e2e/visibility.e2e.spec.ts`                       |
| AC-area-13 | Una animación fuera del viewport no se descarga hasta acercarse (`lazy`); el presupuesto se mide en CI con los placeholders del seed                      | `tests/e2e/budget.e2e.spec.ts`                           |
| AC-area-14 | El título de un estante de serie y "ver toda la serie (N)" enlazan a `/serie/{slug}?desde={slug-area}`                                                    | `src/components/museum/SeriesShelf/SeriesShelf.test.tsx` |
| AC-area-15 | A 390×844, las obras de un estante de serie que no entran (D-18) se desplazan de costado dentro del estante y la página no tiene scroll horizontal        | `tests/e2e/mobile.e2e.spec.ts`                           |

## Fuera de alcance

- Modo edición, "+ acá", arrastrar estantes (Fase 3). Bichito (Fase 5).
- Paginación o carga infinita de la sala (crece sin límite; si hace falta, se mide después).

## Decisiones del dueño

1. **Presupuesto de 1,5 MB:** se mide **en CI** con los placeholders del seed; el peso real de los dibujos queda a cargo del aviso del admin. Las animaciones fuera del viewport cargan de forma diferida.
2. **Estante de serie en celular:** las obras se desplazan de costado dentro del estante (el estante conserva su aspecto, con un tope de 2,5:1 para que un estante ancho no quede como una tira finita — ajuste del 2026-12-05).
3. **Enlaces a la serie:** llevan `?desde=<area-slug>` para que "← volver" regrese a esta sala.
4. **Caché:** Cache Components a nivel de página (`public-shared.md`).
