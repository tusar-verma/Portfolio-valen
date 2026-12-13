# Implementación: hooks y acceso

> Spec: `docs/specs/domain-rules.md` · Tareas: P1.T4, P1.T5

## Archivos

| Archivo                                       | Responsabilidad                                                                                                                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/hooks/toPayloadError.ts`                 | `toPayloadError`, `withDomainErrors`: `DomainError` → `APIError` 400                                                                                           |
| `src/hooks/relId.ts`                          | Id de una relación (número o documento poblado)                                                                                                                |
| `src/hooks/works/validatePublish.ts`          | `beforeChange`: publicar exige imagen                                                                                                                          |
| `src/hooks/works/syncShelf.ts`                | `afterChange`: archivar / cambiar de área borra el estante propio                                                                                              |
| `src/hooks/series/validatePublish.ts`         | `beforeChange`: publicar exige obra                                                                                                                            |
| `src/hooks/series/deleteShelves.ts`           | `beforeDelete`: borra los estantes de la serie                                                                                                                 |
| `src/hooks/shelves/validateShelf.ts`          | `beforeChange`: R-02..R-06 y A-31                                                                                                                              |
| `src/hooks/shelves/setLabel.ts`               | `beforeChange`: título legible del estante                                                                                                                     |
| `src/hooks/shelves/refreshLabels.ts`          | `afterChange` de obras/series: refresca el `label`; de series: reconcilia `items`                                                                              |
| `src/hooks/shelves/reconcileItems.ts`         | `beforeChange` de `shelves`: `items` según las obras del estante (A-11)                                                                                        |
| `src/hooks/visual-objects/assertRemovable.ts` | `beforeDelete` y `beforeChange`: R-18                                                                                                                          |
| `src/hooks/media/assertRemovable.ts`          | `beforeDelete`: medio en uso                                                                                                                                   |
| `src/hooks/museum/museum.ts`                  | `hall.museum`: validación del campo, `layoutVersion`, y `beforeDelete` de áreas (R-15: quita su puerta). Ver [`museum-domain.md`](museum-domain.md#datos-p5t3) |
| `src/hooks/revalidate/revalidate.ts`          | Etiquetas de caché (ver [`cache.md`](cache.md))                                                                                                                |
| `src/access/authenticated.ts`                 | `authenticated`, `nobody`, `anyone`                                                                                                                            |
| `src/access/visibility.ts`                    | `readAreas`, `readSeries`, `readShelves`, `readWorks`                                                                                                          |
| `src/server/queries/usages.ts`                | `visualObjectUsages`, `mediaUsages`: dónde se usa algo                                                                                                         |
| `src/server/queries/unplaced.ts`              | `findUnplacedWorks` (R-11)                                                                                                                                     |

## Flujo de datos: el pipeline de guardado

Cada `create`/`update` pasa por esto, **dentro de una transacción** (`req.transactionID`):

```
acceso (access.create/update)
   ↓
beforeValidate   (hooks de campo: slug)
   ↓
beforeChange     (colección: validaciones del dominio, setLabel)
   ↓
escritura en Postgres  (todavía sin confirmar)
   ↓
afterChange      (colección: borrar estantes, refrescar labels, caché)
   ↓
