# Spec: reglas del dominio

> Tarea(s): P1.T1, P1.T2, P1.T4, P1.T5 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: R-01…R-18, D-12, D-13, D-14, A-11, A-12, A-13, A-14, A-31, A-44'

## Comportamiento

Las reglas de `docs/design.md` §4 se cumplen **en el servidor**, sin importar desde dónde llegue el cambio: admin de Payload, modo edición (Fase 3+) o scripts. Cada regla vive en dos lugares:

1. **`src/domain/`**: funciones puras (sin Payload ni React) que reciben datos y devuelven una decisión o lanzan `DomainError('<ID>_VIOLATION', detalles)`. Se prueban con tests unitarios, con 100 % de cobertura.
2. **Hooks / access de Payload** (`src/hooks/`, `src/access/`): leen lo que falta de la base (siempre pasando `req`) y llaman al dominio. Se prueban con tests de integración contra `pg-test`.

Un error de dominio llega al admin como un mensaje en español, no como un error 500.

## Módulos de `src/domain/`

| Archivo          | Qué resuelve                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `errors.ts`      | `DomainError` con `code` (`R-03_VIOLATION`…), `details` y mensaje en español para mostrar                                     |
| `shelves.ts`     | Validar un estante: kind↔contenido (R-02, R-05), área de la obra (R-03), unicidad (R-04, R-06)                                |
| `series.ts`      | Obras visibles de una serie, `reconcileItems` (A-11), `maxVisible` (D-14), publicar exige ≥1 obra                             |
| `visibility.ts`  | ¿Se ve esta obra, serie o área para un visitante? (R-12, R-16, R-17)                                                          |
| `lifecycle.ts`   | Transiciones de estado: publicar (≥1 imagen), archivar y restaurar (R-12), cambio de área (A-14), borrados (R-13, R-15)       |
| `usage.ts`       | Dónde se usa un medio u objeto visual; qué medios quedan huérfanos (R-13, R-18)                                               |
| `gallery.ts`     | Orden de imágenes por rol y luego manual (D-13)                                                                               |
| `navigation.ts`  | Anterior/siguiente dentro de una serie (D-12)                                                                                 |
| `slug.ts`        | Slug desde el título, en español (acentos, ñ) y único con sufijo (A-12)                                                       |
| `grid.ts`        | Rectángulos en una grilla de 24 columnas: dentro de los límites, sin superposición, orden de lectura (D-03), hueco libre      |
| `layout-diff.ts` | Diferencia entre el layout guardado y el editado: crear, mover, borrar (la usa `saveAreaLayout`, Fase 3)                      |
| `history.ts`     | Pila de deshacer/rehacer, pura (A-42, Fase 3)                                                                                 |
| `work-size.ts`   | Tamaño propio de una obra en la sala (D-18): filas de alto, escala y corrimiento válidos, `sizes`, choques de cajas dibujadas |

`layout-diff` e `history` se escriben en la Fase 1 porque son puros y no dependen de nada; la UI que los usa llega en la Fase 3.

## Decisiones que esta spec agrega o precisa

Marcadas **(propuesta)** para que el dueño las confirme:

- **Restaurar** una obra archivada la deja `published` **sin estante**. Aparece en "sin ubicar" (R-11) y vuelve a verse en sus series. Restaurar no crea estantes solo.
- **Archivar** borra su estante individual **en la misma transacción** (R-12). Los estantes de serie no se tocan: la serie oculta la obra al renderizar.
- **Series y estantes:** una serie en `draft` o `archived` conserva sus estantes, pero no se ven en público (R-16). Borrar una serie borra sus estantes; las obras no se tocan.
- **Medios en uso (propuesta, extiende R-18):** borrar un medio que usa una obra u objeto visual queda bloqueado y se lista dónde se usa. Así no quedan obras con imágenes rotas.
- **Superposición en la grilla:** nunca se guardan dos estantes pisados en la misma sala.
  - Al guardar un estante suelto (admin, Fase 1), el hook valida límites (x+w ≤ 24, w y h ≥ 1) **y** que no se pise con otro estante de su área.
  - `saveAreaLayout` (Fase 3) mueve varios estantes a la vez y en el medio puede haber superposiciones transitorias: valida el layout **completo** antes de escribir y les pasa `context.layoutValidated` a los hooks para que no repitan el chequeo uno por uno.
- **Visibilidad para visitantes** se aplica en el `access.read` de Payload, no solo en la capa de consultas. Así la API REST (`/api/works`) tampoco deja ver contenido oculto, y la Fase 2 consulta con `overrideAccess: false`.
- **El admin ve todo** y, en el sitio, puede alternar con **"Ver como visitante"** (A-41, Fase 3) para ver exactamente lo que ve el público mientras diseña.

