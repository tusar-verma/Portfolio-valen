# Implementación: caché por etiquetas (A-15)

> Spec: `docs/specs/content-model.md` (P1.T6) · Diseño: A-15, A-15' · Tareas: P1.T6

**Idea:** las páginas públicas (Fase 2) se cachean y se **etiquetan** con lo que leen. Cuando algo cambia en el admin, los hooks marcan como vencidas las etiquetas afectadas y Next regenera esas páginas en la visita siguiente.

Hoy **no hay páginas que etiqueten** (llegan en la Fase 2). Lo que existe y está probado con tests unitarios: calcular las etiquetas y enviarlas.

## Archivos

| Archivo                              | Responsabilidad                                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `src/lib/cache-tags.ts`              | **Puro.** `tagsForChange(...)` y `tag.area/work/series/visual/media(id)`. Sin imports de Next ni Payload              |
| `src/hooks/revalidate/revalidate.ts` | `revalidateAfterChange(col)`, `revalidateAfterDelete(col)`, `revalidateGlobal(name)`: hooks que llaman a lo de arriba |
| `src/server/revalidate.ts`           | `revalidateTags(tags, req)`: envía a Next (`revalidateTag(tag, 'max')`), con diferimiento hasta el commit             |

## Esquema de etiquetas

Un cambio invalida (1) la etiqueta del propio documento, (2) la de lista de su colección y (3) las salas (`area:{id}`) donde aparece, cuando eso se deduce del propio documento.

| Cambia           | Se invalidan                                                                     |
| ---------------- | -------------------------------------------------------------------------------- |
| `works`          | `work:{id}`, `works`, `storage`, `area:{area}` y `area:{áreaAnterior}` si cambió |
| `shelves`        | `area:{area}` y `area:{áreaAnterior}`                                            |
| `series`         | `series:{id}`, `series-list`                                                     |
| `areas`          | `area:{id}`, `areas`, `hall` (las puertas de la sala principal)                  |
| `tags`           | `tags`                                                                           |
| `visual-objects` | `visual:{id}`                                                                    |
| `media`          | `media:{id}`                                                                     |
| global           | su nombre: `hall`, `entrance`, `mascot`, `storage`, `site`                       |

Sin duplicados (`new Set`). Al **borrar**, el documento borrado hace de `previousDoc`. `users` no tiene etiquetas.

## Contrato con las páginas (Fase 2)

El documento que cambia **no dice dónde se muestra**, así que las páginas tienen que etiquetar de su lado. Si no cumplen esto, el admin guarda y el sitio no se entera:

- La página de **área** etiqueta `area:{id}` **y toda serie que dibuja** (`series:{id}`).
- La página de **serie** etiqueta `series:{id}` y `works` (la lista de obras de la serie).
- Todo componente que dibuja un **objeto visual** o una **foto** etiqueta `visual:{id}` / `media:{id}`.
- El **depósito** etiqueta `storage` y `works`; el índice de etiquetas, `tags`.
- Los cambios de `areas` emiten `areas` y `hall` (las puertas de la sala principal); los globals emiten su propio nombre. Cada página etiqueta el que lee.

Por qué una serie no se invalida cuando cambia una obra suelta: `works` no emite `series:{id}`. Por eso la página de serie etiqueta `works`.

## Flujo de datos: el envío después del commit

```
hook afterChange/afterDelete
   ↓ tagsForChange(...)            (puro)
revalidateTags(tags, req)
   ├─ context.disableRevalidate → no hace nada (scripts)
   ├─ sin req.transactionID     → revalidateTag(tag, 'max') ya
   └─ con transacción           → acumula en req.context.pendingTags
                                  y un sondeo (cada 5 ms) espera a que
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

### Salvedad honesta

Este diferimiento está probado **solo con tests unitarios** (`src/server/revalidate.test.ts`, con transacción simulada y temporizadores falsos). Nunca corrió contra una transacción real de Payload ni en Vercel.
**Hay que verificarlo en Vercel en la Fase 2**, cuando existan páginas etiquetadas: editar una obra en el admin y ver que la página pública cambia en la visita siguiente, y que en consola aparece `[revalidate] tags=…` **después** de que el guardado terminó.

## `disableRevalidate` para scripts

Los scripts (`seed:placeholders`, `seed:import`) no corren dentro de Next. Toda escritura pasa `context: { disableRevalidate: true }` (`writeOpts()` en `scripts/seed-lib.ts`, ver [`scripts.md`](scripts.md)) y `revalidateTags` sale al principio. Después de correr un script contra producción, las páginas cacheadas se actualizan por su revalidación normal o con un deploy.

## Dónde se aplica cada regla

| ID                                  | Dónde (archivo:función)               | Test                                      |
| ----------------------------------- | ------------------------------------- | ----------------------------------------- |
| A-15 (etiquetas)                    | `lib/cache-tags.ts:tagsForChange`     | `src/lib/cache-tags.test.ts`              |
| A-15 (hooks)                        | `hooks/revalidate/revalidate.ts`      | `src/hooks/revalidate/revalidate.test.ts` |
| A-15' (commit, `disableRevalidate`) | `server/revalidate.ts:revalidateTags` | `src/server/revalidate.test.ts`           |

## Cómo depurar

- Logs: `[revalidate] tags=work:1,works,storage,area:7` (envío) y `[revalidate] error=…`.
- Si no ves el log al guardar: ¿corrés en un script (`disableRevalidate`)? ¿el hook está **último** en `afterChange`? ¿la colección tiene `revalidateAfter*` en `hooks`? (Areas, Tags, Media, etc. lo tienen.)
- Para probar el esquema: `pnpm test:unit -- cache-tags`.

## Trampas encontradas

- `updateTag` (invalidación inmediata) solo se puede usar en **acciones del servidor**, no en hooks; por eso los hooks usan `revalidateTag(tag, 'max')`.
- Borrar un estante desde un hook (`syncWorkShelf`) dispara los hooks de `shelves`, así que `area:{id}` se invalida también por ese camino.