commit  ← recién acá los cambios son definitivos
```

Los borrados: `access.delete` → `beforeDelete` → `DELETE` → `afterDelete` → commit.

Si **cualquier** paso lanza, Payload hace rollback de todo lo hecho con ese `req`. Dos cosas importantes:

- Un error de **dominio** en `beforeChange` corta antes de escribir.
- Un error en `afterChange` deshace también la escritura principal (lo prueba `AC-dom-30`).

### Hooks por colección

| Colección        | beforeChange                          | afterChange                                                              | beforeDelete              | afterDelete             |
| ---------------- | ------------------------------------- | ------------------------------------------------------------------------ | ------------------------- | ----------------------- |
| `works`          | `validateWorkPublish`                 | `syncWorkShelf` → `refreshShelfLabels('work')` → `revalidateAfterChange` | —                         | `revalidateAfterDelete` |
| `series`         | `validateSeriesPublish`               | `refreshShelfLabels('series')` → `revalidateAfterChange`                 | `deleteSeriesShelves`     | `revalidateAfterDelete` |
| `shelves`        | `validateShelfHook` → `setShelfLabel` | `revalidateAfterChange`                                                  | —                         | `revalidateAfterDelete` |
| `areas`, `tags`  | —                                     | `revalidateAfterChange`                                                  | —                         | `revalidateAfterDelete` |
| `visual-objects` | `guardVisualObjectArchive`            | `revalidateAfterChange`                                                  | `guardVisualObjectDelete` | `revalidateAfterDelete` |
| `media`          | —                                     | `revalidateAfterChange`                                                  | `guardMediaDelete`        | `revalidateAfterDelete` |

`media` además tiene `beforeOperation: [rejectOversizedUpload]` (tope de 60 MB, AC-flow-45) y `beforeChange: [generatePoster]` (AC-pub-18).
| globals | — | `revalidateGlobal` | — | — |

El **orden importa**: en `shelves`, validar va antes de `setShelfLabel` (el título necesita una obra o serie existente). `revalidate*` va **último** en `afterChange`.

### Qué hace cada hook

| Hook                       | Qué chequea / hace                                                                                                                                                                                                                                         | Función del dominio                      | Test                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| `validateWorkPublish`      | Si el estado final es `published`, exige ≥1 imagen (usa `data` o, si falta, el doc original)                                                                                                                                                               | `assertCanPublishWork`                   | `works.int.spec.ts` `AC-dom-20`          |
| `syncWorkShelf`            | Solo en `update`. Calcula el plan de estado y de área; si corresponde, borra el estante propio con `req` y loguea `[syncWorkShelf]`                                                                                                                        | `planWorkStatusChange`, `planAreaChange` | `works.int.spec.ts` `AC-dom-23/24/25/30` |
| `validateSeriesPublish`    | Publicar exige ≥1 obra                                                                                                                                                                                                                                     | `assertCanPublishSeries`                 | `series.int.spec.ts` `AC-dom-15`         |
| `deleteSeriesShelves`      | Borra los estantes `kind=series` de la serie (las obras no se tocan)                                                                                                                                                                                       | —                                        | `series.int.spec.ts`                     |
| `validateShelfHook`        | Mezcla `originalDoc` + `data`, y **solo si cambió** área/kind/work/series/grid/**texto** carga los estantes de esa área y de esa obra (con `label`, `text` y la descripción corta de su obra/serie, `depth: 1` + `populate`) y la obra, y llama al dominio | `validateShelf`                          | `shelves.int.spec.ts` `AC-dom-01..09`    |
| `setShelfLabel`            | `data.label = "Obra: <título>"` o `"Serie: …"`                                                                                                                                                                                                             | —                                        | `shelves.int.spec.ts`                    |
| `refreshShelfLabels`       | Si cambió el título, hace `update({ data: {} })` a cada estante para recalcular el label                                                                                                                                                                   | —                                        | `shelves.int.spec.ts`                    |
| `guardVisualObjectDelete`  | Con usos, `R-18_VIOLATION`                                                                                                                                                                                                                                 | `assertVisualObjectRemovable`            | `visual-objects.int.spec.ts` `AC-dom-50` |
| `guardVisualObjectArchive` | Solo al pasar a `archived`; con usos, `R-18_VIOLATION`                                                                                                                                                                                                     | ídem                                     | `AC-dom-51`                              |
| `guardMediaDelete`         | Con usos, `MEDIA_IN_USE`                                                                                                                                                                                                                                   | `assertMediaRemovable`                   | `media.int.spec.ts` `AC-dom-52`          |
| `rejectOversizedUpload`    | `beforeOperation` (crear/reemplazar archivo): el mayor entre el tamaño declarado, los bytes en memoria y el archivo temporal > `MAX_UPLOAD_BYTES` → `APIError` 413 `MEDIA_TOO_LARGE` en español, antes de sharp                                            | —                                        | `media.int.spec.ts` `AC-flow-45`         |

Detalles que sorprenden:

- **Cartela en el solape (AC-dom-09).** `toTextSpec(text, autoText)` decide si la cartela se dibuja con la misma regla que la consulta pública (`toText` en `server/queries/area.ts`): modo `auto` → hace falta la `shortDescription` de la obra/serie; modo `custom` → richText no vacío. Si no se dibuja, `text = null` y no ocupa celdas. El texto propio usa la descripción de la obra/serie del estante que se guarda (una lectura extra); el de los demás sale poblado de la misma consulta (`populate` de `shortDescription`). **No se revalida al editar la descripción de una obra:** el solape se chequea al guardar el estante, y los layouts viejos (p. ej. un estante sobre la cartela de otro, como el que dejó el seed viejo) quedan hasta que alguien los toque.
- `validateShelfHook` **saltea** el dominio si lo único que cambió es la etiqueta o los ajustes visuales (`same()`): evita consultas de más y permite que `refreshShelfLabels` no genere bucles.
- `context.layoutValidated === true` (lo pone `saveAreaLayout`, P3.T5) saltea **solo** la superposición; el resto se valida igual.
- **`bumpLayoutVersion`** (`src/hooks/shelves/bumpLayoutVersion.ts`, `afterChange`/`afterDelete`, antes de la revalidación): toda escritura del layout de un estante **fuera** de `saveAreaLayout` (crear, borrar, `grid`, `text.anchor/span/freeGrid`, `items`, `maxVisible`, `shelfType`, cambio de área) sube `areas.layout_version` de su área y de la anterior, con SQL directo en la conexión de la transacción (`hookDb`). No sube con `context.layoutSave` ni si solo cambió `label` (AC-save-15, A-44'). El campo `Areas.layoutVersion` conserva el valor guardado en cada `update` (el formulario del admin no puede volverlo atrás). Ver [`layout-save.md`](layout-save.md).
- `guardVisualObjectArchive` compara con `originalDoc.status`: editar un objeto en uso sin archivarlo está permitido.

## DomainError al admin

`src/domain/errors.ts` define `DomainError(code, message, details)`. En los hooks:

```ts
await withDomainErrors(() => assertCanPublishWork({ images }))
```

`withDomainErrors` atrapa un `DomainError` y lo convierte con `toPayloadError`:

- `new APIError(message, 400, { code, ...details }, true)`: el `true` lo hace "público" para que el admin muestre **el mensaje en español** y no un genérico.
- Loguea `console.warn('[domain-error] code=R-03_VIOLATION')`.
- Cualquier otro error (un bug, la base caída) se relanza tal cual: eso sí es un 500.

Para ver el código en un test: `rejects.toMatchObject({ status: 400, data: { code: 'WORK_PUBLISH_NO_IMAGES' } })`.

**Logs para grep:** `[domain-error] code=`, `[syncWorkShelf] work=`, `[deleteSeriesShelves] series=`, `[refreshShelfLabels]`, `[reconcileSeriesShelves]`, `[revalidate] tags=`.

## Acceso

Helpers de `src/access/authenticated.ts`: `authenticated` (hay `req.user`), `nobody` (nunca), `anyone`.

| Colección / global                | Visitante lee               | Visitante escribe | Admin  | Borrar                                    |
| --------------------------------- | --------------------------- | ----------------- | ------ | ----------------------------------------- |
| `areas`                           | solo `active`               | no                | todo   | **nadie** (A-41')                         |
| `works`                           | publicadas, según R-16/R-17 | no                | todo   | **nadie** (A-41')                         |
| `series`                          | solo `published`            | no                | todo   | admin                                     |
| `shelves`                         | los de áreas `active`       | no                | todo   | admin                                     |
| `visual-objects`, `media`, `tags` | todo                        | no                | todo   | admin (con guardas R-18 / `MEDIA_IN_USE`) |
| `users`                           | no (hace falta sesión)      | no                | todo   | admin                                     |
| globals (5)                       | todo                        | no                | editar | —                                         |

Esto se aplica en `access.read` de Payload, **no solo en las consultas**: así la API REST (`/api/works`) también oculta lo que no corresponde y la Fase 2 puede consultar con `overrideAccess: false`. El admin (`req.user`) lee todo (`AC-dom-45`).

### La regla R-17 explicada simple (`readWorks`)

Una obra es visible para un visitante si:

1. está `published`, **y**
2. (su área está `active` **o** la obra está en alguna serie `published`).

Como "está en alguna serie publicada" no se puede expresar con un join en un `Where`, `readWorks`:

1. busca los ids de las series publicadas (con `overrideAccess: true` y `req`),
2. saca los ids de sus obras con `worksInPublishedSeries` (dominio),
3. devuelve `{ status = published AND (area.status = active OR id IN ids) }`.

Si no hay series publicadas, el filtro se simplifica a "área activa". La obra de una sala deshabilitada se ve **desde la serie**, pero sin link a su sala (`linkToArea = false`, eso es del dominio y lo usará la Fase 2).

Nota: `readShelves` solo filtra por área activa; qué muestra cada estante (obras visibles de la serie, D-14) lo resuelve el render de la Fase 2 con `visibleWorksOfSeries` y `applyMaxVisible`.

## Transacciones: por qué hay que pasar `req`

Payload guarda la transacción en `req.transactionID`. Toda llamada a la Local API **dentro de un hook** debe pasar `req`; si no, abre su propia conexión **fuera de la transacción**:

- Ve datos viejos (los cambios del hook que la llamó todavía no están confirmados).
- Sus escrituras **no se deshacen** si después algo falla.

Por eso todas las llamadas de `src/hooks/`, `src/access/visibility.ts`, `src/server/queries/` y `fields/slug.ts` llevan `req` (convención 5 del `CLAUDE.md`). Y también `overrideAccess: true` cuando el hook necesita leer/escribir cosas que el usuario no podría.

La prueba: `AC-dom-30` en `tests/int/works.int.spec.ts` hace fallar el `payload.delete` del estante dentro de `syncWorkShelf` (con `vi.spyOn`) y verifica que la obra **sigue `published`** y el estante sigue existiendo.

## Dónde se aplica cada regla

| ID               | Dónde (archivo:función)                                                                                                                                    | Test                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| R-02, R-05       | `hooks/shelves/validateShelf.ts` → `domain/shelves.ts:validateShelfContent`                                                                                | `shelves.int.spec.ts`                                                  |
| R-03             | ídem → `validateShelfArea`                                                                                                                                 | `shelves.int.spec.ts`                                                  |
| R-04, R-06       | ídem → `validateUniqueness` (+ índices únicos)                                                                                                             | `shelves.int.spec.ts`, `content-model.int.spec.ts`                     |
| R-07, R-08, R-10 | modelo (`series.works`, join), sin hook                                                                                                                    | `series.int.spec.ts`, `content-model.int.spec.ts`                      |
| R-09             | no hay restricción: publicada sin estante es válida                                                                                                        | `works.int.spec.ts` `AC-dom-21`                                        |
| R-11             | `server/queries/unplaced.ts:findUnplacedWorks`                                                                                                             | `works.int.spec.ts`, `shelves.int.spec.ts`                             |
| R-12             | `hooks/works/syncShelf.ts:syncWorkShelf`                                                                                                                   | `works.int.spec.ts` `AC-dom-23/24`                                     |
| R-15 (museo 3D)  | `hooks/museum/museum.ts` `removeAreaDoors` (`beforeDelete` de áreas)                                                                                       | `museum-area-delete.int.spec.ts` (AC-mg-16)                            |
| R-13, R-15       | solo funciones de dominio; `delete: nobody` hasta la Fase 6                                                                                                | `lifecycle.test.ts`, `usage.test.ts`                                   |
| R-16, R-17       | `access/visibility.ts:readAreas/readSeries/readShelves/readWorks`                                                                                          | `access.int.spec.ts` `AC-dom-40..46`                                   |
| R-18             | `hooks/visual-objects/assertRemovable.ts` (usos en `server/queries/usages.ts`, también `hall.museum`)                                                      | `visual-objects.int.spec.ts`, `museum-field.int.spec.ts`               |
| A-14             | `syncWorkShelf` → `planAreaChange`                                                                                                                         | `works.int.spec.ts` `AC-dom-25`                                        |
| A-31             | `validateShelfHook` → `assertWithinBounds`, `assertNoOverlap`                                                                                              | `shelves.int.spec.ts` `AC-dom-07/08/09`                                |
| A-41'            | `delete: nobody` en `Works.ts` y `Areas.ts`                                                                                                                | `content-model.int.spec.ts` `AC-dom-27`                                |
| A-11             | `hooks/shelves/reconcileItems.ts` (`beforeChange` de `shelves`) y `reconcileSeriesShelves` (`afterChange` de `series`) → `domain/series.ts:reconcileItems` | `shelves.int.spec.ts` `AC-dom-16/17`, `series.int.spec.ts` `AC-dom-18` |
| R-14             | `Areas.ts` `admin.baseFilter` → `lib/admin-filters.ts:hideArchivedByDefault`                                                                               | `admin-filters.test.ts`, `admin.e2e.spec.ts` `AC-cm-12`                |
| D-12, D-13, D-14 | solo dominio (consumidor: Fase 2/3)                                                                                                                        | `navigation/gallery/series.test.ts`                                    |
| `MEDIA_IN_USE`   | `hooks/media/assertRemovable.ts`                                                                                                                           | `media.int.spec.ts` `AC-dom-52`                                        |

## Cómo depurar

- Un 400 en el admin con un mensaje en español casi siempre es un `DomainError`: buscá `[domain-error] code=` en la consola de `pnpm dev` y el código en `src/domain/errors.ts`.
- `R-03_VIOLATION`: el estante está en un área distinta de la de la obra. `R-04/R-06_VIOLATION`: duplicado. `GRID_OVERLAP`: el estante (o su cartela) pisa a otro estante o a su cartela; el mensaje nombra cuál (AC-dom-09).
- Un 500 que no es de dominio: mirá la traza; un hook sin `req` suele aparecer como datos viejos o bloqueo.

## Trampas encontradas

- **`req` olvidado** = sale de la transacción (ver arriba). Es la trampa nº 1 de este proyecto.
- **`data: {}` en `refreshShelfLabels`:** funciona porque `validateShelfHook` ve que nada relevante cambió y `setShelfLabel` recalcula el label. Si agregás un campo al chequeo `same()`, revisá que esto no se rompa.
- **`like` en el slug** (`fields/slug.ts`): ver [`content-model.md`](content-model.md#trampas-encontradas).
- **Las FK `SET NULL` + `CHECK`:** borrar una serie sin el hook fallaría; está explicado en [`content-model.md`](content-model.md#garantías-a-nivel-base-de-datos).
- **A-11 (`items` de un estante):** `reconcileShelfItems` corre **último** en `beforeChange` (después de validar y de poner el label). Para estantes de serie lee `series.works` con `req`; para estantes de obra deja a lo sumo un item (el de su obra). Cuando cambian las obras de una serie, `reconcileSeriesShelves` (`afterChange`) vuelve a guardar sus estantes con `data: {}`, igual que `refreshShelfLabels` (comparten `resaveShelves`, todo con `req`). Ojo: los `items` ya no incluyen obras que salen de la serie; si una obra se quita y se vuelve a agregar, su escala/offset vuelven al valor por defecto.
- **R-14 (listado de áreas):** ver [`content-model.md`](content-model.md#trampas-encontradas). **R-13/R-15 como hooks** no existen todavía, salvo la puerta del museo 3D de R-15 (solo funciones de dominio; ver [`README.md`](README.md)).
