# Implementación: mapa de lectura

> Estado: **Fase 1** (dominio, modelo de contenido, acceso, hooks, caché, cuentas, scripts) y **Fase 2** (museo público: tema, consultas, componentes, páginas) **hechas**. De la Fase 3 están hechas la **entrada y salida del modo edición** (P3.T2), la **capa de edición** (P3.T3), la **grilla editable, el ajuste de obras y el panel** (P3.T4) y el **guardado atómico** (P3.T5: `saveAreaLayout`, conflicto, límites); el **carrusel de estante por desborde** (P3.T7) y el E2E de paridad (P3.T6); falta la ficha con resumen (P3.T8). De la **Fase 4** están la **subida** y las piezas puras (P4.T2) y las **acciones de contenido** (P4.T3: crear, ubicar, cambiar series, archivar, restaurar); falta su UI (P4.T4–T6). De la **Fase 5** (museo 3D, ADR-0006) están las specs (P5.T1), el **dominio del grafo** (P5.T2) los **datos** (P5.T3: `hall.museum` validado, acabados `surface`, R-15/R-18, seed), el **visor 3D** (P5.T4) y el **plano alternativo** (P5.T5) de `/museo`, el **editor de plano** (P5.T6: `saveMuseumGraph`, reducer, pantalla), el **editor de escondites** en el museo, las salas y la entrada (P5.T7), el **editor de la entrada** (P5.T10) y el **bichito** (P5.T8: planificador, colección `audio`, 2D y 3D).

## Qué es esto, en 3 líneas

- Un portfolio con forma de museo: **Áreas** (salas) con **Estantes** que muestran **Obras** y **Series**.
- Next.js 16 + Payload CMS 3.94 (corre dentro de la app) + Postgres + Cloudflare R2; deploy en Vercel.
- El artista carga todo desde `/admin` (en español) y el visitante recorre el museo en `/`. Las reglas del museo (R-xx) se cumplen **en el servidor**, venga el cambio de donde venga.

## Mapa de carpetas

