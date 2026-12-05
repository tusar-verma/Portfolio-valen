# Spec: página de serie (`/serie/[slug]`)

> Tarea(s): P2.T1, P2.T4 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: D-12, D-14, D-04, A-25, R-07, R-08, R-10, R-12, R-16, R-17
> Compartido: `docs/specs/public-shared.md`

## Comportamiento

**Escritorio.** Una pared propia de la serie: título grande, descripción, y la **portada (`cover`) como cabecera** de la página si la serie tiene una, **mostrada entera** (sin recortar: `object-fit: contain`, alto máximo 60 % de la pantalla, centrada sobre el color de la pared — ajuste aprobado por el dueño, 2026-12-05; antes era un banner recortado) y **todas sus obras visibles en el orden de la serie**, colgadas en filas (CSS Grid automático, no la grilla de estantes) con su cartela: título y año. Cada obra enlaza a `/obra/[slug]?serie=[slug]`, así el visitante sigue la serie con las flechas (D-12). Contador "N obras".

**Celular.** Una columna en el mismo orden.

**Navegación.** `MuseumNav`: "← volver". Destino (decidido): la sala desde la que se llegó, si el link trae `?desde=[slug-area]` (lo agrega `SeriesShelf`) y esa área está activa; si no, `/museo`. No se lee el `Referer` (rompería la caché). `?desde=` se lee solo en `MuseumNav`, dentro de `<Suspense>`, así que el cascarón de la serie sigue estático.

Las obras de áreas deshabilitadas se muestran igual (R-17), y su link funciona.

## Datos

`getSeries(slug)` → `loadSeries` en `src/server/queries/series.ts`:

- Serie por `slug`, `depth: 1`: `title`, `slug`, `status`, `description`, `shortDescription`, `cover` (media con `sizes`, `alt`), `works` (ids en orden).
- Obras (`id in works`), `depth: 1`: `title`, `slug`, `status`, `date`, `images` (primera tras `sortGallery`).
- `visibleWorksOfSeries(series, works)` decide qué se ve, en orden.

## Reglas aplicadas

- R-16: serie no `published` → 404. Una serie publicada siempre tiene ≥ 1 obra (AC-dom-15); si todas quedaron ocultas, la página se ve con "Por ahora no hay obras para ver en esta serie".
- R-07 / R-08: obras de cualquier área, en el orden de `series.works`.
- R-12: obras archivadas o en borrador se ocultan sin perder su lugar.
- R-17: obras de áreas no activas se muestran.
- R-10: agregar o quitar obras se ve en la visita siguiente.
- D-14: esta página es el destino de "ver toda la serie (N)": muestra **todas** (sin `maxVisible`).
- A-25: `alt` = `media.alt` → título de la obra.

## Caché

Componente de página cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag`, ver `public-shared.md`). Etiquetas: `series:{id}`, `series-list` (búsqueda por slug), `works` (contrato de `cache.md`: `works` no emite `series:{id}`), `media:{id}` (incluye la de `cover`; compactadas).

## 404

- No existe o no está publicada (mismo 404).
- `generateStaticParams`: slugs de series publicadas (al menos uno; si no, `__vacio__`).

## Metadata

- `title`: título de la serie. `description`: `shortDescription` o comienzo de `description`.
- OG: `cover` o la principal de la primera obra visible, contenida en 1200×630.

## Rendimiento

Imágenes `shelf`/`thumb` con `sizes` por columna; `priority` solo en la primera fila. Series largas (> 40 obras): todo en una página con `lazy` (sin paginar).

## Criterios de aceptación

| ID           | Criterio                                                                                                                                 | Test                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| AC-series-01 | R-16: `loadSeries` de una serie en borrador o archivada devuelve `null` para el visitante                                                | `tests/int/queries-series.int.spec.ts` |
| AC-series-02 | R-07/R-12: devuelve las obras visibles en el orden de la serie, sin las archivadas ni en borrador                                        | `tests/int/queries-series.int.spec.ts` |
| AC-series-03 | R-17: incluye obras de un área deshabilitada                                                                                             | `tests/int/queries-series.int.spec.ts` |
| AC-series-04 | Cada obra enlaza a `/obra/{slug}?serie={slug-serie}`                                                                                     | `tests/e2e/series.e2e.spec.ts`         |
| AC-series-05 | Etiquetas: `series:{id}`, `series-list`, `works` y `media:` de lo dibujado                                                               | `src/lib/page-tags.test.ts`            |
| AC-series-06 | E2E: quitar una obra de la serie en el admin → deja de verse en la visita siguiente (R-10)                                               | `tests/e2e/visibility.e2e.spec.ts`     |
| AC-series-07 | E2E: editar el título de una obra de la serie → la página de la serie lo muestra en la visita siguiente                                  | `tests/e2e/visibility.e2e.spec.ts`     |
| AC-series-08 | E2E: `/serie/{slug-borrador}` da 404                                                                                                     | `tests/e2e/visibility.e2e.spec.ts`     |
| AC-series-09 | Con `cover`, la página lo muestra como cabecera; sin `cover`, no hay cabecera de imagen                                                  | `tests/e2e/series.e2e.spec.ts`         |
| AC-series-10 | "← volver": con `?desde={slug-area}` de un área activa va a esa sala; sin parámetro, o con un área inactiva o inexistente, va a `/museo` | `tests/e2e/series.e2e.spec.ts`         |
| AC-series-11 | Ajuste 2026-12-05: la portada se ve entera (`object-fit: contain`, proporción natural, alto ≤ 60 % de la pantalla)                       | `tests/e2e/series.e2e.spec.ts`         |

## Fuera de alcance

- Mostrar en qué salas está la serie (sus estantes). Se puede sumar.

## Decisiones del dueño

1. **"← volver":** a la sala desde la que se llegó (`?desde=<area-slug>`); si no hay, a `/museo`.
2. **Portada (`cover`):** se muestra como cabecera de la página de la serie, **entera** y centrada (ajuste 2026-12-05: antes se recortaba como banner).
3. **Caché:** Cache Components; el `?desde=` no entra en el cascarón cacheado.
