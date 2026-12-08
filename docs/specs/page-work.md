# Spec: detalle de obra (`/obra/[slug]` y `?serie=[slug]`)

> Tarea(s): P2.T1, P2.T4, P3.T8 · Estado: **aprobada** (2026-12-04; resumen D-16 agregado el 2026-12-08)
> IDs cubiertos: D-12, D-13, D-16, D-04, D-05, A-22', A-25, R-07, R-12, R-16, R-17
> Compartido: `docs/specs/public-shared.md`

## Comportamiento

**Escritorio.** La obra colgada en la pared: la **imagen principal grande** (con marco por código o dibujado) y, al lado, la **cartela** con título, fecha (`c.` si `circa`; mes si hay), técnica, materiales, dimensiones y descripción. Debajo, el resto de la **galería** en miniaturas, ordenada por rol (D-13); clic en una miniatura **cambia la imagen grande** (sin JS es un link `#imagen-n` a un ancla; con JS cambia la grande sin recargar). **Clic en la imagen grande la abre a pantalla completa** (`<dialog>` con la imagen `detail` contenida; se cierra con Esc o con el botón; sin JS, link al archivo `detail`). Las etiquetas (`tags`) **no se muestran** en v1. Los epígrafes (`caption`) y créditos (`media.credit`) van bajo cada imagen.

Al final: **"Parte de las series: …"** con links a `/serie/[slug]` (solo series publicadas), y "Ver su sala" a `/area/[slug]` **solo si el área está activa** (R-17).

**Con `?serie=[slug]`** (se llegó desde una serie): flechas **anterior / siguiente** dentro de esa serie (D-12), como links reales que conservan `?serie=`. En los extremos, la flecha que no corresponde no aparece. `MuseumNav` muestra "← {título de la serie}".

**Sin `?serie=`:** no hay flechas. `MuseumNav` muestra "← {nombre del área}" si el área está activa; si no, "← Museo".

**Resumen (D-16, P3.T8).** Si la obra tiene marcada la casilla `showAbstract` ("Mostrar la descripción corta como resumen en la ficha", por defecto apagada) y una `shortDescription`, la cartela la muestra como **resumen** arriba de la descripción completa (texto de entrada, con `--font-text` en un cuerpo algo mayor). Es el mismo descriptor que la cartela del estante en la sala. La casilla es **por obra** (no por estante): la ficha es una sola por obra y un estante de serie tiene muchas. En el admin, la ayuda de `shortDescription` pasa a decir "Descriptor corto: es el texto de la cartela en la sala (si no entra, se recorta)".

**Celular.** Una columna: imagen principal, cartela, galería en fila con scroll horizontal, series. Las flechas quedan fijas abajo, grandes para el dedo (≥ 44 px).

## Datos

`getWork(slug)` → `loadWork` en `src/server/queries/work.ts`:

- Obra por `slug`, `depth: 1`: todos los campos de la ficha (`title`, `slug`, `status`, `area` (nombre, slug, status), `images[] { media, role, caption }`, `date`, `technique`, `materials`, `dimensions`, `shortDescription`, `description`, `tags`), y el join `series` (`defaultLimit: 0`) con `title`, `slug`, `status`.
- `isWorkVisible({ work, area, seriesOfWork })` → `{ visible, linkToArea }`.
- `getSeriesNav(seriesSlug, workId)` (componente cacheado aparte, para que la versión sin `?serie=` siga cacheada): serie por slug con `works` en orden y, de esas obras, `slug`, `title`, `status` → `neighborsFromSeries(series, works, current)`.

## Reglas aplicadas

- R-16: borrador o archivada → 404. Publicada de área no activa → 404 **salvo** R-17.
- R-17: publicada de área no activa pero en una serie publicada → se muestra, sin link a la sala (`linkToArea = false`).
- R-07: lista todas sus series publicadas (puede ser más de 10: join con `defaultLimit: 0`).
- D-12: flechas de la serie de `?serie=`, saltando obras no visibles, sin dar la vuelta.
- `?serie=` inválido (no existe, no publicada o la obra no está en ella): la página se ve **igual que sin parámetro** (sin flechas, sin error).
- D-13: `sortGallery(images)`; la principal es la primera.
- A-25: `alt` = `media.alt` → título de la obra (con "detalle n" para las siguientes).
- A-22': imagen grande con `srcset` de `shelf`/`detail`, `priority`; miniaturas con `thumb`.

## Caché

