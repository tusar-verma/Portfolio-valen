# Implementación: caché por etiquetas (A-15)

> Spec: `docs/specs/content-model.md` (P1.T6) · Diseño: A-15, A-15' · Tareas: P1.T6

**Idea:** las páginas públicas (Fase 2) se cachean y se **etiquetan** con lo que leen. Cuando algo cambia en el admin, los hooks marcan como vencidas las etiquetas afectadas y Next regenera esas páginas en la visita siguiente.

Modelo de caché: **Cache Components** (`cacheComponents: true` + `partialPrefetching: true`, ver [ADR-0003](../adr/0003-cache-components.md)). Las páginas etiquetan con `'use cache'` + `cacheLife('max')` + `cacheTag(...)`. El spike P2.T0 verificó el ciclo completo en local y **en un preview de Vercel** (2026-12-04); la página temporal `/prueba-cache/[slug]` y su e2e se borraron después.

## Archivos

| Archivo                              | Responsabilidad                                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/cache-tags.ts`              | **Puro.** `tagsForChange(...)` y `tag.area/work/series/visual/media(id)`. Sin imports de Next ni Payload                                |
| `src/lib/page-tags.ts`               | **Puro.** Etiquetas de cada página pública (`*PageTags`, `*NotFoundTags`) y `compactTags` (tope de 128). Ver [`queries.md`](queries.md) |
| `src/hooks/revalidate/revalidate.ts` | `revalidateAfterChange(col)`, `revalidateAfterDelete(col)`, `revalidateGlobal(name)`: hooks que llaman a lo de arriba                   |
| `src/server/revalidate.ts`           | `revalidateTags(tags, req)`: envía a Next (`revalidateTag(tag, 'max')`), con diferimiento hasta el commit (en `after`)                  |

## Esquema de etiquetas

Un cambio invalida (1) la etiqueta del propio documento, (2) la de lista de su colección y (3) las salas (`area:{id}`) donde aparece, cuando eso se deduce del propio documento.

| Cambia           | Se invalidan                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| `works`          | `work:{id}`, `works`, `storage`, `area:{area}` y `area:{áreaAnterior}` si cambió |
| `shelves`        | `area:{area}` y `area:{áreaAnterior}`                                            |
| `series`         | `series:{id}`, `series-list`                                                     |
| `areas`          | `area:{id}`, `areas`, `hall` (las puertas de la sala principal)                  |
| `tags`           | `tags`                                                                           |
| `visual-objects` | `visual:{id}`, `visual` (lista)                                                  |
| `media`          | `media:{id}`, `media` (lista)                                                    |
| global           | su nombre: `hall`, `entrance`, `mascot`, `storage`, `site`, `theme`              |

`media` y `visual` emiten además su etiqueta de **lista** (`media`, `visual`): `compactTags` colapsa `media:*` / `visual:*` a ellas cuando una página pasa del límite. Sin duplicados (`new Set`). Al **borrar**, el documento borrado hace de `previousDoc`. `users` no tiene etiquetas.

## Contrato con las páginas (Fase 2)

El documento que cambia **no dice dónde se muestra**, así que las páginas tienen que etiquetar de su lado. Si no cumplen esto, el admin guarda y el sitio no se entera:

- La página de **área** etiqueta `area:{id}` **y toda serie que dibuja** (`series:{id}`).
- La página de **serie** etiqueta `series:{id}` y `works` (la lista de obras de la serie).
- Todo componente que dibuja un **objeto visual** o una **foto** etiqueta `visual:{id}` / `media:{id}`.
- El **depósito** etiqueta `storage` y `works`; el índice de etiquetas, `tags`.
- Los cambios de `areas` emiten `areas` y `hall` (las puertas de la sala principal); los globals emiten su propio nombre. Cada página etiqueta el que lee.

Por qué una serie no se invalida cuando cambia una obra suelta: `works` no emite `series:{id}`. Por eso la página de serie etiqueta `works`.

### Etiquetas por página (P2.T2)

Las calcula `src/lib/page-tags.ts` con lo que la consulta leyó (detalle en [`queries.md`](queries.md)). Reglas que precisan el contrato:

- La sala de un área etiqueta `work:{id}` de **cada obra que lee** (incluidas las de series de otras áreas, que `works` no emite como `area:`), `series:{id}` de **cada serie de sus estantes** (también las no publicadas: publicarla solo emite `series:{id}`) y `areas` (búsqueda por slug).
- La búsqueda por slug etiqueta la lista de su colección (`areas`, `works`, `series-list`); un 404 etiqueta lo que puede revivirlo (`areas`; `works`+`series-list`+`areas` para una obra, por R-17; `series-list`; `storage`).
- `compactTags(tags, 128)`: si pasa del límite, colapsa familias enteras a su lista (la más numerosa primero): `work:*`→`works`, `series:*`→`series-list`, `media:*`→`media`, `visual:*`→`visual`, `area:*`→`areas`.

## Flujo de datos: el envío después del commit

```
hook afterChange/afterDelete
   ↓ tagsForChange(...)            (puro)
