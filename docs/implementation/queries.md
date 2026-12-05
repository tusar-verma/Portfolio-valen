# Implementación: capa de consultas públicas (P2.T2)

> Specs: `docs/specs/public-shared.md` y `docs/specs/page-*.md` · Diseño: A-11, A-15, A-30, D-12, D-13, D-14, R-12, R-16, R-17

**Idea:** cada página pública tiene una función `loadX(payload, args, viewer?)` **sin caché** que lee en lote, aplica el dominio y devuelve `{ data, tags }`. La caché vive en el componente de la página (`'use cache'` + `cacheTag(...tags)`), así el modo edición y los tests reutilizan `loadX` tal cual.

## Archivos

| Archivo                                                               | Qué hace                                                                                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `src/server/queries/shared.ts`                                        | Tipos (`Viewer`, `LoadResult`, `MediaView`, `VisualView`, `WorkCard`), lectura en lote de medios y objetos visuales, escena, galería |
| `src/server/queries/{entrance,hall,area,work,series,storage,site}.ts` | Una consulta por página (`work.ts` también exporta `loadSeriesNav`)                                                                  |
| `src/lib/page-tags.ts`                                                | Etiquetas por página (puro) y `compactTags`                                                                                          |
| `src/domain/hall.ts`                                                  | `placeDoors`: ubicación automática de puertas (A-30)                                                                                 |
| `src/domain/storage.ts`                                               | `sortStorageWorks`: año descendente, después título                                                                                  |

## Contrato

```ts
type Viewer = { kind: 'visitor' } | { kind: 'editor'; user: Record<string, unknown> } // undefined = visitante
interface LoadResult<T> {
  data: T | null
  tags: string[]
} // data null = 404 (o depósito apagado)
```

- **`tags` viene siempre**, también con `data: null`: un 404 se cachea y se invalida con sus etiquetas (p. ej. `areas` cuando aparece el área). Es la única diferencia con "devolver `null`".
- Visitante: `overrideAccess: false` sin usuario (el acceso de `src/access/visibility.ts` filtra R-16/R-17) **y** el dominio se vuelve a aplicar (`isAreaVisible`, `isSeriesVisible`, `isWorkVisible`, `visibleWorksOfSeries`). Editor: pasa `user`, ve todo y cada elemento trae su `status`.
- Todo se lee con `depth: 0` y `select` cerrado. Los medios y objetos visuales se resuelven **en lote** (`fetchMedia`, `fetchVisuals`: una consulta por colección, sin N+1). No hay `'use cache'` (lo comprueba `AC-pub-19`).

## Consultas

| Función                                          | Devuelve (`data`)                                                                                    | `null` cuando                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `loadEntrance(payload)`                          | `{ site, scene }`: capas por `depth`, objetos por `x`, estados resueltos, solo links internos        | nunca                                          |
| `loadHall(payload, {}, viewer?)`                 | `{ site, background, scene, doors[], storageEnabled, empty }`; puertas por `x` con posición resuelta | nunca                                          |
| `loadArea(payload, { slug }, viewer?)`           | `{ id, name, slug, status, intro, background, shelves[] }` en orden de lectura (D-03)                | no existe o no está `active` (visitante)       |
| `loadWork(payload, { slug }, viewer?)`           | ficha con `images` en orden D-13, `area` (solo si `linkToArea`), `linkToArea`, `series[]`            | R-16, salvo R-17                               |
| `loadSeriesNav(payload, { seriesSlug, workId })` | `{ series, prev, next }` (D-12)                                                                      | `?serie=` inválido: sin flechas, **no** es 404 |
| `loadSeries(payload, { slug }, viewer?)`         | `{ …, cover, works[] }`: visibles, en el orden de la serie                                           | no existe o no está publicada                  |
| `loadStorage(payload)`                           | `{ works[] }` con `{ id, title, year, technique, image }`, año descendente                           | `storage.enabled = false`                      |
| `loadSite(payload)`                              | `{ title, description, image }`                                                                      | nunca                                          |

Estantes (`loadArea`): `WorkShelfView` (`work` con `scale/offsetX/offsetY`) o `SeriesShelfView` (`series`, `works` ya recortadas por `maxVisible`, `total`, `hasMore`), con `grid`, `shelfType` (estante → tipo por defecto del área → `null` = tabla por código) y `text` (`null` = sin cartela).

## Etiquetas por página

| Página            | Etiquetas                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| entrada           | `entrance`, `site`, `visual:`/`media:` de lo dibujado                                                                                      |
| sala              | `hall`, `areas`, `storage`, `site`, `visual:`/`media:`                                                                                     |
| área              | `area:{id}`, `areas`, `series:{id}` de **todas** las series de sus estantes, `work:{id}` de **todas** las obras leídas, `visual:`/`media:` |
| obra              | `work:{id}`, `works`, `area:{areaId}`, `series:{id}` de cada serie, `series-list`, `media:`                                                |
| flechas `?serie=` | `series:{id}`, `series-list`, `works` (serie inválida: sin la primera)                                                                     |
| serie             | `series:{id}`, `series-list`, `works`, `media:`                                                                                            |
| depósito          | `storage`, `works`, `media:`                                                                                                               |
| 404               | área `areas` · obra `works`, `series-list`, `areas` · serie `series-list` · depósito `storage`                                             |

Todas pasan por `compactTags(…, 128)`.

## Decisiones y trampas

- **Etiquetar lo leído, no solo lo dibujado.** Un estante de serie con la serie en borrador no se ve, pero publicar la serie solo emite `series:{id}`. Por eso el área etiqueta todas las series y obras de sus estantes aunque el visitante no las vea.
- **El estado del área de una obra se lee con `overrideAccess: true`** (un visitante no puede leer un área deshabilitada) y solo se devuelve (`area`) cuando `linkToArea` lo permite o es el editor.
- **Series de una obra**: se consultan por `series.works contains` (en vez del join `series`), así el acceso de `series` deja al visitante solo las publicadas y no hay límite de 10.
- **`layer` de una puerta** es el `depth` de una capa de la escena de la sala; si no existe esa capa, cae a la de `depth` 0. Puertas sin `x`/`y` van en la franja y = 62 % (ancho 12 %), por nombre, subiendo de fila si se llena (`placeDoors`).
- **Depósito:** `overrideAccess: true` con `select` cerrado (`title`, `date`, `technique`, `images`); el resultado no incluye `slug`, `description` ni `status`.
- Los medios que no existen se omiten sin error; un objeto visual archivado o sin estados no se dibuja (log `[entrance|hall] skip visual=…`).
- Editor en `hall`: ve también las áreas deshabilitadas (con `status`), nunca las archivadas.

## Tests

`tests/int/queries-{area,work,series,storage,hall,entrance,visibility}.int.spec.ts` (contra `pg-test`), `src/lib/page-tags.test.ts`, `src/lib/cache-tags.test.ts`, `src/domain/hall.test.ts`, `src/domain/storage.test.ts`. Ayudas: `tests/helpers/public.ts`.

## `MediaView.poster` (P2.T3)

`MediaView` trae `poster: { url, width, height } | null`: el primer cuadro fijo de un medio animado (`sizes.poster` de Payload, ver [`components.md`](components.md#poster-de-los-animados-ac-pub-18)). `ArtImage` lo usa en un `<source media="(prefers-reduced-motion: reduce)">`. `sizes` sigue siendo solo `thumb` / `shelf` / `detail`: el poster **no** entra en el `srcset`.
