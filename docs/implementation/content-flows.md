# Implementación: flujos de contenido en el lugar (servidor y subida)

> Spec: `docs/specs/content-flows.md` (aprobada 2026-12-09, AC-flow-01…43) · Tareas: P4.T2 (subida y piezas puras), P4.T3 (acciones). La UI del editor (P4.T4), las entradas desde fuera de la sala (P4.T5) y los E2E (P4.T6) todavía no están.

## Archivos

| Archivo                                        | Responsabilidad                                                                                                                                                                                                             |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/actions/content.ts`                | `'use server'`, delgadas: `requireEditor` primero → `run*` del núcleo → `updateTag` de cada etiqueta después del commit → resultado sin `tags`. 7 de escritura + 4 de lectura. Nunca lanzan.                                |
| `src/server/content/input.ts`                  | Esquemas zod **estrictos** de cada acción (`parse*Input`) → `ActionError('INVALID_INPUT', …, { issues })`. Solo forma.                                                                                                      |
| `src/server/content/room-tx.ts`                | `runContentTx` (transacción + CAS + `state`), `toContentFailure` (error → código), `parseOrFail`, tipos `ContentResult` / `ReadResult` / `ContentErrorCode`.                                                                |
| `src/server/content/helpers.ts`                | Dentro de la transacción: `assertRoomHasSpace` (`maxShelvesPerArea`), `assertSeriesSize` (`maxItemsPerShelf`), `assertImages`, `assertAreasOpen`, `findWorks`/`requireWork`, `createWork`, `createShelf`.                   |
| `src/server/content/series-shared.ts`          | `resolveSeriesWorks`: valida obras elegidas y nuevas ANTES de escribir y crea las nuevas en orden (F-02, F-04).                                                                                                             |
| `src/server/content/create-work.ts`            | F-01 `createWorkAt`.                                                                                                                                                                                                        |
| `src/server/content/create-series.ts`          | F-02 `createSeriesAt`.                                                                                                                                                                                                      |
| `src/server/content/place.ts`                  | F-03 `placeWork`, F-05 `placeSeries`.                                                                                                                                                                                       |
| `src/server/content/series-works.ts`           | F-04 `updateSeriesWorks`.                                                                                                                                                                                                   |
| `src/server/content/archive.ts` · `restore.ts` | F-07 `archiveWork` (devuelve `previousGrid` para "Deshacer archivado") · F-08 `restoreWork`.                                                                                                                                |
| `src/server/content/search.ts`                 | Lectura: `searchWorks`, `listUnplaced`, `loadPlacementTarget`, `loadContentFormOptions`; `normalizeSearch` (sin tildes).                                                                                                    |
| `src/server/content/log.ts`                    | `formatLog(action, event, fields)` → `[acción] evento key=value` (omite lo vacío).                                                                                                                                          |
| `src/server/layout/session-db.ts`              | `casAreaVersion` (extraído de `saveAreaLayout`, mismo SQL; ver [`layout-save.md`](layout-save.md)).                                                                                                                         |
| `src/lib/upload.ts`                            | Cliente: `checkFile`, `isAnimatedHeader`, `inspectFile`, `uploadMedia` (modos `client`/`server`, XHR con progreso), `createUploadQueue` (2 en paralelo), `deleteMedia`.                                                     |
| `src/lib/upload-limits.ts`                     | Tipos aceptados (`ACCEPTED_IMAGE_TYPES` = `Media.upload.mimeTypes`), aviso 25 MB foto / 3 MB animación, tope `MAX_UPLOAD_BYTES` = 60 MB (decisión 15). Lo usan `Media`, `payload.config.ts` (`upload.limits`) y el cliente. |
| `src/domain/grid.ts` · `work-size.ts`          | `findFreeSpot(occupied, size, fromY?, text?)` + `occupiedCells` (A-30, AC-flow-19) · `defaultShelfSize` (D-18, AC-flow-20). Ver [`domain.md`](domain.md).                                                                   |

## Flujo de datos (escritura)

```
createWorkAt(input)                                  // actions/content.ts
  1. requireEditor('createWorkAt')                   // A-50: sin sesión → UNAUTHORIZED, no lee nada
  2. runCreateWorkAt({ payload, user, raw })         // content/create-work.ts
       parseOrFail → parseCreateWorkAtInput          // zod estricto → INVALID_INPUT
       createWorkAtCore → runContentTx({ room, body })  // content/room-tx.ts
         a. createLocalReq({ user, context: { contentAction } }) + initTransaction
         b. casAreaVersion(transactionDb, areaId, expected)   // 0 filas → NOT_FOUND o CONFLICT (currentVersion)
         c. getLimits(payload, req)
         d. body: assertRoomHasSpace → assertImages → createWork → createShelf  (req, user, overrideAccess:false)
            hooks de shelves: validateShelf (R-02…R-06, A-31) · reconcileItems · bumpLayoutVersion (+1 otra vez)
         e. commitTransaction
         f. state = loadAreaEditState(slug)          // fuera de la transacción
       catch → killTransaction → toContentFailure    // DomainError/APIError con data.code → su código; otro → INTERNAL
  3. for (t of tags) updateTag(t)                    // después del commit (A-15'); un fallo se loguea, no cambia el ok
  4. return { ok, data, state }                      // sin tags
