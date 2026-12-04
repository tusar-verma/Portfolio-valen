# Implementación de la Fase 1: mapa de lectura

> Tarea: P1.T9 · Estado de la Fase 1: dominio, modelo de contenido, acceso, hooks, caché, cuentas, scripts y migraciones **hechos**. Lo público (Fase 2) y el modo edición (Fase 3) **no existen todavía**.

## Qué es esto, en 3 líneas

- Un portfolio con forma de museo: **Áreas** (salas) con **Estantes** que muestran **Obras** y **Series**.
- Next.js 16 + Payload CMS 3.94 (corre dentro de la app) + Postgres + Cloudflare R2; deploy en Vercel.
- Hoy el artista carga todo desde `/admin` (en español). Las reglas del museo (R-xx) se cumplen **en el servidor**, venga el cambio de donde venga.

## Mapa de carpetas

| Carpeta                       | Qué hay                                                                        | Doc que la explica                                                   |
| ----------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `src/domain/`                 | Reglas de negocio **puras** (sin Payload ni React) y `DomainError`             | [`domain.md`](domain.md)                                             |
| `src/collections/`            | Una colección de Payload por archivo (obras, áreas, estantes…)                 | [`content-model.md`](content-model.md)                               |
| `src/globals/`                | Ajustes únicos: sitio, entrada, sala principal, bichito, depósito              | [`content-model.md`](content-model.md)                               |
| `src/fields/`                 | Campos reutilizados (slug, escena, ubicación, lugares del bichito)             | [`content-model.md`](content-model.md)                               |
| `src/access/`                 | Quién lee y escribe (visitante vs admin)                                       | [`hooks-and-access.md`](hooks-and-access.md)                         |
| `src/hooks/`                  | Hooks de Payload: traducen el documento, llaman al dominio, tocan otras tablas | [`hooks-and-access.md`](hooks-and-access.md)                         |
| `src/server/`                 | Consultas (`queries/`) y envío de etiquetas de caché (`revalidate.ts`)         | [`hooks-and-access.md`](hooks-and-access.md), [`cache.md`](cache.md) |
| `src/lib/`                    | Utilidades sin Payload: `env`, `cache-tags`, `reset-email`                     | [`cache.md`](cache.md), [`accounts.md`](accounts.md)                 |
| `src/migrations/`             | Migraciones SQL de Postgres (producción)                                       | [`content-model.md`](content-model.md#migraciones)                   |
| `src/payload.config.ts`       | Arma todo: colecciones, Postgres, R2, email, español                           | [`content-model.md`](content-model.md)                               |
| `src/app/(frontend)/`         | Página provisoria "Museo en construcción" (el museo público es la Fase 2)      | —                                                                    |
| `src/app/(payload)/`          | Admin y API de Payload (generado, no se edita)                                 | —                                                                    |
| `scripts/`                    | CLI: `trace`, `seed:placeholders`, `seed:import`, `admin:reset-password`       | [`scripts.md`](scripts.md)                                           |
| `tests/` y `src/**/*.test.ts` | Unitarios, integración y e2e                                                   | [`testing.md`](testing.md)                                           |

## Por dónde empezar a leer

1. **Glosario**: `docs/design.md` §2 (Área, Obra, Serie, Estante, Objeto visual, Medio…). Sin esto los nombres confunden.
2. **Reglas**: `docs/design.md` §4 (R-01…R-18) y `docs/specs/domain-rules.md` (cada regla con su criterio `AC-dom-NN`).
3. **Tipos**: `src/domain/types.ts`. Son las formas mínimas que el dominio entiende (`WorkRef`, `ShelfRef`, `GridRect`…).
4. **Una regla de punta a punta**: R-03 (estante de obra en el área de la obra). Leé en este orden:
   - `src/domain/shelves.ts` → `validateShelfArea`
   - `src/hooks/shelves/validateShelf.ts` → `validateShelfHook`
   - `src/collections/Shelves.ts` → dónde se enchufa el hook
   - `tests/int/shelves.int.spec.ts` → `AC-dom-02`
5. **Cómo se conecta con la base**: `src/collections/Works.ts` y `Shelves.ts` (campos) y la migración `content_model`.
6. **Después**: [`hooks-and-access.md`](hooks-and-access.md) (el pipeline entero) y [`testing.md`](testing.md).

Para ir de un ID a su test: `pnpm trace --id R-03`.

## Ejemplo de punta a punta: "el artista archiva una obra"

Situación: la obra "Paisaje" está publicada y tiene su estante en la sala "Pintura". La artista la pone en `Archivada` en el admin y guarda.

1. **Admin → Payload.** El formulario manda un `update` a `works` con `status: 'archived'`. Payload abre una **transacción** (`req.transactionID`) y la comparte con todo lo que corra después.
2. **Acceso.** `Works.access.update = authenticated` (`src/access/authenticated.ts`): hay sesión, pasa.
3. **`beforeValidate`.** El campo `slug` corre `src/fields/slug.ts` (consulta con `req`; el slug no cambia).
4. **`beforeChange`.** `validateWorkPublish` (`src/hooks/works/validatePublish.ts`): el estado nuevo no es `published`, no hay nada que chequear y sigue.
5. **Escritura.** Payload hace el `UPDATE` en la base (todavía sin confirmar).
6. **`afterChange`**, en este orden (`src/collections/Works.ts`):
   - `syncWorkShelf` (`src/hooks/works/syncShelf.ts`) arma la decisión con el dominio: `planWorkStatusChange` (`src/domain/lifecycle.ts`) devuelve `{ deleteOwnShelf: true }` porque `to === 'archived'` (**R-12**). Después busca el estante propio de la obra y, si hay, hace `req.payload.delete({ collection: 'shelves', …, req })`. Ese `req` es lo que lo mantiene **dentro de la transacción**.
   - `refreshShelfLabels('work')`: el título no cambió, no hace nada.
   - `revalidateAfterChange('works')`: calcula las etiquetas (`work:1`, `works`, `storage`, `area:7`) con `src/lib/cache-tags.ts`.
7. **El borrado del estante dispara sus propios hooks.** `shelves.afterDelete` llama a `revalidateAfterDelete('shelves')` → etiqueta `area:7`.
8. **Etiquetas de caché.** `src/server/revalidate.ts` ve que hay transacción: **no marca nada todavía**, acumula las etiquetas en `req.context.pendingTags` y espera a que la transacción termine ([`cache.md`](cache.md)).
9. **Commit.** Payload confirma: la obra queda archivada **y** el estante borrado, juntos. Recién ahí se mandan las etiquetas a Next.
10. **Si algo falla** en 6 (por ejemplo el borrado tira un error): rollback. La obra sigue `published` y el estante sigue ahí. Lo prueba `AC-dom-30` en `tests/int/works.int.spec.ts`.
11. **Camino de error de dominio.** Si en vez de archivar la artista intenta **publicar** sin imágenes: `validateWorkPublish` llama a `assertCanPublishWork`, que lanza `DomainError('WORK_PUBLISH_NO_IMAGES', …)`. `withDomainErrors` lo convierte en `APIError` 400 y el admin muestra "No se puede publicar una obra sin imágenes." (no un 500). En consola queda `[domain-error] code=WORK_PUBLISH_NO_IMAGES`.

Restaurar la obra (`archived → published`) no crea ningún estante: queda "sin ubicar" (R-11), consultable con `findUnplacedWorks` (`src/server/queries/unplaced.ts`).

## Los demás docs

| Doc                                          | De qué trata                                                          |
| -------------------------------------------- | --------------------------------------------------------------------- |
| [`domain.md`](domain.md)                     | Cada módulo de `src/domain/`: funciones, reglas, decisiones           |
| [`content-model.md`](content-model.md)       | Colecciones, globals, diagrama, garantías de la base, migraciones     |
| [`hooks-and-access.md`](hooks-and-access.md) | Pipeline de guardado, cada hook, `DomainError`, acceso, transacciones |
| [`cache.md`](cache.md)                       | Etiquetas de caché (A-15) y el contrato con las páginas de la Fase 2  |
| [`queries.md`](queries.md)                   | Capa de consultas públicas (`loadX`) y etiquetas por página (P2.T2)   |
| [`accounts.md`](accounts.md)                 | Usuarios, bloqueo, olvidé mi contraseña, SMTP, script de reset        |
| [`scripts.md`](scripts.md)                   | Los scripts propios, el formato `obra.yml`, trampas                   |
| [`theme.md`](theme.md)                       | Tema visual: tokens, presets, tema personalizado, contraste, fuentes  |
| [`testing.md`](testing.md)                   | Las 4 capas de tests, la base de pruebas, CI, receta para agregar uno |

Otros: `docs/setup/environment.md` (variables), `docs/setup/admin-accounts.md` (cómo se usan las cuentas), `docs/adr/` (decisiones).

## Lo que **todavía no** existe (para que no lo busques)

- Páginas públicas, `<ArtImage>`, View Transitions: **Fase 2**.
- Modo edición, `saveAreaLayout`, uso de `layout-diff`/`history`/`grid`: **Fase 3**.
- Formularios de creación con estante (R-01, A-13): **Fase 4**.
- Zona de peligro (`hardDeleteWork`, `hardDeleteArea`, R-13/R-15), vistas "sin ubicar"/"sin usar": **Fase 6**. En la Fase 1 solo existen las funciones de dominio.
