# Spec: depósito (`/deposito`)

> Tarea(s): P2.T1, P2.T4 · Estado: **aprobada** (2026-12-04)
> IDs cubiertos: R-12, R-16, D-04, A-25
> Compartido: `docs/specs/public-shared.md`

## Comportamiento

Vista pública opcional de las obras **archivadas** que el artista marcó para mostrar (`showInStorage = true`). Ambientación de depósito: misma pared y piso del tema, con las obras en una **grilla automática** (CSS Grid, no la grilla de estantes), cada una con una cartela chica: título y año.

**Escritorio:** filas de 4 a 6 obras según el ancho. **Celular:** dos columnas.

Orden: por año descendente, después por título. Las obras **no enlazan** a `/obra/[slug]` (esa página da 404 para archivadas, R-16). Clic en una obra abre un **visor** (`<dialog>` nativo) con la imagen grande y su cartela (título, año, técnica); sin JS, link al ancla `#obra-n` con la imagen `detail`. No hay página de detalle.

Se entra por la puerta del depósito en la sala principal. `MuseumNav`: "← Sala principal".

**Habilitado sin obras:** cartela "El depósito está vacío por ahora".

## Datos

`getStorage()` → `loadStorage` en `src/server/queries/storage.ts`:

- `findGlobal('storage')`: `enabled`.
- Obras `where status = archived AND showInStorage = true`, **con `overrideAccess: true`** (el acceso de visitante no deja leer archivadas, R-16) y `select` cerrado: `title`, `date`, `technique`, `images` (primera tras `sortGallery`, con `sizes`, `alt`). Nunca se devuelven `description`, `slug` ni otros campos: lo que no está en el `select` no sale.
- El área de la obra no importa: el depósito es una sala aparte.

## Reglas aplicadas

- R-12: aparece en el depósito solo si `showInStorage = true`.
- R-16: las obras del depósito no tienen página de detalle; restaurar una obra (F-08) la saca del depósito.
- A-25: `alt` = `media.alt` → título.

## Caché

Componente de página cacheado (`'use cache'` + `cacheLife('max')` + `cacheTag`, ver `public-shared.md`). Etiquetas: `storage`, `works` (archivar, restaurar o cambiar `showInStorage` emiten `works` y `storage`), `media:{id}`.

## 404

- `storage.enabled = false` → 404.

## Metadata

- `title`: "Depósito". `description`: "Obras guardadas" + `site.title`.
- OG: tarjeta con "Depósito" sobre `--color-wall`.
- `robots: noindex` (decidido: son obras retiradas de la exhibición).

## Criterios de aceptación

| ID            | Criterio                                                                                                                   | Test                                    |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| AC-storage-01 | R-12: `loadStorage` devuelve solo obras archivadas con `showInStorage = true`; una archivada sin la marca no aparece       | `tests/int/queries-storage.int.spec.ts` |
| AC-storage-02 | Las obras devueltas no traen `description` ni `slug` (solo el `select` cerrado)                                            | `tests/int/queries-storage.int.spec.ts` |
| AC-storage-03 | Con `storage.enabled = false`, `/deposito` da 404                                                                          | `tests/e2e/visibility.e2e.spec.ts`      |
| AC-storage-04 | Ninguna obra del depósito es un link a `/obra/…`                                                                           | `tests/e2e/storage.e2e.spec.ts`         |
| AC-storage-05 | Etiquetas: `storage`, `works` y `media:` de lo dibujado                                                                    | `src/lib/page-tags.test.ts`             |
| AC-storage-06 | E2E: archivar una obra con "mostrar en el depósito" → aparece en `/deposito` en la visita siguiente; restaurarla → sale    | `tests/e2e/visibility.e2e.spec.ts`      |
| AC-storage-07 | Clic en una obra abre el visor con la imagen grande y su cartela (título, año, técnica); Esc lo cierra; no hay descripción | `tests/e2e/storage.e2e.spec.ts`         |
| AC-storage-08 | `/deposito` responde con `robots: noindex`                                                                                 | `tests/e2e/storage.e2e.spec.ts`         |

## Fuera de alcance

- Restaurar desde el depósito (F-08, modo edición / admin).

## Decisiones del dueño

1. **Clic en una obra archivada:** abre un visor (diálogo) con la imagen grande y su cartela (título, año, técnica); sin página de detalle.
2. **Datos visibles:** título, año y técnica; no se muestra la descripción.
3. **`noindex`:** `/deposito` no se indexa.