| Carpeta                       | Qué hay                                                                                                                                                                                                                                                                                                   | Doc que la explica                                                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/`                 | Reglas de negocio **puras** (sin Payload ni React) y `DomainError`                                                                                                                                                                                                                                        | [`domain.md`](domain.md)                                                                                                                                               |
| `src/domain/museum/`          | Museo 3D como grafo de piezas (Fase 5): validación R-19…R-34, geometría, rieles, rutas, carteles, plano, museo provisorio                                                                                                                                                                                 | [`museum-domain.md`](museum-domain.md)                                                                                                                                 |
| `src/collections/`            | Una colección de Payload por archivo (obras, áreas, estantes…)                                                                                                                                                                                                                                            | [`content-model.md`](content-model.md)                                                                                                                                 |
| `src/globals/`                | Ajustes únicos: sitio, entrada, sala principal, bichito, depósito                                                                                                                                                                                                                                         | [`content-model.md`](content-model.md)                                                                                                                                 |
| `src/fields/`                 | Campos reutilizados (slug, escena, ubicación, lugares del bichito)                                                                                                                                                                                                                                        | [`content-model.md`](content-model.md)                                                                                                                                 |
| `src/access/`                 | Quién lee y escribe (visitante vs admin)                                                                                                                                                                                                                                                                  | [`hooks-and-access.md`](hooks-and-access.md)                                                                                                                           |
| `src/hooks/`                  | Hooks de Payload: traducen el documento, llaman al dominio, tocan otras tablas                                                                                                                                                                                                                            | [`hooks-and-access.md`](hooks-and-access.md)                                                                                                                           |
| `src/server/`                 | Consultas públicas (`queries/`), tema (`theme.ts`), etiquetas (`revalidate.ts`), sesión de la editora (`auth.ts`, `errors.ts`), guardado del layout (`actions/`, `layout/`), acciones de contenido (`actions/content.ts`, `content/`)                                                                     | [`hooks-and-access.md`](hooks-and-access.md), [`cache.md`](cache.md), [`auth.md`](auth.md), [`layout-save.md`](layout-save.md), [`content-flows.md`](content-flows.md) |
| `src/lib/`                    | Utilidades sin Payload: `env`, `cache-tags`, `reset-email`, `limits`, `upload` + `upload-limits` (subida desde el modo edición)                                                                                                                                                                           | [`cache.md`](cache.md), [`accounts.md`](accounts.md), [`layout-save.md`](layout-save.md), [`content-flows.md`](content-flows.md)                                       |
| `src/components/museum/`      | Componentes del museo público: una carpeta por componente (`Foo/Foo.tsx`, `.module.css`, `.test.tsx`, `index.ts`) y `lib/` para helpers, registro y fixtures                                                                                                                                              | [`components.md`](components.md)                                                                                                                                       |
| `src/components/editor/`      | Modo edición de la sala: `EditModeProvider` (reducer + historial), `EditBar`, `UnsavedGuard`, `AreaEditor`, `StatusBadge`; flujos de contenido (`ContentFlows`, `AddHere`, `QuickForms`, `SeriesWorksEditor`, `ArchiveDialog`, `UnplacedTray`, `PlacingBanner`); entra por `EditorEntry` (carga diferida) | [`editor.md`](editor.md), [`content-flows.md`](content-flows.md)                                                                                                       |
| `src/components/admin/`       | Campos del admin de Theme (`ColorField/`, `ContrastReport/`, `lib/theme-form.ts`) y botones "Editar en el museo" (`EditInMuseum/`) y "Ubicar en su sala" de las obras (`PlaceInMuseum/`)                                                                                                                  | [`theme.md`](theme.md), [`auth.md`](auth.md)                                                                                                                           |
| `src/migrations/`             | Migraciones SQL de Postgres (producción)                                                                                                                                                                                                                                                                  | [`content-model.md`](content-model.md#migraciones)                                                                                                                     |
| `src/payload.config.ts`       | Arma todo: colecciones, Postgres, R2, email, español                                                                                                                                                                                                                                                      | [`content-model.md`](content-model.md)                                                                                                                                 |
| `src/app/(frontend)/`         | Páginas públicas del museo (entrada, salas, obras, series, depósito)                                                                                                                                                                                                                                      | [`pages.md`](pages.md)                                                                                                                                                 |
| `src/app/(payload)/`          | Admin y API de Payload (generado; solo lleva el opt-out de caché)                                                                                                                                                                                                                                         | [`cache.md`](cache.md)                                                                                                                                                 |
| `scripts/`                    | CLI: `trace`, `seed` y `seed:import` (en `scripts/seed/`), `admin:reset-password`                                                                                                                                                                                                                         | [`scripts.md`](scripts.md)                                                                                                                                             |
| `tests/` y `src/**/*.test.ts` | Unitarios, integración y e2e                                                                                                                                                                                                                                                                              | [`testing.md`](testing.md)                                                                                                                                             |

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

## Ejemplo de punta a punta: "un visitante abre una sala"

Situación: alguien entra a `/area/pintura`. Leé en este orden:

1. **Layout** (`src/app/(frontend)/layout.tsx`). Arma `<html lang="es">`, carga las fuentes de la lista cerrada y aplica el tema: `getTheme()` (`src/server/theme.ts`, cacheado con la etiqueta `theme`) devuelve el preset (`data-theme="clasico"`) o, si es personalizado, las variables CSS en línea. Envuelve todo en `MotionProvider` (movimiento reducido, D-05) y `ViewTransitionBoundary` (giro de puertas, D-06).
2. **Página** (`src/app/(frontend)/area/[slug]/page.tsx`). Lee el slug dentro de `<Suspense>` y llama a un componente con `'use cache'` + `cacheLife('max')`.
3. **Consulta** (`src/server/queries/area.ts` → `loadArea`). Lee como visitante (`overrideAccess: false`, así el acceso de `src/access/visibility.ts` filtra lo no publicado, R-16), ordena los estantes (`readingOrder`, D-03), resuelve las series (`reconcileItems` + `applyMaxVisible`, A-11/D-14) y devuelve `{ data, tags }`. Las etiquetas salen de `src/lib/page-tags.ts`: `area:7`, `areas`, `work:…` de cada obra dibujada, `series:…`, `media:…`.
4. **Caché.** La página llama a `cacheTag(...tags)`. Si `data` es `null` (sala deshabilitada o inexistente), llama a `notFound()` **fuera** del componente cacheado. El 404 también queda etiquetado (`areas`), así que cuando la sala se activa, se regenera.
5. **Componentes** (`src/components/museum/`). `AreaRoom` → `RoomBackground` (fondo de la sala) → `ShelfGrid` (CSS Grid de 24 columnas). Cada estante pasa por `blockRegistry`: `work` → `WorkShelf`, `series` → `SeriesShelf`. Los dos dibujan `ShelfFrame` (estante en tres partes) con `ArtImage` (imagen con `srcset`) y `ShelfText` (cartela). Los componentes **no consultan nada**: reciben los datos ya resueltos (A-43), para que el modo edición de la Fase 3 los reuse.
6. **Estilos.** Cada componente tiene su `*.module.css` y usa **solo** variables del tema (`src/styles/tokens.css`, `themes.css`). Un test (`no-literals.test.ts`) falla si alguien escribe un color o una fuente fijos.
7. **Cuando la artista edita la sala en el admin**, el hook de revalidación (ejemplo anterior, pasos 8-9) manda `area:7` después del commit. La visita siguiente todavía ve la versión vieja mientras se regenera; la otra ya ve la nueva (verificado en Vercel, [`cache.md`](cache.md)).

Para seguir: [`queries.md`](queries.md) (cada `loadX` y sus etiquetas), [`components.md`](components.md) (props de cada componente), [`pages.md`](pages.md) (cada página, sus `<Suspense>` y trampas).

## Los demás docs

| Doc                                          | De qué trata                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [`domain.md`](domain.md)                     | Cada módulo de `src/domain/`: funciones, reglas, decisiones                                                              |
| [`content-model.md`](content-model.md)       | Colecciones, globals, diagrama, garantías de la base, migraciones                                                        |
| [`hooks-and-access.md`](hooks-and-access.md) | Pipeline de guardado, cada hook, `DomainError`, acceso, transacciones                                                    |
| [`cache.md`](cache.md)                       | Etiquetas de caché (A-15) y el contrato con las páginas de la Fase 2                                                     |
| [`queries.md`](queries.md)                   | Capa de consultas públicas (`loadX`) y etiquetas por página (P2.T2)                                                      |
| [`accounts.md`](accounts.md)                 | Usuarios, bloqueo, olvidé mi contraseña, SMTP, script de reset                                                           |
| [`scripts.md`](scripts.md)                   | Los scripts propios, el formato `obra.yml`, trampas                                                                      |
| [`theme.md`](theme.md)                       | Tema visual: tokens, presets, tema personalizado, contraste, fuentes                                                     |
| [`pages.md`](pages.md)                       | Páginas públicas, caché y trampas (P2.T4–T6)                                                                             |
| [`components.md`](components.md)             | Componentes del museo (`src/components/museum/`) y el poster (P2.T3)                                                     |
| [`mascot.md`](mascot.md)                     | El bichito: planificador, `audio`, `Mascot` en la entrada, las salas y el 3D (P5.T8)                                     |
| [`museum-view.md`](museum-view.md)           | Sala principal 3D: `loadMuseum`, visor three.js, plano 2D, `?desde=` (P5.T4, P5.T5)                                      |
| [`plan-editor.md`](plan-editor.md)           | Editor de plano del museo: `saveMuseumGraph` (CAS), reducer, plano SVG, inspector, borrador (P5.T6)                      |
| [`entrance-editor.md`](entrance-editor.md)   | Editor de la escena de la entrada: `validateEntranceScene`, `saveEntranceScene` (CAS), lienzo, capas, inspector (P5.T10) |
| [`auth.md`](auth.md)                         | Sesión de la editora (`requireEditor`), entrar/salir del modo edición, botones del admin (P3.T2)                         |
| [`editor.md`](editor.md)                     | Capa de edición de la sala: estado, barra, guarda, borrador local, badges, teclado (P3.T3–T4)                            |
| [`layout-save.md`](layout-save.md)           | Guardado atómico del layout (`saveAreaLayout`): CAS, transacción, límites, conflicto (P3.T5)                             |
| [`content-flows.md`](content-flows.md)       | Acciones de contenido (crear, ubicar, series, archivar, restaurar) y subida de fotos (P4.T2–T3)                          |
| [`testing.md`](testing.md)                   | Las 4 capas de tests, la base de pruebas, CI, receta para agregar uno                                                    |

Otros: `docs/setup/environment.md` (variables), `docs/setup/admin-accounts.md` (cómo se usan las cuentas), `docs/adr/` (decisiones).

## Lo que **todavía no** existe (para que no lo busques)

- El editor y el guardado ya están ([`editor.md`](editor.md), [`layout-save.md`](layout-save.md)).
- Formularios de creación con estante (R-01, A-13): las **acciones** ya están ([`content-flows.md`](content-flows.md)); su UI en el editor y las entradas desde el admin son P4.T4–T6.
- Editor de escenas y bichito (solo está reservada su capa `data-layer="mascot"`): **Fase 5**.
- Zona de peligro (`hardDeleteWork`, `hardDeleteArea`, R-13/R-15), vistas "sin ubicar"/"sin usar", botón "refrescar sitio": **Fase 6**.
