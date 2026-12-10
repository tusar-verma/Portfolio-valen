# Implementación: flujos de contenido en el lugar (servidor, subida y UI del editor)

> Spec: `docs/specs/content-flows.md` (aprobada 2026-12-09, AC-flow-01…43; AC-flow-44…46 de la [revisión de subidas](#revisión-de-subidas-2026-12-10)) · Tareas: P4.T2 (subida y piezas puras), P4.T3 (acciones), P4.T4 (UI del editor, sección [UI del editor](#ui-del-editor-p4t4)), P4.T5 (entradas desde fuera de la sala), P4.T6 (E2E y cierre de la fase, sección [E2E](#e2e-y-cierre-p4t6)).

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
| `src/server/content/search.ts`                 | Lectura: `searchWorks`, `listUnplaced`, `loadPlacementTarget`, `loadContentFormOptions`, `loadRoomEditState` (P4.T4); `normalizeSearch` (sin tildes).                                                                       |
| `src/server/content/log.ts`                    | `formatLog(action, event, fields)` → `[acción] evento key=value` (omite lo vacío).                                                                                                                                          |
| `src/server/layout/session-db.ts`              | `casAreaVersion` (extraído de `saveAreaLayout`, mismo SQL; ver [`layout-save.md`](layout-save.md)).                                                                                                                         |
| `src/lib/upload.ts`                            | Cliente: `checkFile`, `isAnimatedHeader`, `inspectFile`, `storageFilename` (nombre único), `uploadMedia` (modos `client`/`server`, XHR con progreso), `createUploadQueue` (2 en paralelo), `deleteMedia`.                   |
| `src/lib/media-url.ts`                         | `mediaFileURL` (el `generateFileURL` de storage-s3: base + carpeta + nombre, cada segmento codificado) y `MEDIA_URL_FIELDS` (= `Media.forceSelect`).                                                                        |
| `src/hooks/media/assertUploadSize.ts`          | `rejectOversizedUpload` (`beforeOperation` de `media`): tope de 60 MB también para la Local API y el `POST` de `clientUploads` (AC-flow-45).                                                                                |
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
- **Sin `disableRevalidate`, pero sin `'max'`:** las cascadas (archivar borra el estante, cambiar una serie re-guarda sus estantes en otras salas) siguen calculando sus etiquetas en los hooks; dentro de `runContentTx` el contexto lleva `collectTags` y `revalidateTags` solo las **junta**. El núcleo las devuelve en `cascadeTags` y la acción hace `updateTag` de `tags` + `cascadeTags` después del commit (P4.T6: con `revalidateTag(…, 'max')` en el `after()`, la etiqueta quedaba "vieja pero servible" y el visitante siguiente veía la sala vieja una vez; ver "Trampas").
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
loadRoomEditState({ areaId }) → AreaEditState   // P4.T4: recargar la sala tras un CONFLICT sin recargar la página
```

## Subida (`src/lib/upload.ts`)

- **`mode: 'client'`** (con R2): `POST /api/storage-s3-generate-signed-url` → `PUT` (XHR) a la URL firmada con los `headers` devueltos **salvo `Content-Length`** (cabecera prohibida en el navegador: la pone él; la firma la incluye igual y coincide) → `POST /api/media` multipart con `_payload = '{}'` y `file = JSON { clientUploadContext, collectionSlug, filename, mimeType, size }`. Durante este último paso la fase es `processing` (el servidor baja el original y genera los tamaños).
- **`filename` es el saneado que devuelve el servidor** (`signed.filename`): `addDataAndFileToRequest` compara el recibo firmado (`signedReceipt`) con ese nombre; con el original da 400 "Client upload reference does not match".
- **Nombre único antes de firmar** (`storageFilename`, I4): slug ASCII (sin tildes, minúsculas, `-`, ≤ 40) + sufijo de 6 `[a-z0-9]` (Web Crypto) + extensión del tipo (la del nombre si es válida para el tipo: `jpg`/`jpeg`; si no, la del tipo). Verificado en 3.94: al firmar, `resolveSignedURLKey` usa `getSafeFileName(getSanitizedUploadFilename(nombre))`; al crear, `generateFileData` vuelve a calcular `getSanitizedUploadFilename(file.name, ext)` + `getSafeFileName` (`ext` sale del nombre, o de los bytes si sharp procesa el original: solo en GIF/WebP animados → `gif`/`webp`, que coincide con la extensión del tipo). Con un nombre único las dos deduplicaciones no tienen con qué chocar y el `filename` del documento es el que se firmó (modo `server`: el multipart lleva ese nombre y `generateFileData` lo guarda tal cual).
- **Abortar:** la señal corta la URL firmada, el `PUT` y el multipart mientras sube; se revisa otra vez entre el `PUT` y el `POST /api/media`. Ese `POST` (y el multipart una vez enviado todo el cuerpo, fase `processing`) **no** se corta: el servidor crearía el documento igual. `uploadMedia` devuelve entonces `{ ok: true, media }` y quien llamó mira su señal y lo borra (`usePhotoUploads`).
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
| A-21' / A-22'          | `lib/upload.ts:uploadMedia`, `storageFilename`                                        | `upload.test.ts` AC-flow-22                                                             |
| A-20 / A-22' (URLs)    | `lib/media-url.ts:mediaFileURL` (`generateFileURL`), `Media.forceSelect`              | `media-url.test.ts`, `shared.test.ts`, `media-r2-urls.int.spec.ts` AC-flow-44           |
| Decisión 15 (servidor) | `hooks/media/assertUploadSize.ts:rejectOversizedUpload`                               | `media.int.spec.ts` AC-flow-45                                                          |
| A-04 (Vercel)          | `lib/env.ts` (`VERCEL` ⇒ `S3_*`)                                                      | `env.test.ts` AC-flow-46                                                                |
| A-30 / D-18            | `domain/grid.ts:findFreeSpot`, `domain/work-size.ts:defaultShelfSize`                 | `grid.test.ts` AC-flow-19, `work-size.test.ts` AC-flow-20                               |

## UI del editor (P4.T4)

Todo vive en el chunk del editor (`AreaEditorShell`, cargado con `next/dynamic` por `EditorEntry`): el visitante no baja nada (AC-edit-07). Sin `ContentFlowsProvider` (los tests de la Fase 3) el editor se ve igual que antes.

| Archivo (`src/components/editor/…`)                                                                 | Responsabilidad                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ContentFlows/ContentFlowsProvider.tsx`                                                             | El controlador: guarda (decisión 12), diálogo abierto, `apply` del resultado (`CONTENT_APPLIED` / CONFLICT → `loadRoomEditState` / R-04·R-06 → selecciona), modo ubicar, "Sin ubicar (N)", entradas `?ubicar=` y `?archivar=`, borradores en memoria. Único que llama a las acciones. |
| `ContentFlows/api.ts`                                                                               | `ContentApi` (acciones + `uploadMedia`/`inspectFile`/`deleteMedia`) y `serverContentApi`; los tests pasan dobles (`lib/content-test-render.tsx`).                                                                                                                                     |
| `ContentFlows/context.ts`                                                                           | Contexto liviano (`useOptionalContentFlows`) que leen `EditBar`, `ShelfPanel`, `AreaEditor` y `PlacingBanner`.                                                                                                                                                                        |
| `ContentFlows/geometry.ts`                                                                          | Puro: `occupiedOf`, `ghostAt`, `fitsAt`, `fitGrid`, `firstFree`, `visibleRow`, `parsePlaceParam`, `withoutPlaceParam`.                                                                                                                                                                |
| `ContentFlows/DirtyGate.tsx`                                                                        | "Tenés cambios sin guardar en la sala…" · `Guardar y seguir` · `Cancelar`.                                                                                                                                                                                                            |
| `AddHere/AddHere.tsx`                                                                               | `useAddGhost` (el fantasma que usa `GridEditor` con la prop `ghost`; su `onEmptyCell(rect)` es el gancho de la Fase 3) y `AddMenu` (cuatro opciones).                                                                                                                                 |
| `QuickForms/`                                                                                       | `WorkQuickForm`, `SeriesQuickForm`, `PhotoField` + `usePhotoUploads` (subidas), `WorkSearch` (combobox), `SeriesWorkList` (Reorder de Motion + ↑/↓/×), `SeriesWorksFields`, `FormActions`, `drafts.ts` (puro: motivos y entradas).                                                    |
| `SeriesWorksEditor/` · `ArchiveDialog/` · `UnplacedTray/` · `PlacingBanner/`                        | F-04 · F-07 · bandeja y selectores del menú · banner del modo ubicar.                                                                                                                                                                                                                 |
| `lib/ModalDialog.tsx`                                                                               | `<dialog>` modal común (`showModal`, `data-autofocus`, Esc → `onClose`, el foco vuelve).                                                                                                                                                                                              |
| `EditModeProvider/reducer.ts`                                                                       | `CONTENT_APPLIED` (reemplaza `baseline`, **reinicia el historial**, selecciona), `PLACE_START`/`PLACE_CANCEL` (`placing`, fuera del historial), `EditMessage.actions` ("Ubicar de nuevo", "Deshacer archivado").                                                                      |
| `GridEditor` · `AreaEditor` · `EditBar` · `ShelfPanel` · `AreaEditorShell` · `area/[slug]/page.tsx` | Prop `ghost` + `locked`; banner y teclado del modo ubicar; `Agregar…` y `Sin ubicar (N)`; `Obras de la serie…` y `Archivar obra…`; monta el proveedor; `uploadMode` = `usesR2(env) ? 'client' : 'server'`.                                                                            |

### Flujo

1. **Entrada.** "+ acá" (clic en el fantasma válido; solo sin estante elegido, para que el clic en un hueco siga soltando la selección), `Agregar…` (primer lugar libre desde la fila visible: `firstFree(occupied, 6×4, visibleRow)`), `Sin ubicar (N)`, `Ubicar de nuevo`, `Archivar obra…`, `Obras de la serie…`, `?ubicar=` / `?archivar=`. Todas pasan por `requireClean`.
2. **Sala con cambios.** `DirtyGate` → `save()` (el mismo de "Guardar"). Lo que sigue corre en un efecto **después del render** con la versión nueva (si corriera enseguida, la acción saldría con la versión vieja → CONFLICT).
3. **Lugar.** El fantasma es de 6 × 4 con la cartela debajo (2 filas: siempre se cuenta, más prudente que el servidor). Al confirmar, `fitGrid` adapta el lugar al tamaño real (`defaultShelfSize`: obra con la proporción de su primera foto, serie 12 × 4): ahí si entra, si no el primer lugar libre desde esa fila.
4. **Acción.** `apply(run, título, éxito)`: `room` = `{ areaId, expectedVersion: layoutVersion }` leído en ese momento. Éxito → `CONTENT_APPLIED { state, select, text, actions }` + relee "Sin ubicar". `CONFLICT` → `loadRoomEditState` → `CONTENT_APPLIED` con el aviso en `role="alert"`; el formulario se cierra y su borrador (con las fotos subidas) queda en el proveedor para reabrir. R-04/R-06 con `details.shelfId` en la sala → selecciona el existente. Otro error → `role="alert"` del formulario sin perder nada.
5. **Modo ubicar.** `PLACE_START { kind, id, title, size, restore }`. Para una obra se lee `loadPlacementTarget` (salvo desde la bandeja, que ya trae título y proporción): con estante en la sala → se selecciona ("ya está en esta sala"); de otra área → aviso; `restore` = estado `archived` (no el parámetro). Clic válido → `placeWork` / `restoreWork` / `placeSeries`; `Primer lugar libre`; `Restaurar sin ubicar` (`place: null`); `Esc`/`Cancelar`. Mientras dura: sin arrastre (`locked`), sin selección ni atajos.
6. **Entradas por URL.** Con `wide === true` (D-15: debajo de 1024 px el parámetro se queda en la URL), una sola vez: `parsePlaceParam(location.search)` → `history.replaceState` sin `ubicar`/`restaurar`/`archivar` → modo ubicar o `ArchiveDialog`. Log `[edit] entry action=place work=…`.

### Decisiones de implementación

- **`window.history.replaceState` en vez de `router.replace`** para sacar el parámetro: Next 16 sincroniza la API nativa con el router, y `router.replace` haría otra vuelta al servidor que volvería a renderizar el editor (el reducer ignora el `initial` nuevo). Leer `window.location.search` en un efecto equivale a `useSearchParams` acá (solo cliente) y no obliga a mockear `next/navigation` en todos los tests del editor.
- **`loadRoomEditState`** (acción de lectura nueva): la spec pide recargar la sala tras un CONFLICT **sin perder lo escrito**; recargar la página lo perdería. Mismo `requireEditor` primero y zod estricto (AC-flow-01, AC-flow-02).
- **Fotos en el borrador** (`PhotoItem[]`): las subidas son datos del formulario, el gancho solo las sube y actualiza por clave. Así sobreviven a un CONFLICT y la serie puede tener varias obras nuevas con su propia lista, todas en la misma cola de 2.
- **"Crear y abrir ficha completa"**: la pestaña se abre en el clic (`window.open('', '_blank')`) y se le pone la URL al terminar; si falla, se cierra. Abrirla después de esperar la bloquearía el navegador.
- **Sin animación del fantasma** (D-05: el editor no anima). El `Reorder` usa `transition: { duration: 0 }` con movimiento reducido.
- **Los selectores "Serie que ya existe" y "Obra sin ubicar de esta sala"** son la misma bandeja (`UnplacedTray mode="pick-*"`) y ubican directo en el lugar del menú. `listUnplaced` trae las series publicadas **y en borrador** (con `status`, nunca archivadas): el selector "Serie que ya existe" (F-05) muestra los borradores con su badge; la bandeja y su "(N)" (`countUnplaced`) cuentan solo las publicadas (P4.T6; la spec se aclaró).

### Dónde se aplica cada criterio

| AC                | Dónde                                                                            | Test                                                                                     |
| ----------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| AC-flow-23 (comp) | `QuickForms/usePhotoUploads.ts`, `PhotoField.tsx`, `WorkQuickForm.tsx`           | `QuickForms/WorkQuickForm.test.tsx`                                                      |
| AC-flow-24        | `reducer.ts` (`CONTENT_APPLIED`, `PLACE_*`)                                      | `EditModeProvider/reducer.test.ts`                                                       |
| AC-flow-25        | `ContentFlowsProvider.tsx:requireClean`, `DirtyGate.tsx`                         | `AddHere/AddHere.test.tsx`                                                               |
| AC-flow-26        | `AddHere.tsx:useAddGhost`, `geometry.ts:ghostAt/fitGrid`, `GridEditor` (`ghost`) | `AddHere.test.tsx`, `GridEditor.test.tsx`, `ContentFlows/geometry.test.ts`               |
| AC-flow-27        | `PlacingBanner.tsx`, `ContentFlowsProvider.tsx:enterPlacing/place`, `AreaEditor` | `PlacingBanner/PlacingBanner.test.tsx`                                                   |
| AC-flow-28        | `WorkQuickForm.tsx`, `drafts.ts:workBlockers`                                    | `WorkQuickForm.test.tsx`, `QuickForms/drafts.test.ts`                                    |
| AC-flow-29        | `SeriesQuickForm.tsx`, `WorkSearch.tsx`, `SeriesWorkList.tsx`                    | `QuickForms/SeriesQuickForm.test.tsx`                                                    |
| AC-flow-30        | `SeriesWorksEditor.tsx`, `ShelfPanel` (`Obras de la serie…`)                     | `SeriesWorksEditor/SeriesWorksEditor.test.tsx`                                           |
| AC-flow-31        | `ArchiveDialog.tsx`, `ContentFlowsProvider.tsx:submitArchive/undoArchive`        | `ArchiveDialog/ArchiveDialog.test.tsx`                                                   |
| AC-flow-32        | `UnplacedTray.tsx`, `EditBar` (`Sin ubicar (N)`), `reducer.ts:savedMessage`      | `UnplacedTray/UnplacedTray.test.tsx`, `reducer.test.ts`                                  |
| AC-flow-34 (sala) | `geometry.ts:parsePlaceParam`, `ContentFlowsProvider.tsx` (entrada)              | `PlacingBanner.test.tsx` (`?ubicar=…&restaurar=1`, R-04, D-15), `ArchiveDialog.test.tsx` |

El arrastre del `Reorder` (Motion) no se prueba en jsdom: lo cubre P4.T6 (E2E); el orden sin arrastre (↑/↓) sí.

## Entradas desde fuera de la sala (P4.T5)

Cuatro entradas llevan a la sala de la obra en modo ubicar o restaurar (decisión 1; AC-flow-33…36).

| Pieza                                                                                                 | Qué hace                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/place-path.ts`                                                                               | Puro: `parseWorkId`, `placeEnterHref`, `placeLoginHref`, `placeLandingHref`, `placeDestination`, `placeActions`, `restoreHref`. Todo el aterrizaje pasa por `safeReturnPath`. |
| `src/app/(frontend)/editar/ubicar/route.ts`                                                           | `GET /editar/ubicar?obra={id}[&restaurar=1]`: ver abajo.                                                                                                                      |
| `src/components/admin/PlaceInMuseum/PlaceInMuseum.tsx`                                                | Botones de la ficha de `works` (`admin.components.edit.beforeDocumentControls`, importMap regenerado).                                                                        |
| `src/components/museum/WorkPage/WorkEditActions.tsx` + `WorkEditSlot` en `obra/[slug]/page.tsx`       | Barra de la página de la obra en modo edición. `src/server/queries/work-edit.ts` lee id, estado y si tiene estante propio.                                                    |
| `src/components/museum/StoragePage/StorageEditActions.tsx` + `StorageEditSlot` en `deposito/page.tsx` | `Restaurar «X»` por obra del depósito en modo edición.                                                                                                                        |

**Contrato con el editor de la sala (P4.T4):** la ruta redirige (307, `Cache-Control: private, no-store`) a

```
/area/{slug}?ubicar=obra:{id}            # ubicar (publicada o borrador)
/area/{slug}?ubicar=obra:{id}&restaurar=1  # restaurar (archivada)
```

El editor lee `?ubicar=` en el cliente y lo saca de la URL (P4.T4: `window.history.replaceState`, ver [UI del editor](#ui-del-editor-p4t4)). `restaurar=1` lo decide el **estado real** de la obra (`placeDestination`), no el parámetro del pedido: una archivada siempre entra restaurando y una que no lo está nunca (el servidor rechazaría `restoreWork`).

**`/editar/ubicar`** (`[edit] place user=… work=… to=…`):

1. `obra` inválida (no es un entero positivo) con sesión → `/museo`; sin sesión → login con vuelta a `/museo`.
2. Sin sesión (`editorFromHeaders`) → 307 a `/admin/login?redirect=%2Feditar%2Fubicar%3Fobra%3D…` sin activar Draft Mode (`[edit] place-denied`).
3. Con sesión: `loadPlacementTarget({ workId })` (vuelve a validar la sesión y usa el acceso de la editora). `NOT_FOUND` u otro error → `/museo` (sin activar Draft Mode). Obra sin área o sin slug → `/museo`.
4. Si no, activa Draft Mode y redirige a la sala. El **área cerrada igual se abre**: la editora la ve (R-16).

**Admin:** `PlaceInMuseum` usa el documento **guardado** (`useDocumentInfo`). Sin guardar no muestra nada. `published`/`draft` → "Ubicar en su sala"; `archived` → "Restaurar y ubicar"; y "Ver en el museo" → `/obra/{slug}` **solo si está publicada** (`workMuseumHref`, P4.T6): la página de la obra es pública y cacheada y da 404 a un borrador o una archivada también con Draft Mode (el `CachedWork` lee sin usuario, R-16). Pasar por `/editar/entrar` no lo arreglaría; para ver un borrador está "Ubicar en su sala" (su sala, con su badge). Lo mismo en el panel del editor (`ShelfPanel`: "Ver en el museo" solo con la obra o serie publicada). Son `<a>`, sin `next/link` (un prefetch ejecutaría la ruta).

**Página de la obra y depósito:** son ranuras de servidor sin JS de cliente, hermanas del cascarón dentro de su propio `<Suspense>`. Leen `draftMode()` (en el prerender vale `false` sin volver dinámica la ruta), después `connection()` y `getEditor()` (A-50). Para el visitante devuelven `null`: la página sigue prerenderizada y no suma nada al paquete (AC-edit-07 / AC-area-11 siguen valiendo; no hace falta `next/dynamic` porque no hay componentes de cliente). La barra dice `Ubicar en su sala` (sin estante propio), `Ver en su sala` (con estante, R-04) o `Restaurar y ubicar` (archivada); ambas llevan a `/editar/ubicar`.

**`Archivar…` en la barra de la obra (P4.T6):** con estante propio (y no archivada), `WorkEditActions` suma `Archivar…` → `archiveHref(areaSlug, id)` = `/area/{slug}?archivar=obra:{id}` (Draft Mode ya está activo; pasa por `safeReturnPath`). `loadWorkEditEntry` devuelve también `areaSlug`. Sin estante propio no se ofrece (se archiva desde el admin).

| Regla / AC | Dónde                                                    | Test                                                                                         |
| ---------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| AC-flow-33 | `PlaceInMuseum.tsx`, `place-path.ts:placeActions`        | `PlaceInMuseum.test.tsx`, `place-path.test.ts`                                               |
| AC-flow-34 | `editar/ubicar/route.ts`, `place-path.ts`                | `route.test.ts` (unit, mocks), `place-path.test.ts`; E2E con el editor en P4.T6              |
| AC-flow-35 | `WorkEditActions.tsx`, `StorageEditActions.tsx`, páginas | `WorkEditActions.test.tsx`, `StorageEditActions.test.tsx`; visitante sin barra: E2E en P4.T6 |
| AC-flow-36 | la sala (P4.T4) conserva `?ubicar=` bajo 1024 px         | E2E en P4.T6                                                                                 |

## Cómo depurar

- Logs del editor (P4.T4): `[edit] entry action=place|archive work=…` (entrada por URL), `[content] action-failed` (la acción lanzó: red caída; el formulario muestra "Revisá la conexión").
- Logs: `[createWorkAt] start area=7 expected=3 user=1 images=2` · `[createWorkAt] ok area=7 work=41 shelf=88 version=5 ms=120` · `[placeWork] conflict area=7 expected=3 current=5` · `[archiveWork] error code=WORK_PUBLISH_NO_IMAGES area=7` · `[restoreWork] error code=INTERNAL message=… cause=…` · `[createWorkAt] update-tag-failed tag=works message=…` · `[auth] unauthorized action=createWorkAt` · `[upload] cleanup-failed media=9 status=400`.
- Las cascadas dejan sus propios logs en el mismo pedido: `[bumpLayoutVersion] shelf=… areas=…`, `[syncWorkShelf] work=… deleted=1 reason=archived`, `[reconcileSeriesShelves] series=… shelves=…`.
- Errores posibles: `CONFLICT` (otra pestaña o el admin cambió la sala, o un pedido repetido) → recargar con `state`/`loadAreaEditState`; `GRID_OVERLAP` / `GRID_OUT_OF_BOUNDS` (el lugar ya no está libre); `R-03/R-04/R-06_VIOLATION` (`details.shelfId` para seleccionar el existente); `WORK_PUBLISH_NO_IMAGES`; `SERIES_PUBLISH_EMPTY`; `INVALID_INPUT` con `details.limit`, `details.media`, `details.works`, `details.areaId` o `details.issues`.

## Trampas encontradas

- **Foto subida desde el navegador que no se ve en la sala (2026-12-10, prueba del dueño con R2).** Con `clientUploads`, storage-s3 guarda el archivo y sus tamaños en una carpeta `_objectKey` (`<uuid>/foto.png`), y su `afterRead` rearma cada URL con `prefix` + `_objectKey`. `fetchMedia` (`MEDIA_SELECT` en `src/server/queries/shared.ts`) y la búsqueda de obras pedían solo algunos campos: sin `prefix`/`_objectKey` en el `select`, la URL salía sin la carpeta → 404 en R2 (en el admin se veía bien porque lee el documento entero). Arreglo: los dos campos en ambos `select`; después (revisión de subidas, I3) los fuerza la colección (`Media.forceSelect`) y hay un test de integración con R2 activo (`media-r2-urls.int.spec.ts`). Sin R2 el hook no existe y no se nota en los demás tests.
- **Un error dentro de `payload.create`/`update` ya mata la transacción** (las operaciones de Payload llaman a `killTransaction(req)` en su `catch`). No se puede "atrapar y seguir": por eso todo lo que puede fallar por datos (medios, áreas, obras elegidas, límites) se valida **antes** de la primera escritura, y R-04/R-06 traen `details.shelfId` desde el dominio (`validateUniqueness`) en vez de buscarlo después.
- **El orden de cada estante de serie es propio (D-14):** `updateSeriesWorks` cambia el orden de la serie; un estante en otra sala conserva el suyo para las obras que siguen y agrega las nuevas al final (`reconcileItems`).
- **Archivada que ya era de la serie (decisión 8):** se conserva al guardar la serie; agregar una archivada nueva es `INVALID_INPUT`. Sin esto, una serie con un miembro archivado no se podría volver a guardar desde el editor.
- **Búsqueda sin tildes** se filtra en JS (`normalizeSearch`): Postgres no trae `unaccent` y no vale una extensión para cientos de obras.
- **`'use server'` solo exporta funciones async** (los tipos se borran). Los ayudantes (`start`, `writeAction`) quedan sin exportar.

## Revisión de subidas (2026-12-10)

Revisión del flujo de P4.T2 contra el código de Payload 3.94.2 / storage-s3 / plugin-cloud-storage. Se arregló lo urgente; lo diferido está en [`docs/todo.md`](../todo.md) ("Deuda técnica de las subidas", UP-I5 y UP-M1…M7), nombrado en su fase de `docs/plan.md`.

| ID            | Causa                                                                                                                                                                                                                                                                                                                              | Arreglo                                                                                                                                                                                                                                                                                | Test                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| I1            | El `AbortController` de cada foto se creaba recién al **arrancar** la subida: `discardUploads`/Quitar solo abortaban las que corrían; las que esperaban en la cola (o se estaban revisando) se subían igual → `media` huérfanos. Abortar en "Procesando…" cortaba el `POST /api/media` pero el servidor creaba el documento igual. | El controlador nace al elegir la foto (`track` en `usePhotoUploads.ts`); una tarea con la señal abortada no arranca. `uploadMedia` no corta el `POST /api/media` (ni el multipart con el cuerpo ya enviado) y devuelve el `media`; el gancho, si su señal está abortada, lo borra.     | `WorkQuickForm.test.tsx` (AC-flow-23: cola, revisión, "Procesando…"), `upload.test.ts` (AC-flow-23) |
| I2            | `generateFileURL` armaba `${MEDIA_URL}/${prefix}/${filename}` sin codificar: un espacio rompía el `srcset`, un `#` daba 404.                                                                                                                                                                                                       | `mediaFileURL` codifica cada segmento (igual que el `generateURL` propio de storage-s3).                                                                                                                                                                                               | `media-url.test.ts`, `media-r2-urls.int.spec.ts` (AC-flow-44)                                       |
| I3            | Cada consulta tenía que acordarse de `prefix`/`_objectKey` en su `select` (ya falló una vez) y sin `filename` la URL principal salía de la columna `url` guardada (vieja si cambia el dominio de medios).                                                                                                                          | `Media.forceSelect = MEDIA_URL_FIELDS` (`prefix`, `_objectKey`, `filename`; soportado en 3.94: `sanitizeSelect({ forceSelect })` en las operaciones) y un solo `MEDIA_SELECT` exportado de `queries/shared.ts`, usado también por las miniaturas de `content/search.ts`.               | `shared.test.ts`, `media-r2-urls.int.spec.ts`                                                       |
| I4            | Dos fotos con el mismo nombre en paralelo: la URL firmada deduplica contra la base y el `create` deduplica otra vez (`getSafeFileName`); si la primera ya se creó, la segunda queda como `foo-1.jpg` en el documento y `uuid/foo.jpg` en R2 → original 404 y objeto huérfano.                                                      | `storageFilename` antes de pedir la URL firmada (y en el multipart).                                                                                                                                                                                                                   | `upload.test.ts` (AC-flow-22)                                                                       |
| M3 (servidor) | El tope de 60 MB solo lo exigían la URL firmada y el multipart; la Local API y el `POST` de `clientUploads` (tamaño declarado por el cliente) no.                                                                                                                                                                                  | `rejectOversizedUpload` (`beforeOperation`): el mayor entre declarado, bytes y archivo temporal; 413 `MEDIA_TOO_LARGE` en español (el cliente ya traduce 413 → `TOO_LARGE`). El original igual ya se bajó de R2: que R2 exija el `Content-Length` firmado queda por comprobar (UP-M3). | `media.int.spec.ts` (AC-flow-45)                                                                    |
| M4            | En Vercel sin `S3_*` los medios irían al disco efímero de la función.                                                                                                                                                                                                                                                              | `env.ts`: con `VERCEL` definida, `S3_BUCKET` obligatoria (mensaje claro).                                                                                                                                                                                                              | `env.test.ts` (AC-flow-46)                                                                          |
| M6 (parte)    | `deleteMedia` ignoraba `apiBase`.                                                                                                                                                                                                                                                                                                  | Tercer parámetro `apiBase` (por defecto `/api`).                                                                                                                                                                                                                                       | `upload.test.ts`                                                                                    |

**Test con R2 sin R2** (`tests/int/media-r2-urls.int.spec.ts`): pone `S3_*` falsas (endpoint `http://127.0.0.1:9`) **antes** de importar `payload.config.ts` (lee el entorno al cargarse) e inicia Payload con `getPayload({ key: 'r2-urls' })`. Inserta los medios con `payload.db.create` (con `_objectKey`, sin pasar por el adaptador) y limpia con `TRUNCATE`: nada habla con el bucket. Comprueba además que la config con R2 registra `/storage-s3-generate-signed-url` (parte barata de UP-M7).

### Al actualizar Payload (lista de verificación de las subidas)

`src/lib/upload.ts` reimplementa el protocolo de `clientUploads` (el handler oficial es un provider de React del admin; ver ADR-0002, "Nota 2026-12-10"). Antes de subir de versión cualquier `@payloadcms/*`:

1. Releer en `node_modules` y comparar con este documento: `storage-s3/dist/generateSignedURL.js` (cuerpo y respuesta: `filename`, `clientUploadContext`, `headers`), `storage-s3/dist/client/S3ClientUploadHandler.js` (qué manda el admin), `payload/dist/utilities/addDataAndFileToRequest.js` (forma de `file`, recibo, comparación de `filename`), `plugin-cloud-storage/dist/utilities/resolveSignedURLKey.js` y `payload/dist/uploads/generateFileData.js` (deduplicación del nombre y extensión), `plugin-cloud-storage/dist/hooks/afterRead.js` (argumentos de `generateFileURL`).
2. Que `forceSelect` siga en `CollectionConfig` y lo apliquen `find`/`findByID` (`sanitizeSelect`).
3. `pnpm test:int tests/int/media-r2-urls.int.spec.ts tests/int/media.int.spec.ts` y `pnpm test:unit src/lib`.
4. Una subida real en el preview con R2 (o el contrato de UP-M7 cuando exista): foto con espacios y tildes en el nombre, dos con el mismo nombre a la vez, cancelar con una en cola.

## E2E y cierre (P4.T6)

Todos los `flow-*.e2e` corren en el proyecto en serie `serial-flow` (escritorio, después de los públicos); cada spec con su usuario (`flow*User` en `seedUser.ts`) y sus salas (`seedEditRoom`, ACTIVAS cuando el visitante tiene que ver algo). Ayudas en `tests/helpers/flow.ts` (ver [`testing.md`](testing.md)). Las fotos se suben de verdad (modo `server`, PNG de 1×1) con un prefijo propio que `cleanupUploads` borra.

| AC                      | Test                                                         | Qué recorre                                                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-flow-37 (+24)        | `flow-create-work.e2e.spec.ts`                               | "+ acá" en una celda → Obra nueva → foto → Crear: estante donde se eligió, elegido, Deshacer apagado; recargar; el visitante que ya tenía la sala en caché la ve en la primera visita; `/obra/{slug}` 200; Salir              |
| AC-flow-25, AC-flow-43  | `flow-create-work.e2e.spec.ts`                               | sala con cambios → `Agregar…` → "Guardar y seguir" → menú → F-01 entero con el teclado                                                                                                                                        |
| AC-flow-38              | `flow-series.e2e.spec.ts`                                    | serie con una obra de otra área (buscador) + una nueva (con foto), reordenada con ↑; la nueva sin estante y en "Sin ubicar"; "Serie que ya existe" en otra sala; el visitante la ve en las dos y en su página                 |
| AC-flow-39              | `flow-series.e2e.spec.ts`                                    | `Obras de la serie…`: agregar (buscador), quitar, ↑ con el teclado → la página de la serie y el estante del visitante cambian; la quitada sigue publicada                                                                     |
| AC-flow-40              | `flow-place.e2e.spec.ts`                                     | quitar estante + Ctrl+S → `Ubicar de nuevo` → clic en un lugar → el visitante la ve                                                                                                                                           |
| AC-flow-34              | `flow-place.e2e.spec.ts`                                     | `/editar/ubicar` sin sesión → login → modo ubicar sin el parámetro; obra inexistente → `/museo`; R-04: con estante, se elige                                                                                                  |
| AC-flow-36              | `flow-place.e2e.spec.ts`                                     | 1023 px: conserva `?ubicar=`, "Editá desde una computadora", sin `Agregar…`/bandeja/banner; 1024 px: aparece el modo ubicar                                                                                                   |
| AC-flow-35              | `flow-place.e2e.spec.ts`                                     | barra de la obra: `Ver en su sala` y `Archivar…` (abre el `ArchiveDialog` en su sala con el estante elegido; Esc no archiva); el visitante sin barra                                                                          |
| AC-flow-33              | `flow-place.e2e.spec.ts`, `flow-archive-restore.e2e.spec.ts` | ficha del admin: publicada → "Ubicar en su sala" + "Ver en el museo"; borrador → sin "Ver en el museo"; archivada → solo "Restaurar y ubicar"                                                                                 |
| AC-flow-41              | `flow-archive-restore.e2e.spec.ts` (proyecto `serial-flow`)  | archivar con depósito → `/deposito`; `Deshacer archivado` → mismo lugar; `Restaurar` del depósito → `Primer lugar libre`; archivar sin depósito → no está; admin "Restaurar y ubicar" → `Restaurar sin ubicar` → "Sin ubicar" |
| AC-flow-42              | `flow-conflict.e2e.spec.ts`                                  | (1) cambios sin guardar + obra creada en otra pestaña → `Guardar` da CONFLICT; (2) acción con la versión vieja → aviso, sala recargada, el formulario se reabre con el título y la foto                                       |
| AC-flow-43              | `flow-a11y.e2e.spec.ts`                                      | axe sin violaciones serias con el menú, `WorkQuickForm`, `SeriesQuickForm`, la bandeja, `ArchiveDialog`, `SeriesWorksEditor`, "cambios sin guardar" y en modo ubicar; Esc cierra y el foco vuelve; F-03 solo con teclado      |
| AC-edit-07 / AC-area-11 | `budget.e2e.spec.ts` (sin cambios)                           | el chunk del editor sigue fuera del paquete del visitante                                                                                                                                                                     |

**Por qué `serial-flow`:** varias salas de esos specs son ACTIVAS (el visitante tiene que ver lo creado) y cada acción de contenido —también en una sala deshabilitada— sube `layoutVersion` del área, cuyo hook invalida `hall`: el hall se regenera con las puertas de las salas de prueba y `hall.e2e` / `visibility.e2e` cuentan puertas (la primera corrida completa lo mostró: 7 puertas en vez de 3; con los de sala deshabilitada en `desktop`, 4: el hall regenerado traía la sala activa de `edit-flow`). Además archivar con depósito suma una obra a `/deposito`, que `storage.e2e` cuenta. El proyecto va después de `serial-live`; al terminar, `cleanupEditRoom` borra salas y obras.

**Integración cerrada en P4.T6:** `Archivar…` en la barra de la obra (arriba), "Ver en el museo" solo con la obra publicada, el selector de F-05 con las series en borrador, y un test de integración de `loadRoomEditState` (`tests/int/content-room-state.int.spec.ts`: la acción real con las cabeceras simuladas, `requireEditor` primero, `INVALID_INPUT`, la misma forma que `loadAreaEditState`, `NOT_FOUND`). CI corre `pnpm trace --strict`.

### Bugs que encontraron los E2E

- **Sala pública vieja una vez después de crear (A-15', AC-flow-37).** El visitante que ya tenía la sala en caché la veía sin la obra nueva en la primera visita. Causa: los hooks de Payload mandaban `revalidateTag(tag, 'max')` dentro de un `after()`, es decir **después** del `updateTag` de la acción; para la misma etiqueta, la invalidación `'max'` (stale-while-revalidate) quedaba última y la página pasaba de "vencida" a "vieja pero servible". `saveAreaLayout` no lo sufría porque pasa `disableRevalidate`. Arreglo: `runContentTx` pone `collectTags` en el contexto, `revalidateTags` solo junta, el núcleo devuelve `cascadeTags` y la acción hace `updateTag` de todo (tests: `revalidate.test.ts`, `content.test.ts` AC-flow-16, `content-create.int.spec.ts`).
- **"Restaurar sin ubicar" avisaba el éxito como error** (AC-flow-41): sin lugar la acción no trae `state`, el editor recarga la sala con `reloadRoom`, que siempre dejaba el texto con tono `error` (`role="alert"`). Ahora `reloadRoom` recibe el tono, la selección y los botones; el éxito va como aviso normal. Test: `PlacingBanner.test.tsx` (F-08 decisión 11).
- **`ArchiveDialog`: `aria-required` en un `fieldset`** (axe, crítico: `aria-allowed-attr`). Ahora el `fieldset` es `role="radiogroup"` (ahí `aria-required` vale y anuncia la elección obligatoria). Test: `ArchiveDialog.test.tsx` AC-flow-31.