- `getWork`: `work:{id}`, `works` (búsqueda por slug), `area:{areaId}` (el estado del área decide `linkToArea` y la visibilidad), `series:{id}` de cada serie de la obra, `series-list` (publicar una serie puede volver visible la obra por R-17), `media:{id}`.
- Componente de página cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag`, ver `public-shared.md`); `loadWork` no lee `searchParams`.
- `getSeriesNav`: `series:{id}`, `series-list`, `works` (las vecinas pueden archivarse o cambiar de slug).
- `?serie=` se lee solo en un componente chico dentro de `<Suspense>` (flechas y `MuseumNav`), que llama a `getSeriesNav` (cacheado por sus argumentos); el cascarón de la obra sigue estático.

## 404

- No existe la obra, o `isWorkVisible` da `visible: false` (mismo 404).
- `generateStaticParams`: slugs de obras visibles (al menos uno; si no, `__vacio__`).

## Metadata

- `title`: título de la obra. `description`: `shortDescription` o el comienzo de `description` (160 caracteres).
- OG: `opengraph-image.tsx` con la imagen principal (`detail`, primer cuadro si es animada) contenida en 1200×630 sobre `--color-wall` (`public-shared.md`).
- `<link rel="canonical">` sin `?serie=` (es la misma obra).

## Criterios de aceptación

| ID         | Criterio                                                                                                                                       | Test                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| AC-work-01 | R-16: `loadWork` de una obra en borrador, archivada, o publicada de área deshabilitada sin series publicadas devuelve `null`                   | `tests/int/queries-work.int.spec.ts`                                                     |
| AC-work-02 | R-17: la misma obra, dentro de una serie publicada, se devuelve con `linkToArea = false`                                                       | `tests/int/queries-work.int.spec.ts`                                                     |
| AC-work-03 | R-07: una obra en 12 series publicadas lista las 12; las series en borrador no aparecen                                                        | `tests/int/queries-work.int.spec.ts`                                                     |
| AC-work-04 | D-12: `getSeriesNav` devuelve anterior/siguiente saltando una obra archivada; en la primera no hay anterior                                    | `tests/int/queries-work.int.spec.ts`                                                     |
| AC-work-05 | D-12: con `?serie=` inválido la página responde 200 sin flechas                                                                                | `tests/e2e/work.e2e.spec.ts`                                                             |
| AC-work-06 | D-13: la galería se ve en orden principal → detalle → proceso → ambiente                                                                       | `tests/e2e/work.e2e.spec.ts`                                                             |
| AC-work-07 | Las flechas son `<a href="/obra/{vecina}?serie={slug}">`; recorrer la serie con ellas llega de la primera a la última                          | `tests/e2e/visitor.e2e.spec.ts`                                                          |
| AC-work-08 | R-17: sin link "Ver su sala" cuando el área no está activa; con link cuando lo está                                                            | `tests/e2e/visibility.e2e.spec.ts`                                                       |
| AC-work-09 | A-25: una imagen sin `alt` usa el título de la obra                                                                                            | `src/components/museum/ArtImage/ArtImage.test.tsx`                                       |
| AC-work-10 | Etiquetas de `getWork` y `getSeriesNav` según esta spec                                                                                        | `src/lib/page-tags.test.ts`                                                              |
| AC-work-11 | E2E: archivar la obra en el admin → su página da 404 en la visita siguiente; restaurarla → vuelve                                              | `tests/e2e/visibility.e2e.spec.ts`                                                       |
| AC-work-12 | Clic en una miniatura cambia la imagen grande sin recargar; sin JS, el link `#imagen-n` apunta a esa imagen                                    | `tests/e2e/work.e2e.spec.ts`                                                             |
| AC-work-13 | Clic en la imagen grande la abre a pantalla completa (imagen `detail`, contenida); Esc la cierra y devuelve el foco                            | `tests/e2e/work.e2e.spec.ts`                                                             |
| AC-work-14 | La ficha no muestra las etiquetas (`tags`) de la obra                                                                                          | `src/components/museum/WorkPage/WorkPage.test.tsx`                                       |
| AC-work-15 | D-16: con `showAbstract` y `shortDescription`, la cartela muestra el resumen arriba de la descripción; sin la casilla, o sin texto, no aparece | `src/components/museum/WorkPage/WorkPage.test.tsx`, `tests/int/queries-work.int.spec.ts` |

## Fuera de alcance

- Zoom con pellizco o rueda dentro de la pantalla completa (se puede sumar después, ver `docs/todo.md`). Mostrar etiquetas / página de etiquetas.
- Visor 3D (§11).

## Decisiones del dueño

1. **Galería:** clic en una miniatura cambia la imagen grande; clic en la imagen grande la abre a pantalla completa.
2. **Etiquetas (`tags`):** no se muestran en v1.
3. **Caché:** Cache Components; `?serie=` queda fuera del cascarón cacheado (`public-shared.md`).
4. **Resumen (D-16, 2026-12-08):** opcional por obra (`Work.showAbstract`), con la descripción corta. Entra en la Fase 3 (P3.T8): un campo, su migración y unas líneas en `loadWork`/`WorkPage`.