## Criterios de aceptación

Tests de dominio en `src/domain/<módulo>.test.ts`; de integración en `tests/int/<colección>.int.spec.ts`.

### Estantes

| ID        | Criterio                                                                                                                                                                                                                                                                                                                                                                                                                                  | Test                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| AC-dom-01 | R-02: un estante `kind=work` sin `work`, o con `series`, se rechaza                                                                                                                                                                                                                                                                                                                                                                       | `shelves.test.ts`, `shelves.int.spec.ts`                 |
| AC-dom-02 | R-03: un estante de obra en un área distinta de `work.area` se rechaza con `R-03_VIOLATION`                                                                                                                                                                                                                                                                                                                                               | `shelves.test.ts`, `shelves.int.spec.ts`                 |
| AC-dom-03 | R-04: un segundo estante de la misma obra se rechaza (dominio + índice único)                                                                                                                                                                                                                                                                                                                                                             | `shelves.test.ts`, `shelves.int.spec.ts`                 |
| AC-dom-04 | R-05: un estante `kind=series` sin `series`, o con `work`, se rechaza; con serie, se acepta en cualquier área                                                                                                                                                                                                                                                                                                                             | `shelves.test.ts`, `shelves.int.spec.ts`                 |
| AC-dom-05 | R-06: dos estantes de la misma serie en la misma área se rechazan; en áreas distintas se aceptan                                                                                                                                                                                                                                                                                                                                          | `shelves.test.ts`, `shelves.int.spec.ts`                 |
| AC-dom-06 | La base rechaza un estante con kind y FK incoherentes aunque se saltee el hook (`CHECK`, A-10')                                                                                                                                                                                                                                                                                                                                           | `shelves.int.spec.ts`                                    |
| AC-dom-07 | A-31: `grid` fuera de 24 columnas o con w/h < 1 se rechaza                                                                                                                                                                                                                                                                                                                                                                                | `grid.test.ts`, `shelves.int.spec.ts`                    |
| AC-dom-08 | A-31: un estante que se pisa con otro de su misma área se rechaza; en otra área se acepta                                                                                                                                                                                                                                                                                                                                                 | `grid.test.ts`, `shelves.int.spec.ts`                    |
| AC-dom-09 | A-31 (ajuste 2026-12-05): un estante ocupa su grilla **más** la celda de su cartela (`left`/`right`/`below` según `textRect`; `free` según `freeGrid`). No puede pisar a otro estante ni a la cartela de otro, ni su cartela puede pisar a otro estante o a otra cartela. Una cartela que no se dibuja (modo auto sin descripción corta, o custom vacío) no ocupa nada. La cartela se recorta a las 24 columnas (nunca sale de la grilla) | `grid.test.ts`, `shelves.test.ts`, `shelves.int.spec.ts` |

### Series

| ID        | Criterio                                                                                                                                                                                                                                                                                                                                                           | Test                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| AC-dom-10 | R-07: una obra en dos series aparece en el join `Work.series` de ambas, aunque sean más de 10 (`defaultLimit: 0`, ex S-2)                                                                                                                                                                                                                                          | `content-model.int.spec.ts`            |
| AC-dom-11 | R-08: una serie acepta obras de áreas distintas                                                                                                                                                                                                                                                                                                                    | `series.int.spec.ts`                   |
| AC-dom-12 | R-10: quitar una obra de una serie no cambia el estado de la obra ni sus otros estantes                                                                                                                                                                                                                                                                            | `series.int.spec.ts`                   |
| AC-dom-13 | A-11 / D-14 (cambiado 2026-12-08): `reconcileItems(miembros, items)` devuelve un item por miembro: primero los que ya tenían item, **en el orden de `items`** (el del estante); después los miembros sin item, en el orden recibido (el de la serie), con escala 1 y offset 0. Conserva escala/offset existentes y descarta los items de obras que no son miembros | `series.test.ts`                       |
| AC-dom-14 | D-14: con `maxVisible = N`, se muestran las N primeras obras visibles de `items` y `hasMore` indica cuántas hay en total                                                                                                                                                                                                                                           | `series.test.ts`                       |
| AC-dom-15 | Publicar una serie sin obras se rechaza                                                                                                                                                                                                                                                                                                                            | `series.test.ts`, `series.int.spec.ts` |
| AC-dom-16 | A-11 / D-14 (cambiado 2026-12-08): al guardar un estante de serie, `items` queda con un item por obra de `series.works`, **en el orden del estante** (el de `items` recibido) y las obras sin item al final en el orden de la serie; conserva escala/offset, agrega los que faltan con valores por defecto y descarta los ajenos                                   | `shelves.int.spec.ts`                  |
| AC-dom-17 | A-11: un estante de obra tiene a lo sumo un item, el de su propia obra                                                                                                                                                                                                                                                                                             | `shelves.int.spec.ts`                  |
| AC-dom-18 | A-11 / D-14 (cambiado 2026-12-08): al cambiar `series.works` se vuelven a reconciliar los `items` de todos los estantes de la serie: una obra agregada a la serie entra **al final** de cada estante; una quitada sale; **reordenar la serie no cambia el orden de los estantes**                                                                                  | `series.int.spec.ts`                   |

### Ciclo de vida

| ID        | Criterio                                                                                                                               | Test                                             |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| AC-dom-20 | Publicar una obra sin imágenes se rechaza                                                                                              | `lifecycle.test.ts`, `works.int.spec.ts`         |
| AC-dom-21 | R-09: una obra publicada solo dentro de una serie, sin estante, es válida                                                              | `works.int.spec.ts`                              |
| AC-dom-22 | R-11: borrar un estante deja la obra o la serie intacta y la obra aparece en la consulta "publicadas sin estante"                      | `shelves.int.spec.ts`                            |
| AC-dom-23 | R-12: archivar una obra borra su estante individual en la misma transacción y conserva sus membresías de serie                         | `lifecycle.test.ts`, `works.int.spec.ts`         |
| AC-dom-24 | R-12: restaurar deja la obra `published`, sin estante y de nuevo visible en sus series                                                 | `lifecycle.test.ts`, `works.int.spec.ts`         |
| AC-dom-25 | A-14: cambiar `Work.area` borra su estante individual en la misma transacción                                                          | `works.int.spec.ts`                              |
| AC-dom-26 | R-13: `planHardDeleteWork` devuelve las series a editar y solo los medios que nadie más usa                                            | `lifecycle.test.ts`, `usage.test.ts`             |
| AC-dom-27 | R-13 / A-41': el admin no puede borrar obras ni áreas (`access.delete` falso); el borrado definitivo llega con la zona de peligro (P6) | `content-model.int.spec.ts`                      |
| AC-dom-28 | R-14: un área nace `disabled` (F-10) y pasa libremente entre `active`, `disabled` y `archived`                                         | `lifecycle.test.ts`, `content-model.int.spec.ts` |
| AC-dom-29 | R-15: `planHardDeleteArea` falla si alguna obra (cualquier estado) es del área; si no, lista los estantes a borrar                     | `lifecycle.test.ts`                              |
| AC-dom-30 | Si un paso de un hook falla, nada se guarda (rollback de la transacción)                                                               | `works.int.spec.ts`                              |

### Visibilidad (visitante sin sesión)

| ID        | Criterio                                                                                                          | Test                                       |
| --------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| AC-dom-40 | R-16: una obra `draft` o `archived` no se puede leer                                                              | `visibility.test.ts`, `access.int.spec.ts` |
| AC-dom-41 | R-16: una obra publicada de un área `disabled`/`archived` que no está en ninguna serie publicada no se puede leer | `visibility.test.ts`, `access.int.spec.ts` |
| AC-dom-42 | R-17: la misma obra, si está en una serie publicada, sí se puede leer (sin link a su sala: `linkToArea = false`)  | `visibility.test.ts`, `access.int.spec.ts` |
| AC-dom-43 | R-16: un área no `active` no se puede leer; una serie no `published` tampoco                                      | `visibility.test.ts`, `access.int.spec.ts` |
| AC-dom-44 | R-12: dentro de una serie, las obras archivadas o en borrador se ocultan sin perder la membresía                  | `series.test.ts`                           |
| AC-dom-45 | Con sesión de admin se lee todo                                                                                   | `access.int.spec.ts`                       |
| AC-dom-46 | Sin sesión no se puede crear, editar ni borrar nada en ninguna colección ni global                                | `access.int.spec.ts`                       |

### Usos (R-18) y medios

| ID        | Criterio                                                                                               | Test                                          |
| --------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| AC-dom-50 | R-18: borrar un objeto visual usado por un área, estante o global se rechaza y el error lista los usos | `usage.test.ts`, `visual-objects.int.spec.ts` |
| AC-dom-51 | R-18: tampoco se puede archivar si está en uso (`status = archived`)                                   | `visual-objects.int.spec.ts`                  |
| AC-dom-52 | Borrar un medio usado por una obra u objeto visual se rechaza (propuesta)                              | `usage.test.ts`, `media.int.spec.ts`          |

### Detalle y utilidades

| ID        | Criterio                                                                                                                                                                                                                                                                                                                                                                                                                        | Test                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| AC-dom-60 | D-13: galería ordenada `principal → detalle → proceso → ambiente`, y dentro de cada rol por orden manual                                                                                                                                                                                                                                                                                                                        | `gallery.test.ts`                        |
| AC-dom-61 | D-12: anterior/siguiente según la serie de `?serie=`, saltando obras no visibles; sin serie no hay flechas                                                                                                                                                                                                                                                                                                                      | `navigation.test.ts`                     |
| AC-dom-62 | A-12: `slugify('Árbol de Ñandú')` = `arbol-de-nandu`; si existe, agrega `-2`, `-3`…                                                                                                                                                                                                                                                                                                                                             | `slug.test.ts`                           |
| AC-dom-63 | D-03: orden de lectura de los estantes: por `y`, luego por `x`                                                                                                                                                                                                                                                                                                                                                                  | `grid.test.ts`                           |
| AC-dom-64 | A-30: `findFreeSpot` devuelve el primer hueco libre de un tamaño dado                                                                                                                                                                                                                                                                                                                                                           | `grid.test.ts`                           |
| AC-dom-65 | A-42: `layoutDiff` produce crear/mover/borrar; `history` deshace y rehace hasta el límite                                                                                                                                                                                                                                                                                                                                       | `layout-diff.test.ts`, `history.test.ts` |
| AC-dom-66 | D-18: alto de una obra = `escala × 2,8` filas con el marco (`WORK_BASE_ROWS` = 4 × (1 − 0,3): el área de un estante de 4 filas con tabla por código; `--track-h` y `--art-frame` coinciden con el CSS), sin depender del estante; escala recortada a [0,2; 3] en pasos de 0,05 y corrimiento redondeado a 0,01 (±10 000 de red de seguridad; el límite real es AC-dom-69); lo que sobresale por encima del estante (`headroom`) | `work-size.test.ts`                      |
| AC-dom-68 | D-18: `workColumns(escala, proporción)` = ((filas − 2 × 0,2) × proporción + 2 × 0,2) × 24/32 (imagen + marco proporcional, `FRAME_ROWS`); `minShelfColumns(obras)` = la más ancha, redondeada para arriba, entre 1 y 24; `assertShelfFits` → `SHELF_TOO_NARROW`                                                                                                                                                                 | `work-size.test.ts`                      |
| AC-dom-67 | D-18: `findOverlaps(caja, otras)` devuelve las cajas dibujadas que pisa una obra (tocarse en el borde no cuenta)                                                                                                                                                                                                                                                                                                                | `work-size.test.ts`                      |
| AC-dom-69 | A-11 / D-18 (2026-12-09): `placementArea(caja, línea)` = la caja del estante hasta la línea de apoyo; `offsetRange(obra, área)` = los corrimientos (% de la obra, redondeados hacia adentro) que dejan cada píxel adentro; más alta que el área → apoyada (vertical 0), más ancha → centrada; `dropOffset`, `nudgeOffset` (paso en filas), `dragBounds` (px para Motion), `clampToRange`                                        | `work-placement.test.ts`                 |

### Cambio del 2026-12-08 (Fase 3, D-14)

El dueño decidió (`edit-mode.md`, decisión tomada 1) que en un estante de serie la artista **elige y ordena** las obras (D-14): el orden lo guarda `Shelf.items`, no la serie. Antes, `reconcileItems` y el hook `reconcileShelfItems` reescribían `items` en el orden de la serie, y eso impedía cumplir D-14. Cambian AC-dom-13, AC-dom-16 y AC-dom-18 (arriba). El orden de la **serie** (R-07) sigue rigiendo en `/serie/[slug]` y en las flechas anterior/siguiente (D-12).

Tests que cambian (adelantados a P3.T4 porque el panel del estante ya reordena; primero en rojo):

- `src/domain/series.test.ts`: los casos de `reconcileItems` (orden del estante, nuevos al final, ajenos descartados).
- `tests/int/shelves.int.spec.ts`: AC-dom-16 (guardar un estante de serie con `items` en otro orden lo conserva).
- `tests/int/series.int.spec.ts`: AC-dom-18 (agregar al final, quitar, reordenar la serie no toca el estante).
- `tests/int/queries-area.int.spec.ts` y `src/components/museum/SeriesShelf/SeriesShelf.test.tsx`: la sala dibuja las obras en el orden del estante (AC-area-03 y AC-area-05 siguen valiendo).

## Fuera de alcance

- UI del modo edición, `saveAreaLayout` completo (Fase 3) y formularios de creación con estante (R-01/A-13, Fase 4). R-01 queda cubierto por esos flujos; en el admin se puede publicar sin estante (R-09/R-11) y la obra aparece en "sin ubicar".
- Zona de peligro y vistas "sin ubicar" / "sin usar" del admin (Fase 6). En la Fase 1 sí existen las funciones de dominio y las consultas.