```

- **La versión puede subir más de 1** (el CAS + cada escritura de estantes por su hook). El cliente nunca la calcula: toma `state.area.layoutVersion`.
- **Sin `alreadySaved`:** repetir una creación con la versión vieja es `CONFLICT` (no crea dos).
- **Sin `disableRevalidate`:** las cascadas (archivar borra el estante, cambiar una serie re-guarda sus estantes en otras salas) mandan sus etiquetas desde los hooks, después del commit; la acción suma las de la tabla de la spec.
- **Lectura:** `requireEditor` → parseo → núcleo con `overrideAccess: false` + `user` (la editora ve borradores y archivadas). Sin transacción ni caché.

## Firmas (lo que llama la UI de P4.T4)

```ts
createWorkAt({ room, grid, work: { title, images, date?, technique?, shortDescription?, draft? } })
  → { workId, workSlug, shelfId }
createSeriesAt({ room, grid, series: { title, shortDescription?, works: Array<{ id } | { new: NewWork & { areaId } }> } })
  → { seriesId, seriesSlug, shelfId, createdWorkIds }
placeWork({ room, grid, workId }) → { shelfId }
placeSeries({ room, grid, seriesId }) → { shelfId }
updateSeriesWorks({ seriesId, works, room? }) → { works: number[], createdWorkIds }
archiveWork({ workId, showInStorage, room? }) → { removedShelfId, previousGrid }
restoreWork({ workId, place: { room, grid } | null }) → { shelfId }
// todas: Promise<{ ok: true; data; state: AreaEditState | null } | { ok: false; code; message; details? }>
searchWorks({ q, exclude?, limit? ≤ 20 }) → { works: SearchHit[] }        // id, title, status, area, thumbUrl, aspect
listUnplaced({ areaId }) → { works: UnplacedWork[] (con series), series: UnplacedSeries[] }
loadPlacementTarget({ workId }) → { id, title, status, area { id, slug, name }, thumbUrl, aspect, shelfId }
loadContentFormOptions() → { areas: { id, name }[] }
```

## Subida (`src/lib/upload.ts`)

- **`mode: 'client'`** (con R2): `POST /api/storage-s3-generate-signed-url` → `PUT` (XHR) a la URL firmada con los `headers` devueltos **salvo `Content-Length`** (cabecera prohibida en el navegador: la pone él; la firma la incluye igual y coincide) → `POST /api/media` multipart con `_payload = '{}'` y `file = JSON { clientUploadContext, collectionSlug, filename, mimeType, size }`. Durante este último paso la fase es `processing` (el servidor baja el original y genera los tamaños).
- **`filename` es el saneado que devuelve el servidor** (`signed.filename`): `addDataAndFileToRequest` compara el recibo firmado (`signedReceipt`) con ese nombre; con el original da 400 "Client upload reference does not match".
- **`mode: 'server'`** (sin R2): un `POST /api/media` multipart (XHR); al terminar de subir avisa `processing`.
- Errores en español: `TYPE`, `TOO_LARGE` (cliente, 413 o "size limit" del servidor), `NETWORK`, `REJECTED` (401/403 → "tu sesión venció"), `ABORTED` (`signal`).
- **Tope en el servidor:** `upload.limits.fileSize` en `payload.config.ts`. `storage-s3` lo lee para firmar con `Content-Length` (R2 rechaza otro tamaño) y el multipart corta (`abortOnLimit`, por defecto `true` en 3.94).
- **¿Animado?** GIF siempre; WebP si su cabecera `VP8X` tiene el bit de animación o un bloque `ANIM` (`inspectFile` lee 64 bytes).

## Dónde se aplica cada regla

| ID                     | Dónde (archivo:función)                                                               | Test                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| R-01 / A-13            | `create-work.ts`, `create-series.ts`, `restore.ts` (obra + estante en `runContentTx`) | `tests/int/content-create.int.spec.ts` (`R-01: …`), `content-series`, `content-archive` |
| R-03                   | `helpers.ts:createWork` (área de la sala); hook `validateShelf` en `placeWork`        | `content-create` AC-flow-03, `content-place` AC-flow-11                                 |
| R-04 / R-06            | hook `validateShelf` (`details.shelfId` del existente)                                | `content-place` AC-flow-10/11                                                           |
| R-05 / R-08            | `placeSeries` (cualquier sala), `resolveSeriesWorks` (obras de cualquier área)        | `content-place` AC-flow-10, `content-series` AC-flow-08                                 |
| R-09                   | `series-shared.ts:resolveSeriesWorks` (obras nuevas sin estante)                      | `content-series` AC-flow-08                                                             |
| R-10 / A-11 / D-14     | `series-works.ts` + hook `reconcileSeriesShelves`                                     | `content-series` AC-flow-12                                                             |
| R-11                   | `search.ts:listUnplacedCore`                                                          | `content-read` AC-flow-18, `content-archive` AC-flow-15                                 |
| R-12                   | `archive.ts` + hook `syncWorkShelf`; `restore.ts`                                     | `content-archive` AC-flow-14/15                                                         |
| A-44'                  | `room-tx.ts:runContentTx` + `session-db.ts:casAreaVersion`                            | AC-flow-05 en `content-create`, `content-place`, `content-series`, `content-archive`    |
| A-50                   | `actions/content.ts:start` (`requireEditor` primero)                                  | `src/server/actions/content.test.ts` AC-flow-01                                         |
| A-15'                  | `actions/content.ts:writeAction` (`updateTag` después del commit)                     | `content.test.ts` AC-flow-16; `tags` de cada núcleo en los int                          |
| A-23 / A-23' / dec. 15 | `lib/upload.ts:checkFile`, `upload-limits.ts`, `payload.config.ts` (`upload.limits`)  | `src/lib/upload.test.ts` AC-flow-21                                                     |
| A-21' / A-22'          | `lib/upload.ts:uploadMedia`                                                           | `upload.test.ts` AC-flow-22                                                             |
| A-30 / D-18            | `domain/grid.ts:findFreeSpot`, `domain/work-size.ts:defaultShelfSize`                 | `grid.test.ts` AC-flow-19, `work-size.test.ts` AC-flow-20                               |

## Cómo depurar

- Logs: `[createWorkAt] start area=7 expected=3 user=1 images=2` · `[createWorkAt] ok area=7 work=41 shelf=88 version=5 ms=120` · `[placeWork] conflict area=7 expected=3 current=5` · `[archiveWork] error code=WORK_PUBLISH_NO_IMAGES area=7` · `[restoreWork] error code=INTERNAL message=… cause=…` · `[createWorkAt] update-tag-failed tag=works message=…` · `[auth] unauthorized action=createWorkAt` · `[upload] cleanup-failed media=9 status=400`.
- Las cascadas dejan sus propios logs en el mismo pedido: `[bumpLayoutVersion] shelf=… areas=…`, `[syncWorkShelf] work=… deleted=1 reason=archived`, `[reconcileSeriesShelves] series=… shelves=…`.
- Errores posibles: `CONFLICT` (otra pestaña o el admin cambió la sala, o un pedido repetido) → recargar con `state`/`loadAreaEditState`; `GRID_OVERLAP` / `GRID_OUT_OF_BOUNDS` (el lugar ya no está libre); `R-03/R-04/R-06_VIOLATION` (`details.shelfId` para seleccionar el existente); `WORK_PUBLISH_NO_IMAGES`; `SERIES_PUBLISH_EMPTY`; `INVALID_INPUT` con `details.limit`, `details.media`, `details.works`, `details.areaId` o `details.issues`.

## Trampas encontradas

- **Un error dentro de `payload.create`/`update` ya mata la transacción** (las operaciones de Payload llaman a `killTransaction(req)` en su `catch`). No se puede "atrapar y seguir": por eso todo lo que puede fallar por datos (medios, áreas, obras elegidas, límites) se valida **antes** de la primera escritura, y R-04/R-06 traen `details.shelfId` desde el dominio (`validateUniqueness`) en vez de buscarlo después.
- **El orden de cada estante de serie es propio (D-14):** `updateSeriesWorks` cambia el orden de la serie; un estante en otra sala conserva el suyo para las obras que siguen y agrega las nuevas al final (`reconcileItems`).
- **Archivada que ya era de la serie (decisión 8):** se conserva al guardar la serie; agregar una archivada nueva es `INVALID_INPUT`. Sin esto, una serie con un miembro archivado no se podría volver a guardar desde el editor.
- **Búsqueda sin tildes** se filtra en JS (`normalizeSearch`): Postgres no trae `unaccent` y no vale una extensión para cientos de obras.
- **`'use server'` solo exporta funciones async** (los tipos se borran). Los ayudantes (`start`, `writeAction`) quedan sin exportar.