revalidateTags(tags, req)
   ├─ context.disableRevalidate → no hace nada (scripts)
   ├─ sin req.transactionID     → revalidateTag(tag, 'max') ya
   └─ con transacción           → acumula en req.context.pendingTags
                                  y registra `after(...)` (next/server): dentro,
                                  un sondeo (cada 5 ms) espera a que
                                  req.transactionID desaparezca
                                  (commit o rollback) → recién ahí envía
```

### Por qué diferir

Payload **no tiene** un hook "afterCommit". `afterChange` corre **antes** del commit (`commitTransaction(req)` borra `req.transactionID` al terminar). Si marcáramos la etiqueta dentro del hook, una visita podría regenerar la página **con datos viejos** (todavía sin confirmar) y cachearla: el cambio parecería perdido. Se verificó leyendo `node_modules/payload/dist/collections/operations/*`.

Detalles:

- Las etiquetas se juntan en un `Set` por pedido (`req.context.pendingTags`); un solo vigilante por pedido (`revalidateWatching`).
- Si la transacción no termina en 30 s (`MAX_WAIT_MS`), se envían igual.
- En **rollback** también se envían: marcar de más es inocuo (solo fuerza una regeneración).
- `revalidateTag(tag, 'max')` solo **marca como vencida** (stale-while-revalidate); la página se regenera en la siguiente visita. En Next 16 el segundo argumento es obligatorio.
- Fuera de Next (scripts, tests) `revalidateTag` lanza "static generation store missing"; `send` lo ignora. Cualquier otro error se loguea como `[revalidate] error=…`.

### Por qué dentro de `after()` (hallazgo del spike P2.T0)

`revalidateTag` solo **anota** la etiqueta en el `workStore` de la petición (`pendingRevalidatedTags`); Next la aplica **al terminar el handler** (`executeRevalidates`). Con el sondeo en un `setInterval` suelto, el handler de la API de Payload ya había terminado cuando se disparaba el temporizador, y la etiqueta se anotaba en un store muerto: el log `[revalidate] tags=…` salía, pero **la página nunca se invalidaba**. Se vio en local (guardar vía REST, el HTML cacheado no cambiaba). Con `after(() => esperar commit → revalidateTag)` Next conserva el contexto y aplica las invalidaciones al final del callback. Fuera de Next (`after` lanza) se usa el sondeo directo, que `send` ignora.

Resultado local (e2e del spike, ya borrado; build de producción): guardar el área vía `PATCH /api/areas/:id` → el nombre nuevo se ve en ≈0,5 s (una visita sirve el HTML viejo mientras regenera; la siguiente, el nuevo). La marca de tiempo de render cambia, y sin guardar se mantiene (cacheado).

### Salvedad honesta

El diferimiento tras el commit está probado con tests unitarios, con el spike e2e local y **en Vercel** (preview, 2026-12-04): la página cacheada mantiene su hora entre recargas; al guardar en el admin, la visita siguiente todavía ve la versión vieja (stale-while-revalidate) y la próxima ya muestra los datos nuevos. Un 404 cacheado (área deshabilitada) también se regeneró al activarla.
**Hay que verificarlo en Vercel**, cuando existan páginas etiquetadas: editar una obra en el admin y ver que la página pública cambia en la visita siguiente, y que en consola aparece `[revalidate] tags=…` **después** de que el guardado terminó.

### Notas del spike (Cache Components)

- **Params dentro de `<Suspense>`** (`await params` en un componente hijo): con `partialPrefetching`, una URL fuera de `generateStaticParams` sirve el cascarón y se completa en segundo plano. Un e2e/visita directa puede ver primero `Cargando…`: sondear.
- **404 y etiquetas:** `notFound()` va **fuera** del componente `'use cache'` (que devuelve `null`); el componente etiqueta `areas` antes de salir, así un 404 cacheado se invalida al crearse el área.
- **Datos sembrados fuera del servidor** (scripts, tests con Local API) no invalidan nada (no hay contexto de Next): crear el dato **antes** de la primera visita, o pasar por la API REST.
- **Ruido en logs:** con el flag, el admin registra en consola `Route "/admin/[[...segments]]": Next.js encountered the unstable value new Date() while prerendering` (viene de `authenticate` de Payload, durante prefetch/prerender en tiempo de petición). El admin funciona (e2e verdes); es solo ruido.
- `generateStaticParams` con la base vacía devuelve `[{ slug: '__vacio__' }]` (404).

## `disableRevalidate` para scripts

Los scripts (`seed:placeholders`, `seed:import`) no corren dentro de Next. Toda escritura pasa `context: { disableRevalidate: true }` (`writeOpts()` en `scripts/seed-lib.ts`, ver [`scripts.md`](scripts.md)) y `revalidateTags` sale al principio. Después de correr un script contra producción, las páginas cacheadas se actualizan por su revalidación normal o con un deploy.

## Guardar el layout: `updateTag` en la acción (P3.T5)

`saveAreaLayout` es la primera acción del servidor que cambia lo que ve el público. Sus escrituras pasan `context.disableRevalidate` (los hooks de `shelves` no mandan `revalidateTag(…, 'max')`) y, **después del commit**, la acción llama **una vez** a `updateTag('area:{id}')`: la entrada vence al momento y el visitante siguiente **espera** los datos nuevos (no ve la sala vieja). Alcanza con `area:{id}`: guardar el layout no cambia slugs, estados, obras ni series. Con error, conflicto o `alreadySaved` no se invalida nada. Lo prueba `tests/e2e/edit-flow.e2e.spec.ts` (AC-edit-40: un visitante ya había visto la sala; tras guardar, su primera recarga trae la posición nueva). Detalle: [`layout-save.md`](layout-save.md).

## Dónde se aplica cada regla

| ID                                  | Dónde (archivo:función)               | Test                                                                   |
| ----------------------------------- | ------------------------------------- | ---------------------------------------------------------------------- |
| A-15' (`updateTag` al guardar)      | `server/actions/layout.ts`            | `src/server/actions/layout.test.ts`, `tests/e2e/edit-flow.e2e.spec.ts` |
| A-15 (etiquetas)                    | `lib/cache-tags.ts:tagsForChange`     | `src/lib/cache-tags.test.ts`                                           |
| A-15 (hooks)                        | `hooks/revalidate/revalidate.ts`      | `src/hooks/revalidate/revalidate.test.ts`                              |
| A-15' (commit, `disableRevalidate`) | `server/revalidate.ts:revalidateTags` | `src/server/revalidate.test.ts`                                        |

## Cómo depurar

- Logs: `[revalidate] tags=work:1,works,storage,area:7` (envío) y `[revalidate] error=…`.
- Si no ves el log al guardar: ¿corrés en un script (`disableRevalidate`)? ¿el hook está **último** en `afterChange`? ¿la colección tiene `revalidateAfter*` en `hooks`? (Areas, Tags, Media, etc. lo tienen.)
- Para probar el esquema: `pnpm test:unit -- cache-tags`.

## Trampas encontradas

- `updateTag` (invalidación inmediata) solo se puede usar en **acciones del servidor**, no en hooks; por eso los hooks usan `revalidateTag(tag, 'max')`.
- Borrar un estante desde un hook (`syncWorkShelf`) dispara los hooks de `shelves`, así que `area:{id}` se invalida también por ese camino.

### Admin de Payload con Cache Components

Con `cacheComponents: true`, el overlay de `next dev` mostraba errores "Blocking Route" en `/admin`:

- `new Date()` dentro de `initReq` de Payload (valida el token de la sesión). Solo aparece **con sesión iniciada**.
- `params` leídos en `generateMetadata`.

No rompían nada (los guardados respondían 200), pero tapaban la pantalla. En dev, Next valida cada segmento (layout, página, not-found) por separado, así que el arreglo va en los tres archivos de `src/app/(payload)/`:

| Archivo                               | Cambio                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `layout.tsx`                          | `export const instant = false` + `await connection()` antes de `<RootLayout>` |
| `admin/[[...segments]]/page.tsx`      | `export const instant = false` + `await connection()` antes de `RootPage`     |
| `admin/[[...segments]]/not-found.tsx` | `await connection()` antes de `NotFoundPage`                                  |

`connection()` marca el admin como dinámico (se renderiza en cada pedido, que es lo que corresponde a una pantalla con login) e `instant = false` lo excluye de la validación de navegación instantánea. Ambos son los arreglos que sugiere la documentación de Next 16 (`guides/authentication-with-cache-components`, "Opting out"). Si Payload regenera esos archivos, hay que volver a agregarlos.

Verificado en dev, con sesión iniciada, en panel, listas, Tema y una ruta inexistente: sin errores en el servidor ni en la consola del navegador.

## Páginas públicas: slots pass-through (P2.T4)

Los datos de la petición (`?serie=`, `?desde=`) se leen en slots dentro de su propio `<Suspense>` y se pasan como props a componentes cacheados sin leerse dentro. Así la página sigue prerrenderizada (◐). Salvedades: la primera visita a un slug no listado sirve el shell (soft 404, el real llega desde la segunda) y los slots en streaming necesitan JS. Detalle en [`pages.md`](pages.md).
