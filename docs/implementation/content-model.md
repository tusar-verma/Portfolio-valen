# Implementación: modelo de contenido y admin

> Spec: `docs/specs/content-model.md` · Tareas: P1.T3, P1.T7 (y P1.T4 para el acceso)

## Archivos

| Archivo                 | Responsabilidad                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/payload.config.ts` | Registra colecciones y globals, admin en español, Postgres, email (SMTP), R2. Valida el entorno con `lib/env.ts` al arrancar |
| `src/collections/*.ts`  | Una colección por archivo (8)                                                                                                |
| `src/globals/*.ts`      | Un global por archivo (5)                                                                                                    |
| `src/fields/*.ts`       | Campos compartidos: `slug`, `scene`, `placement`, `mascotSpots`                                                              |
| `src/migrations/*.ts`   | Migraciones SQL (los `.json` son snapshots de Payload, no se leen)                                                           |
| `src/payload-types.ts`  | **Generado** (`pnpm generate:types`). No se edita                                                                            |

## Diagrama

Las flechas van de la tabla que **guarda** la referencia a la que apunta.

```mermaid
erDiagram
    AREAS ||--o{ WORKS : "works.area (obligatorio)"
    AREAS ||--o{ SHELVES : "shelves.area (obligatorio)"
    WORKS ||--o| SHELVES : "shelves.work (único, R-04)"
    SERIES ||--o{ SHELVES : "shelves.series (único con area, R-06)"
    SERIES }o--o{ WORKS : "series.works (ordenado, R-07)"
    SHELVES ||--o{ SHELF_ITEMS : "items[] (ajuste visual, A-11)"
    SHELF_ITEMS }o--|| WORKS : "work"
    WORKS }o--o{ TAGS : "tags"
    WORKS ||--|{ WORK_IMAGES : "images[]"
    WORK_IMAGES }o--|| MEDIA : "media"
    SERIES }o--o| MEDIA : "cover"
    VISUAL_OBJECTS ||--o{ VISUAL_STATES : "states[]"
    VISUAL_STATES }o--|| MEDIA : "media"
    VISUAL_OBJECTS }o--o| MEDIA : "shelfParts.*, layers[].media, audio"
    AREAS }o--o| VISUAL_OBJECTS : "door, background, defaultShelfType"
    SHELVES }o--o| VISUAL_OBJECTS : "shelfType"
```

Lecturas rápidas:

- `Work.series` **no es una columna**: es un `join` calculado desde `series.works` (R-07).
- Un estante tiene **o** `work` **o** `series`, según `kind` (R-02, R-05).
- **`y` = base (2026-12-05, [ADR 0004](../adr/0004-escena-anclada-por-la-base.md)).** En `src/fields/scene.ts` (objetos de escena) y `src/fields/placement.ts` (`hallPlacement`) el campo `y` se muestra como "Y de la base (%)" con una descripción que explica que el objeto crece hacia arriba desde ese punto. **Solo cambiaron etiquetas y descripciones**: `pnpm migrate:create` dice "No schema changes detected", no hay migración. Se dejaron los `defaultValue` (0) para no tocar el esquema.
- Los globals (`hall`, `entrance`, `mascot`, `storage`, `site`) apuntan a `visual-objects` y `media` también (no están en el diagrama para no llenarlo).

## Colecciones

Acceso: **V** = visitante sin sesión, **A** = admin con sesión. Los helpers están en `src/access/`. "público" = `anyone`.

### `areas` (Museo)

| Campo                                             | Notas                                                                         |
| ------------------------------------------------- | ----------------------------------------------------------------------------- |
| `name`, `slug`                                    | `slug` por `slugField('name')`                                                |
| `status`                                          | `active` · `disabled` · `archived`; **default `disabled`** (F-10); indexado   |
| `intro`                                           | richText                                                                      |
| `door`, `background`, `defaultShelfType`          | → `visual-objects`, `filterOptions` por categoría `door`/`background`/`shelf` |
| `hallPlacement`, `mascotSpots[]`, `mascotEnabled` | campos compartidos / default `true`                                           |
| `layoutVersion`                                   | número, default 0, solo lectura (A-44')                                       |

Acceso: V lee solo `active` (`readAreas`); A todo; crear/editar A; **borrar: nadie** (`nobody`, A-41').

### `works` (Museo)

| Campo                                                                                                      | Notas                                                                                 |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `title`, `slug`                                                                                            | slug de `title`                                                                       |
| `area`                                                                                                     | → `areas`, **obligatorio**, indexado                                                  |
| `status`                                                                                                   | `draft` (default) · `published` · `archived`                                          |
| `showInStorage`                                                                                            | checkbox, default `false`                                                             |
| `images[]`                                                                                                 | `{ media (obligatorio), role (default principal), caption }`; ≥1 para publicar (hook) |
| `date` `{ year, month, circa }`, `technique`, `materials`, `dimensions`, `shortDescription`, `description` | datos de la ficha                                                                     |
| `showAbstract`                                                                                             | checkbox, default `false` (D-16): la ficha muestra `shortDescription` como resumen    |
| `tags`                                                                                                     | → `tags`, hasMany                                                                     |
| `series`                                                                                                   | `join` a `series.works`, **`defaultLimit: 0`**                                        |

> **P3.T8 (2026-12-09), `showAbstract`.** Casilla de `Work` (default `false`, migración aditiva `work_show_abstract`: `ALTER TABLE "works" ADD COLUMN "show_abstract" boolean DEFAULT false`). El resumen es la `shortDescription` **de la propia obra** (no el texto de un estante), así que la caché ya lo cubre con `work:{id}`. `shortDescription` ahora dice en el admin "Descriptor corto: es el texto de la cartela en la sala (si no entra, se recorta)".

Acceso: V lee según R-16/R-17 (`readWorks`, ver [`hooks-and-access.md`](hooks-and-access.md#acceso)); A todo; **borrar: nadie**.

### `series` (Museo)

`title`, `slug`, `status` (default `draft`), `works` (→ `works`, **hasMany, el orden es el orden de la serie**), `shortDescription`, `description`, `cover` (→ `media`).
Acceso: V lee solo `published`; A todo, **incluido borrar** (hook borra sus estantes).

### `shelves` (Museo)

| Campo                   | Notas                                                            |
| ----------------------- | ---------------------------------------------------------------- |
| `label`                 | solo lectura, lo completa `setShelfLabel` ("Obra: …"/"Serie: …") |
| `area`                  | → `areas`, obligatorio                                           |
| `kind`                  | `work` · `series`, obligatorio                                   |
| `work`                  | → `works`, **`unique: true`** (R-04); se muestra si `kind=work`  |
| `series`                | → `series`; se muestra si `kind=series`                          |
| `grid` `{ x, y, w, h }` | defaults 0, 0, 6, 4; `x` 0–23, `w` 1–24                          |
| `maxVisible`            | solo series (D-14); `min: 0`, **0 = sin límite**                 |
| `shelfType`             | → `visual-objects` (categoría `shelf`); vacío = el del área      |
| `items[]`               | `{ work, scale 0.2–3 (default 1), offsetX, offsetY }` (A-11)     |
| `text`                  | `{ mode auto/custom, custom, anchor, span, freeGrid }`           |

Índice compuesto `unique(area, series)` (R-06). Acceso: V lee los de áreas **activas** (`readShelves`); crear, editar y borrar A.

### `visual-objects` (Biblioteca)

`name`, `category` (`door`·`shelf`·`background`·`mascot`·`decoration`·`frame`·`surface`), `status` (`active` default · `archived`), `states[]` `{ name, media, loop }`, `shelfParts` `{ left, middle, right, supportLineY }` (solo `shelf`, V-07), `backgroundMode` + `layers[]` (solo `background`, V-08), `surface` `{ kind (wall·floor·ceiling·runner), repeat (u, 20–2000; vacío = 240) }` (solo `surface`: acabados del museo 3D, R-33; `kind` obligatorio), `audio`.
Acceso: lectura pública; escribir A. Hooks R-18 (no se borra ni archiva si está en uso; también si lo usa `hall.museum`).

### `media` (Biblioteca)

`alt` (**opcional**, A-25), `credit`, más los campos de upload. Solo raster (`jpeg/png/webp/gif/avif`, **sin SVG**: puede llevar `<script>`). La lista vive en `src/lib/upload-limits.ts` (`ACCEPTED_IMAGE_TYPES`, la comparte el cliente de subida) y el tope por archivo es global: `upload.limits.fileSize` = 60 MB en `payload.config.ts` (decisión 15 de `content-flows.md`; lo exigen la URL firmada de R2 y el multipart). Tamaños `thumb` 400, `shelf` 800, `detail` 1600 px, todos WebP, `withoutEnlargement`. Sin tamaño `og` (un JPEG de un animado apila los cuadros). Tamaño `poster` (AC-pub-18): primer cuadro fijo de los animados, que escribe el hook `generatePoster` (ver [`components.md`](components.md#poster-de-los-animados-ac-pub-18)); vacío en los estáticos. `staticDir` = `MEDIA_DIR` o `media/` (disco local solo sin R2). `forceSelect: { prefix, _objectKey, filename }` (`MEDIA_URL_FIELDS` en `src/lib/media-url.ts`): todo `select` trae lo que necesita storage-s3 para armar las URLs de R2. El tope de 60 MB también lo exige el hook `rejectOversizedUpload` (`beforeOperation`, AC-flow-45) para la Local API y el `POST` de `clientUploads`.
Acceso: lectura pública; escribir y borrar A. `beforeDelete` bloquea si está en uso.

### `tags` (Biblioteca)

`name`, `slug`. Lectura pública; escribir y borrar A.

### `users` (Sistema)

Ver [`accounts.md`](accounts.md). `name` y `role` no son `required` a propósito (explicado ahí).

## Globals (Ajustes)

Todos: lectura pública, editar A, `afterChange` con `revalidateGlobal`.

| Global                    | Campos                                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site` ("Sitio")          | `title` (obligatorio), `about`, `contact`, `social[]`, `seo` `{ description, image }`                                                                                                                                              |
| `entrance` ("Entrada")    | `scene`, `mascotSpots[]`, `mascotEnabled`                                                                                                                                                                                          |
| `hall` ("Sala principal") | `background`, `scene`, `museum` (JSON del museo 3D, validado por el dominio: ver [`museum-domain.md`](museum-domain.md#datos-p5t3)), `mascotSpots[]`, `mascotEnabled`, `layoutVersion` (solo lectura; sube cuando cambia `museum`) |
| `mascot` ("Bichito")      | `visual`, `phrases[]`, `minDelay` (20), `maxDelay` (60), `chance` (0.5), `enabled`                                                                                                                                                 |
| `storage` ("Depósito")    | `enabled` (default `false`), `door`, `hallPlacement`                                                                                                                                                                               |

## Campos compartidos (`src/fields/`)

| Archivo                               | Qué es                                                                                                                                                         | Lo usan                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `slug.ts` → `slugField(source)`       | `unique`, indexado, en la barra lateral. Hook `beforeValidate`: normaliza (`slugify`) y hace único (`uniqueSlug`) consultando la misma colección **con `req`** | areas, works, series, tags |
| `scene.ts` → `sceneField`             | `{ aspect, layers[] { depth, objects[] { visual, x, y, width, z, link } } }`                                                                                   | entrance, hall             |
| `placement.ts` → `hallPlacementField` | `{ x, y, width, z, layer }` en %                                                                                                                               | areas, storage             |
| `mascotSpots.ts` → `mascotSpotsField` | `[{ x, y, side }]`                                                                                                                                             | areas, entrance, hall      |

## Garantías a nivel base de datos

Los hooks pueden saltearse (un SQL a mano, un bug). La base no:

| Garantía                                            | Dónde                                 | Regla              |
| --------------------------------------------------- | ------------------------------------- | ------------------ |
| `UNIQUE INDEX shelves_work_idx (work_id)`           | migración `content_model`             | R-04               |
| `UNIQUE INDEX area_series_idx (area_id, series_id)` | migración `content_model`             | R-06               |
| `CHECK shelves_kind_check`                          | migración manual `shelves_kind_check` | R-02, R-05 (A-10') |
| `slug` único en areas/works/series/tags             | `unique: true` del campo              | A-12               |

El `CHECK` dice: `kind='work'` ⇒ `work_id` no nulo y `series_id` nulo; `kind='series'` ⇒ al revés. La base lo rechaza aunque no corra el hook. El job `migrations` de CI lo prueba con `psql` sobre el `CHECK` real; `AC-dom-06` (integración, que usa _push_ y no tiene el `CHECK`) prueba una copia temporal.

**Los NULL son distintos en Postgres.** Por eso `unique(area, series)` no molesta a los estantes de obra (su `series_id` es NULL), y `unique(work)` no molesta a los de serie.

**Las FK son `ON DELETE SET NULL`** (es lo que genera Payload). Consecuencias:

- Si una columna es `NOT NULL` (`works.area_id`, `shelves.area_id`, `works_images.media_id`), borrar la fila referenciada **falla** en vez de dejar un huérfano. Es una red de seguridad útil.
- Si borrás una **obra** o una **serie** directamente en SQL, `shelves.work_id`/`series_id` pasan a NULL y el `CHECK` rechaza el borrado. Por eso `deleteSeriesShelves` (`src/hooks/series/deleteShelves.ts`) borra los estantes **antes**, en un `beforeDelete`.
- Las FK **opcionales** (`areas.door`, `series.cover`, `shelves.shelf_type`…) sí quedan en NULL en silencio. Para objetos visuales y medios lo evitan los hooks R-18 / `MEDIA_IN_USE`.

## Migraciones

Carpeta `src/migrations/` (se aplican en orden; `index.ts` lo mantiene Payload):

| Migración                      | Qué hace                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `…_init`                       | Esquema base (users, media, tablas internas de Payload)                                                                                          |
| `…_media_sizes_storage_fields` | Columnas de tamaños y de storage-s3 (`prefix`, `_objectkey`) en `media`                                                                          |
| `…_media_poster`               | Columnas `sizes_poster_*` en `media` (AC-pub-18)                                                                                                 |
| `…_media_alt_optional`         | `media.alt` deja de ser `NOT NULL` (A-25)                                                                                                        |
| `…_content_model`              | Áreas, obras, series, estantes, objetos visuales, tags y globals; índices únicos                                                                 |
| `…_shelves_kind_check`         | **Manual**: el `CHECK` de `shelves` (A-10')                                                                                                      |
| `…_users_accounts`             | `users.name` y `users.role`; rellena `name` de las filas existentes                                                                              |
| `…_site_limits`                | `site.limits_max_shelves_per_area` (300) y `…_max_items_per_shelf` (500); solo agrega columnas (P3.T5, [`layout-save.md`](layout-save.md))       |
| `…_museum_graph`               | `hall.museum` (jsonb), categoría `surface` y `visual_objects.surface_kind`/`surface_repeat` (P5.T3). El `down` borra antes los acabados (a mano) |

**Cómo crear una** (cada vez que cambies colecciones o campos):

```bash
pnpm migrate:create <nombre>     # genera el .ts + .json en src/migrations/
pnpm generate:types              # actualiza src/payload-types.ts
```

Después commiteá `src/migrations/`. Producción nunca hace _push_ del esquema: aplica `pnpm migrate` (`pnpm vercel-build` lo corre antes del build, con `DATABASE_URL_UNPOOLED`). En local y tests Payload hace push automático.

Para una migración **manual** (como el `CHECK`): `pnpm migrate:create <nombre>` pide confirmar cuando no hay cambios; aceptá y editá el SQL del `up` y del `down` a mano.

**Chequeo de drift en CI** (job `migrations`): aplica todo con `pnpm migrate` sobre una base vacía y corre `pnpm migrate:create drift-check --skip-empty`. Si aparece un archivo `*drift_check*`, el esquema de las colecciones no coincide con las migraciones y el job falla ("run pnpm migrate:create").

## Admin en español

- `payload.config.ts`: `i18n: { supportedLanguages: { es }, fallbackLanguage: 'es' }` (solo español).
- Cada colección y global tiene `labels`/`label` en español con los nombres del glosario.
- Grupos del menú (`admin.group`): **Museo** (áreas, obras, series, estantes), **Biblioteca** (objetos visuales, medios, etiquetas), **Ajustes** (los 5 globals), **Sistema** (usuarios).
- Campos que dependen de otros usan `admin.condition` (p. ej. `shelves.work` solo con `kind=work`).

## Dónde se aplica cada regla

| ID                | Dónde (archivo:función)                                         | Test                                                                                    |
| ----------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| R-04              | índice único en `Shelves.ts` (`work.unique`) + migración        | `shelves.int.spec.ts`, `content-model.int.spec.ts`                                      |
| R-06              | `Shelves.indexes` `unique(area, series)` + migración            | ídem                                                                                    |
| R-02, R-05 (base) | migración `shelves_kind_check`                                  | `shelves.int.spec.ts` (`AC-dom-06`), CI `migrations`                                    |
| R-07              | `Works.ts` campo `series` (`join`, `defaultLimit: 0`)           | `content-model.int.spec.ts` (`AC-dom-10`)                                               |
| R-14              | `Areas.ts` enum `status` + `DEFAULT_AREA_STATUS` + `baseFilter` | `content-model.int.spec.ts` (`AC-cm-04`, `AC-dom-28`), `admin.e2e.spec.ts` (`AC-cm-12`) |
| A-12              | `fields/slug.ts`                                                | `content-model.int.spec.ts` (`AC-cm-03`)                                                |
| AC-cm-02          | `filterOptions` en `Areas.ts`, `Shelves.ts`, globals            | `content-model.int.spec.ts`                                                             |
| A-41'             | `delete: nobody` en `Works.ts`, `Areas.ts`                      | `content-model.int.spec.ts` (`AC-dom-27`)                                               |

## Trampas encontradas

- **Join y `defaultLimit`:** Payload devuelve 10 documentos en un `join` por defecto. Sin `defaultLimit: 0`, una obra en más de 10 series perdía el resto.
- **`like` en el slug:** `fields/slug.ts` busca slugs ocupados con `{ slug: { like: base } }` (`like` es "contiene", no "empieza con"): puede traer de más, pero `uniqueSlug` solo mira coincidencias exactas con `base` y `base-N`, así que el resultado es correcto.
- **Listado de áreas (R-14):** `Areas.ts` usa `admin.baseFilter` (Payload 3.94; `baseListFilter` está deprecado) con `hideArchivedByDefault` (`src/lib/admin-filters.ts`): agrega `status != archived`, **salvo** que la URL del listado ya filtre por `status`. Para ver las archivadas: en el listado, filtro **Estado → igual a → Archivada** (o `?where[status][equals]=archived`). Compromisos: (1) la búsqueda de texto tampoco encuentra archivadas mientras no se filtre por Estado; (2) `baseFilter` también rige los selectores de enlaces internos del editor de texto, donde las archivadas no se ofrecen (aceptable); (3) los selectores de relación (p. ej. el área de una obra) **no** lo usan: ahí siguen apareciendo las archivadas. Tests: `admin-filters.test.ts` (unit) y `admin.e2e.spec.ts` (`AC-cm-12`).
- **`items` de los estantes (A-11):** se reconcilian solos al guardar el estante y al cambiar `series.works` (ver [`hooks-and-access.md`](hooks-and-access.md)).
- **`migrate:create` sin cambios** pregunta si querés una migración en blanco; sirve para las manuales, pero en CI se usa `--skip-empty`.
- **Dev: schema push colgado.** En `pnpm dev` Payload hace push; si un cambio borra columnas con datos espera una confirmación interactiva en la consola de `pnpm dev` y la app parece colgada ("Jest worker encountered 2 child process exceptions"). Confirmá ahí o recreá la base local (ver `CLAUDE.md`).
- **Archivos de `media/` locales:** si subís un archivo que se llama igual a uno que ya está en el `media/` local, Payload lo renombra (`nombre-1.png`). En los tests de integración el `staticDir` va a una carpeta temporal para que esto no ensucie el repo.
- **Con R2 activo**, `NEXT_PUBLIC_MEDIA_URL` es obligatoria (la valida `env.ts`).
