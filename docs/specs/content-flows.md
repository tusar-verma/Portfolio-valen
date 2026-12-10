# Spec: flujos de contenido en el lugar (F-01…F-08)

> Tarea(s): P4.T1 (esta spec), P4.T2…P4.T6 · Estado: **aprobada** (2026-12-09, decisiones del dueño al final)
> IDs cubiertos: F-01, F-02, F-03, F-04, F-05, F-06, F-07, F-08, F-09 (fuera de alcance), R-01, R-03, R-04, R-05, R-06, R-08, R-09, R-10, R-11, R-12, R-16, A-11, A-13, A-15', A-21', A-22', A-23', A-25, A-30, A-31, A-40, A-42, A-44', A-50, D-14, D-15, D-16, D-18
> Relacionadas: `edit-mode.md` (el editor donde viven los formularios), `layout-save.md` (el CAS y el patrón de acción), `domain-rules.md`, `page-storage.md`, `page-work.md`, ADR-0002 (subidas), `docs/implementation/{editor,layout-save,hooks-and-access}.md`

**Por qué una sola spec y no una por flujo (`flow-F-xx`, como decía el plan):** los siete flujos comparten casi todo —el mismo patrón de acción (sesión → forma → transacción → CAS de la sala → escrituras con `req` → commit → caché), la misma regla con los cambios sin guardar del editor, la misma subida de archivos y los mismos puntos de entrada—. Separarlos repetiría ese contrato siete veces y lo haría divergir. Acá hay una parte común y después una sección por flujo con su ID (`### F-01 …`), así `pnpm trace` encuentra cada F-xx en esta spec. Los criterios usan el prefijo `AC-flow-NN`.

## Comportamiento

La artista, **en modo edición y en la sala de un área** (D-15: solo ≥ 1024 px; la sala principal y la entrada son de la Fase 5), puede:

- **crear una obra** en un lugar libre de la sala, con sus fotos (F-01);
- **crear una serie** con obras que ya existen (de cualquier área, R-08) y/o obras nuevas, y ubicarla (F-02);
- **ubicar** una obra que no tiene estante en su sala (F-03, R-09), o una serie que ya existe en otra sala más (F-05, R-06);
- **cambiar las obras de una serie** (agregar, quitar, ordenar) desde su estante (F-04, R-10);
- **archivar** una obra, eligiendo si va al depósito (F-07, R-12), y **restaurarla** eligiendo dónde vuelve (F-08).

Quitar un estante (F-06) ya existe (Fase 3); esta fase agrega cómo **volver a ubicar** lo que quedó sin estante. El borrado definitivo (F-09) es de la Fase 6.

Todo lo que se crea o se mueve acá se escribe **al confirmar el formulario**, en una sola transacción, y no pasa por "Guardar" de la sala: el layout de la sala (mover, redimensionar) sigue con su guardado explícito (A-42). Por eso los formularios piden que la sala **no tenga cambios sin guardar** (ver "Cambios sin guardar").

## Parte común

### Dónde vive cada cosa

| Pieza                                                            | Dónde                                                                                                                                          |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Acciones (`'use server'`, delgadas)                              | `src/server/actions/content.ts`                                                                                                                |
| Núcleo de cada acción (recibe `payload` y la editora; int tests) | `src/server/content/{create-work,create-series,place,series-works,archive,restore,search}.ts` (+ `helpers.ts`, `series-shared.ts`, `log.ts`)   |
| Esquemas de entrada (zod estricto)                               | `src/server/content/input.ts`                                                                                                                  |
| Transacción de sala compartida (`runContentTx`)                  | `src/server/content/room-tx.ts`; el CAS se extrae de `save-area-layout.ts` a `casAreaVersion` en `src/server/layout/session-db.ts` (mismo SQL) |
| Subida de archivos (cliente)                                     | `src/lib/upload.ts` + `src/lib/upload-limits.ts` (P4.T2)                                                                                       |
| Funciones puras nuevas                                           | `findFreeSpot(…, fromY, text?)` y `occupiedCells` en `src/domain/grid.ts`; `defaultShelfSize` en `src/domain/work-size.ts`                     |
| UI del editor                                                    | `src/components/editor/{AddHere,QuickForms,SeriesWorksEditor,ArchiveDialog,UnplacedTray,PlacingBanner}/`                                       |
| Entradas desde fuera de la sala                                  | ruta `GET /editar/ubicar`, `src/components/admin/PlaceInMuseum/`, barra de la obra y del depósito en modo edición                              |

### Patrón de las acciones de escritura

Igual que `saveAreaLayout` (`layout-save.md`), en este orden:

```
accion(input)                                        // src/server/actions/content.ts
  1. user = await requireEditor('<acción>')          // A-50: PRIMERO; sin sesión → UNAUTHORIZED sin leer nada
  2. parsed = parse<Acción>Input(input, limits)      // zod estricto → INVALID_INPUT
  3. result = await <acción>Core({ payload, user, input: parsed })
  4. if (result.ok) for (t of result.tags) updateTag(t)   // DESPUÉS del commit (A-15')
  5. return result                                   // nunca lanza hacia el cliente

<acción>Core → runContentTx({ payload, user, action, room, body: async (tx) => { … } })
  a. req = createLocalReq({ user, context: { contentAction: '<acción>' } }); initTransaction(req)
  b. si hay sala (room): CAS
       UPDATE areas SET layout_version = layout_version + 1, updated_at = now()
       WHERE id = $areaId AND layout_version = $expectedVersion RETURNING layout_version
     en la conexión de la transacción (transactionDb, AC-save-17). 0 filas → NOT_FOUND o CONFLICT.
  c. lecturas y chequeos (con req)
  d. escrituras con la Local API: req, user, overrideAccess: false (A-50, convención 5)
  e. commitTransaction(req)
  f. state = loadAreaEditState(sala) fuera de la transacción (si hay sala)
  catch: killTransaction(req) → DomainError / APIError de un hook → su código; otro → INTERNAL
```

- **Una transacción por acción.** Obra + estante, serie + obras nuevas + estante, restaurar + estante: todo o nada (A-13, R-01).
- **CAS de la sala (A-44').** Toda acción que toca una sala abierta en el editor manda `room: { areaId, expectedVersion }` (la `layoutVersion` del editor). El CAS sube la versión una vez y bloquea la fila; las escrituras de estantes después la suben otra vez por su hook (`bumpLayoutVersion`, sin `context.layoutSave`). **La versión puede subir más de 1**: el cliente no la calcula, la toma del `state` que devuelve la acción. Así otra pestaña con la misma sala abierta recibe `CONFLICT` al guardar, y una acción repetida con la versión vieja (doble clic, reintento) también: **no hay camino `alreadySaved`** (crear no es idempotente; ver "Conflictos").
- Las acciones que no salen de una sala (archivar desde el admin, por ejemplo) no mandan `room` y no hacen CAS; los hooks de `shelves` suben la versión de las salas que tocan, como hoy.
- **Caché (A-15'):** a diferencia de `saveAreaLayout`, las acciones de contenido **no** pasan `disableRevalidate`: sus escrituras disparan cascadas en hooks (archivar borra el estante, cambiar una serie re-guarda sus estantes en otras salas) y los hooks ya saben qué etiquetas mandar (`revalidateTag(…, 'max')` después del commit). Además, la acción llama a `updateTag` después del commit para las etiquetas de lo que la editora va a mirar enseguida (tabla de abajo): el visitante siguiente ve lo nuevo en la primera visita. Invalidar de más es inocuo.
- **Límites:** `getLimits(payload)` (`site.limits`). Crear un estante en una sala que ya tiene `maxShelvesPerArea` → `INVALID_INPUT` con `details.limit`. Las obras de una serie no pueden pasar de `maxItemsPerShelf` (cada estante de la serie tendría un item por obra).

| Acción              | `updateTag` después del commit                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `createWorkAt`      | `area:{sala}`, `work:{nueva}`, `works`                                                                                                 |
| `createSeriesAt`    | `area:{sala}`, `series:{nueva}`, `series-list`, `works`, `work:{id}` de cada obra nueva, `area:{a}` de sus áreas                       |
| `placeWork`         | `area:{sala}`, `work:{id}`                                                                                                             |
| `placeSeries`       | `area:{sala}`, `series:{id}`                                                                                                           |
| `updateSeriesWorks` | `series:{id}`, `series-list`, `works`, `work:{id}` de cada obra agregada o quitada, `area:{a}` de cada sala con un estante de la serie |
| `archiveWork`       | `work:{id}`, `works`, `storage`, `area:{su área}`                                                                                      |
| `restoreWork`       | `work:{id}`, `works`, `storage`, `area:{su área}`                                                                                      |

### Contrato común

```ts
// src/server/content/input.ts — piezas compartidas (todas z.strictObject: una clave de más es INVALID_INPUT)
const id = z.number().int().min(1)
const grid = z.strictObject({ x: int(0), y: int(0), w: int(1), h: int(1) }) // A-31: x + w ≤ 24 lo valida el dominio
const room = z.strictObject({ areaId: id, expectedVersion: int(0) })
const text = (max: number) => z.string().trim().max(max)

const newWork = z.strictObject({
  title: text(200).min(1),
  images: z.array(id).min(1).max(20), // ids de `media` ya subidos (P4.T2); el orden es el de la galería
  date: z.strictObject({ year: int(0).max(9999).nullable(), circa: z.boolean() }).optional(), // ver decisión 4
  technique: text(200).optional(),
  shortDescription: text(1000).optional(), // D-16: descriptor corto (la cartela)
  draft: z.boolean().optional(), // ver decisión 5
})

// Resultado de toda acción de escritura
type ContentResult<T> =
  | { ok: true; data: T; state: AreaEditState | null; tags: string[] } // `state` = loadAreaEditState de la sala, si hubo sala
  | { ok: false; code: ContentErrorCode; message: string; details?: Record<string, unknown> }

type ContentErrorCode =
  | ActionErrorCode // 'UNAUTHORIZED' | 'INVALID_INPUT' | 'NOT_FOUND' | 'INTERNAL' (src/server/errors.ts)
  | 'CONFLICT' // A-44'
  | 'GRID_OUT_OF_BOUNDS'
  | 'GRID_OVERLAP' // el estante nuevo (o su cartela) pisa otro
  | 'R-02_VIOLATION' // kind ↔ obra/serie (no debería pasar: la acción arma el estante)
  | 'R-03_VIOLATION'
  | 'R-04_VIOLATION'
  | 'R-05_VIOLATION'
  | 'R-06_VIOLATION'
  | 'WORK_PUBLISH_NO_IMAGES'
  | 'SERIES_PUBLISH_EMPTY'
```

- **No hay códigos nuevos**: todos existen en `DomainErrorCode` o `ActionErrorCode`. `tags` no viaja al cliente (la acción lo saca antes de devolver).
- Los `media` de `images` tienen que existir y ser imágenes (`mimeType` `image/*`): si no, `INVALID_INPUT` con `details.media`.
- Las imágenes nuevas entran todas con rol `principal` en el orden elegido (la galería, D-13, las ordena por rol y después por ese orden); los roles y epígrafes se cambian en el admin.
- Los textos de `message` están en español y se muestran tal cual. `INTERNAL` manda solo un mensaje genérico (como AC-save-18).

**Logs** (`[acción] key=value`, Q-05):

- `[createWorkAt] start area=7 expected=3 user=1 images=2`
- `[createWorkAt] ok area=7 work=41 shelf=88 version=5 ms=120`
- `[placeWork] conflict area=7 expected=3 current=5`
- `[archiveWork] error code=WORK_PUBLISH_NO_IMAGES work=41`
- `[auth] unauthorized action=createWorkAt` (de `requireEditor`)

### Cambios sin guardar del editor (dirty)

Las acciones de contenido escriben estantes de la sala, así que **suben `layoutVersion`**. Si la sala tuviera cambios de layout sin guardar, después de crear algo el "Guardar" daría `CONFLICT` y la artista perdería esos cambios. Por eso:

1. Con la sala **sin cambios** (`dirty = false`), los formularios abren directo.
2. Con la sala **con cambios**, cualquier entrada a un flujo ("+ acá", "Ubicar", "Archivar…", "Obras de la serie…") abre primero el diálogo **"Tenés cambios sin guardar en la sala. Guardalos antes de seguir."** `Guardar y seguir` (guarda con `saveAreaLayout`; si sale bien, abre el formulario; si falla, muestra el error y no abre nada) · `Cancelar`. (Decisión 12.)
3. Mientras un formulario está abierto, el layout no se puede editar (el formulario es un `<dialog>` modal).
4. Al terminar bien una acción, el editor toma el `state` que devuelve como **punto de partida nuevo**: `CONTENT_APPLIED { state, select }` reemplaza `baseline`, **reinicia el historial** (deshacer no deshace una creación: no hay estado anterior coherente con la base) y selecciona el estante nuevo. El mensaje lo dice: "Creaste «X». Para sacarla de la sala, quitá su estante." (Decisión 13.)
5. El borrador local (`edit:area:{id}:v{version}`) no se toca: con la sala limpia no hay borrador, y la versión nueva tiene otra clave.

### Conflictos

`CONFLICT` en una acción de contenido (otra pestaña o el admin cambió la sala, o el mismo pedido llegó dos veces): el formulario se cierra **sin perder lo escrito** (queda en memoria), el editor recarga la sala con `loadAreaEditState` y avisa "La sala cambió desde que la abriste; la recargamos. Revisá si «X» ya está y, si no, probá de nuevo." Las imágenes subidas se conservan para reintentar. El botón de confirmar se deshabilita mientras la acción corre, así un doble clic no llega a mandarla dos veces.

### Subidas (P4.T2, A-21', A-22', A-23', ADR-0002)

Las fotos se suben **antes** de la acción, cada una como un documento de `media`, con el mismo protocolo que usa el admin de Payload 3.94 (verificado en `node_modules`: `@payloadcms/storage-s3/dist/client/S3ClientUploadHandler.js` y `payload/dist/utilities/addDataAndFileToRequest.js`). `src/lib/upload.ts` (cliente, sin React) expone:

```ts
uploadMedia(file: File, opts: { mode: 'client' | 'server'; signal?: AbortSignal;
  onProgress?: (p: { phase: 'uploading' | 'processing'; loaded: number; total: number }) => void })
  : Promise<{ ok: true; media: { id: number; thumbUrl: string | null; width: number; height: number } }
          | { ok: false; code: 'TYPE' | 'TOO_LARGE' | 'NETWORK' | 'REJECTED' | 'ABORTED'; message: string }>
checkFile(file: { name: string; type: string; size: number }, opts?: { animated?: boolean })
  : { ok: true; warning?: string } | { ok: false; code: 'TYPE' | 'TOO_LARGE'; message: string }
inspectFile(file: File): Promise<ReturnType<typeof checkFile>> // lee la cabecera: ¿animado? y llama a checkFile
createUploadQueue(concurrency = 2): { add<T>(task: () => Promise<T>): Promise<T> }
deleteMedia(id: number): Promise<boolean> // best-effort, al cancelar
```

- **¿Animado?** (`isAnimatedHeader(bytes, mimeType)`, pura): un GIF cuenta siempre como animado (un GIF fijo de más de 3 MB es raro y el aviso no bloquea); un WebP, si su cabecera `VP8X` tiene la marca de animación o trae un bloque `ANIM`. `inspectFile` lee solo los primeros 64 bytes.

- **`mode: 'client'`** (con R2): `POST /api/storage-s3-generate-signed-url` `{ collectionSlug: 'media', filename, filesize, mimeType }` (cookie de sesión) → `PUT` del archivo a la URL firmada con **XHR** (fetch no informa el progreso de subida) → `POST /api/media` multipart con `_payload` = `{}` y `file` = JSON `{ clientUploadContext, collectionSlug: 'media', filename, mimeType, size }`. El servidor descarga el original de R2 y genera `thumb`/`shelf`/`detail` con sharp (A-22'): esa fase se muestra como "Procesando…" (4–6 s por foto grande, ADR-0002).
- **`mode: 'server'`** (sin R2: local, CI, e2e): `POST /api/media` multipart con el archivo (XHR para el progreso). Sin el límite de 4,5 MB de Vercel porque solo corre fuera de Vercel.
- El modo lo decide el **servidor** (`usesR2(env)`) y llega como prop al editor; el cliente no adivina.
- **Tipos:** los de `Media.upload.mimeTypes` (JPEG, PNG, WebP, GIF, AVIF; sin SVG). Otro tipo → `TYPE` sin subir nada.
- **Pesos:** aviso (no bloquea) por encima de **25 MB** en fotos (§13) y de **3 MB** en GIF/WebP animado (A-23); bloqueo por encima de **60 MB** (`MAX_UPLOAD_BYTES`, decisión 15). El tope también va en el servidor (`upload.limits.fileSize` de Payload: la URL firmada lo exige y el multipart corta, A-50 "restringidas a tipo y tamaño"; y el hook `rejectOversizedUpload` de `media` para la Local API y el `POST` de `clientUploads`, AC-flow-45).
- **Varias a la vez:** hasta 2 subidas en paralelo; cada una con su barra; una que falla no corta las demás y se puede reintentar o quitar.
- **Nombre en el almacenamiento** (revisión de subidas, I4): el archivo viaja con `storageFilename(nombre, tipo)` = slug ASCII + sufijo al azar + extensión del tipo (`Mi Foto.JPG` → `mi-foto-k3x9a1.jpg`); el nombre original solo se muestra en el formulario. Payload deduplica el nombre al firmar y otra vez al crear: con dos "IMG_0001.jpg" en paralelo las dos deduplicaciones podían divergir (original 404 + objeto huérfano).
- **Abortar** (quitar una foto o cancelar el formulario): cada foto tiene su `AbortController` desde que se elige, así se frenan también las que esperan en la cola o se están revisando. Hasta mandar el `POST /api/media` se corta todo; desde ahí no (el servidor crearía el documento igual): vuelve el `media` y el formulario lo borra.
- **Cuándo se sube:** al elegir el archivo (la artista escribe el título mientras sube). Si cancela el formulario, el cliente borra lo que subió (`DELETE /api/media/{id}`, best-effort: `guardMediaDelete` lo permite porque nadie lo usa). Lo que quede huérfano lo limpia `cleanup:orphans` (P6.T5) y aparece en "medios sin usar" (P6.T1).
- **Sin `alt`:** A-25 (si falta, `<ArtImage>` usa el título de la obra); se agrega en el admin.

### "+ acá" y el estante nuevo (A-30, A-31, D-18)

- **Dónde aparece** (decisión 2): al pasar el mouse por celdas vacías de la grilla, un **fantasma** del estante nuevo (tamaño por defecto, con su cartela abajo) sigue al puntero encajado en la grilla, con un botón "+ acá". Si no entra ahí (pisa un estante, una cartela o se sale de las 24 columnas), el fantasma se marca y el clic no hace nada. Usa el gancho `onEmptyCell(rect)` que dejó la Fase 3 en `GridEditor`.
- **Sin mouse:** botón **"Agregar…"** en la `EditBar`; ubica el fantasma en el **primer lugar libre desde la fila visible arriba** (`findFreeSpot(occupied, size, fromY)`, A-30) y abre el mismo menú.
- **Menú:** `Obra nueva` (F-01) · `Serie nueva` (F-02) · `Serie que ya existe` (F-05) · `Obra sin ubicar de esta sala` (F-03).
- **Tamaño por defecto** (`defaultShelfSize`, puro): alto 4 filas (`DEFAULT_SHELF_ROWS`); ancho 6 columnas para una obra (o el mínimo de D-18 si la obra es más ancha: `minShelfColumns` con escala 1 y la proporción de su primera imagen), 12 para una serie; nunca más de 24. La cartela arranca `auto` + `below` (como hoy en `Shelves`), así que si la obra o serie tiene descripción corta ocupa 2 filas debajo y cuenta para los choques (AC-dom-09).
- **Después de crear**, el estante nuevo queda seleccionado: la artista lo mueve, lo agranda o ajusta la obra con lo de la Fase 3 y guarda con "Guardar" (eso sí es layout).
- El servidor vuelve a validar límites y choques (hook `validateShelfHook` con `checkOverlap`) y la cantidad de estantes (`maxShelvesPerArea`). El ancho mínimo de D-18 lo asegura el cliente, igual que en `saveAreaLayout`.

### Modo "ubicar" (F-03, F-08)

Cuando hay que elegir dónde va algo que ya existe (una obra sin ubicar, una obra que se restaura), el editor entra en **modo ubicar**:

- Banner arriba de la grilla (`PlacingBanner`, `role="status"`): "Elegí dónde va «X»: hacé clic en un lugar libre." · `Primer lugar libre` · `Cancelar`.
- El fantasma tiene el tamaño por defecto de esa obra; clic en un lugar válido → `placeWork` (o `restoreWork` con lugar). `Esc` o `Cancelar` salen sin escribir nada.
- No entra al historial (como `SELECT`). Mientras dura, no se puede editar el layout.
- Si la obra **ya tiene** estante en la sala (R-04), no se entra en modo ubicar: se selecciona su estante y se avisa "«X» ya está en esta sala".
- Se entra: desde el menú "+ acá" → `Obra sin ubicar de esta sala`; desde la bandeja **"Sin ubicar"**; desde el mensaje que deja quitar un estante; o llegando con `?ubicar=obra:{id}` (ver "Entradas desde fuera de la sala"). El editor lee `?ubicar=` en el cliente (`useSearchParams`) y lo saca de la URL con `router.replace` (recargar no repite la acción).

### Bandeja "Sin ubicar" y el aviso de F-06 (R-11)

- En la `EditBar`, **"Sin ubicar (N)"** abre una lista de las obras **publicadas** del área de esta sala **sin estante propio** (`findUnplacedWorks` filtrado por área; las que están en alguna serie dicen "también en «Serie»", R-09). Cada una con miniatura y `Ubicar` (modo ubicar). También las **series publicadas sin estante en esta sala**, con `Ubicar` (F-05). (Decisión 1.) Las series en **borrador** no cuentan para "(N)" ni aparecen en la bandeja (todavía no se muestran: no están "sin ubicar"); sí en el selector "Serie que ya existe" del menú, con su badge (F-05).
- Al guardar con estantes quitados, el mensaje "«X» quedó sin ubicar" (Fase 3) cambia sus links: **`Ubicar de nuevo`** (modo ubicar en esta sala, sin navegar) + `Abrir en el admin`. Es el pedido del dueño: desde el aviso se vuelve a crear el estante.
- La lista se lee con una acción de lectura (`listUnplaced({ areaId })`, `requireEditor` primero) al abrir la bandeja y después de cada acción; no viaja en `AreaEditState` (no agranda la carga del editor).

### Entradas desde fuera de la sala (pedido del dueño)

La Fase 3 dejó al modo edición entrando **solo desde el admin**. Para F-03/F-08 hacen falta entradas que lleven a la sala de la obra en modo ubicar. Se agrega:

- **Ruta `GET /editar/ubicar?obra={id}[&restaurar=1]`** (Route Handler, junto a `/editar/entrar`): `payload.auth`; sin sesión → `/admin/login?redirect=…` (igual que `entrar`). Con sesión: lee la obra (área y su slug) con la editora; activa Draft Mode; redirige (307) a `/area/{slug}?ubicar=obra:{id}[&restaurar=1]`. Obra inexistente → `/museo`. Log `[edit] place user=… work=…`. Así el admin no necesita conocer el slug del área.
- **Admin, ficha de la obra** (`beforeDocumentControls` de `works`, componente `PlaceInMuseum`, mismo estilo que `EditAreaInMuseum`; `pnpm generate:importmap`): solo con el documento guardado. `published`/`draft` → **"Ubicar en su sala"**; `archived` → **"Restaurar y ubicar"** (`&restaurar=1`). Más **"Ver en el museo"** → `/obra/{slug}` (lo que `edit-mode.md` dejó para la Fase 4), **solo si la obra está publicada**: la página de la obra es pública y cacheada y da 404 a un borrador o una archivada también con Draft Mode (R-16); para verlas, "Ubicar en su sala" abre su sala, donde se ven con su badge (precisión de P4.T6). Son `<a>` sin prefetch. Si la obra ya tiene estante, la sala abre con ese estante seleccionado. (Adelanta de P6.T4 lo mínimo: decisión 1.)
- **Página de la obra en modo edición** (`/obra/[slug]`, hoy con la barra "solo navegación"): una ranura propia dentro del `<Suspense>` de la página (no en el layout, que no conoce la obra) suma a la barra `Ubicar en su sala` (sin estante propio) o `Ver en su sala` (con estante), y `Archivar…` (F-07) cuando tiene estante propio: lleva a `/area/{slug}?archivar=obra:{id}` (Draft Mode ya está activo), que abre el `ArchiveDialog` en su sala con ese estante elegido. Sin estante propio se archiva desde el admin.
- **Depósito en modo edición** (`/deposito`): cada obra muestra `Restaurar` → `/editar/ubicar?obra={id}&restaurar=1`. Solo están ahí las obras con `showInStorage`; las demás se restauran desde el admin.
- **Debajo de 1024 px (D-15):** las entradas llevan igual a la sala, que dice "Editá desde una computadora" y no ofrece "+ acá", bandeja ni modo ubicar. El parámetro `?ubicar=` se conserva en la URL hasta que el editor aparezca.

## Flujos

### F-01 Crear obra (`createWorkAt`, R-01, A-13)

1. "+ acá" → `Obra nueva` → `WorkQuickForm` (modal).
2. Campos (decisión 4): **Título\***, **Fotos\*** (varias; arrastrar o elegir; se suben al elegirlas, con progreso; se reordenan con ↑/↓ y la primera es la de la cartela y el estante), Año + "aproximado", Técnica, Descripción corta (con la ayuda de D-16 "es el texto de la cartela; si no entra, se recorta"). A-25: `Crear` se habilita con título y al menos una foto **ya subida**.
3. `Crear` → `createWorkAt`. `Crear y abrir ficha completa` → lo mismo y, si sale bien, abre `/admin/collections/works/{id}` en pestaña nueva ("Más datos", decisión 6).
4. Éxito: el estante nuevo aparece seleccionado; mensaje "Creaste «X»".

```ts
createWorkAt(input: { room: Room; grid: Grid; work: NewWork })
  : Promise<ContentResult<{ workId: number; workSlug: string; shelfId: number }>>
```

Servidor: CAS → contar estantes de la sala (límite) → validar `media` → `payload.create('works', { title, area: room.areaId /* R-03 */, status: draft ? 'draft' : 'published', images, date, technique, shortDescription })` (el hook exige imágenes para publicar: `WORK_PUBLISH_NO_IMAGES`) → `payload.create('shelves', { area, kind: 'work', work, grid, text: { mode: 'auto', anchor: 'below' } })` (los hooks validan R-02…R-04, A-31 y reconcilian `items` = la obra con escala 1) → commit. Si el estante falla (por ejemplo `GRID_OVERLAP` porque otra pestaña ocupó ese lugar), **no queda la obra** (R-01).

### F-02 Crear serie (`createSeriesAt`, R-07, R-08, R-09)

1. "+ acá" → `Serie nueva` → `SeriesQuickForm` (modal).
2. Campos: **Título\***, Descripción corta, y la lista **Obras de la serie\*** (al menos una, orden = orden de la serie, R-07):
   - `Buscar obra…`: buscador por título (`searchWorks`), obras de **cualquier área** (R-08), sin archivadas; las borradores con su badge (decisión 8). Las que ya están en la lista no aparecen.
   - `Obra nueva`: una fila con Título\*, Fotos\* y **Área** (por defecto la de esta sala; se puede elegir otra, R-08) (decisión 7). No reciben estante propio (R-09).
   - Reordenar arrastrando (`Reorder` de Motion) o con ↑/↓; quitar con ×.
3. `Crear` → `createSeriesAt`. Éxito: estante de serie seleccionado; si las obras no entran a lo ancho, es el carrusel (D-17).

```ts
createSeriesAt(input: {
  room: Room
  grid: Grid
  series: { title: string; shortDescription?: string; works: Array<{ id: number } | { new: NewWork & { areaId: number } }> }
}): Promise<ContentResult<{ seriesId: number; seriesSlug: string; shelfId: number; createdWorkIds: number[] }>>
```

Servidor, en una transacción: CAS → límites (`maxShelvesPerArea`; obras ≤ `maxItemsPerShelf`) → existen las obras elegidas y no están archivadas (`INVALID_INPUT`) → crear cada obra nueva (`published` salvo `draft`) → `payload.create('series', { title, shortDescription, status: 'published', works: [ids en orden] })` (`SERIES_PUBLISH_EMPTY` si quedara vacía) → estante `kind: 'series'` en la sala (R-05; `items` en el orden de la serie, `maxVisible` vacío = todas) → commit.

### F-03 Ubicar una obra en su sala (`placeWork`, R-03, R-04, R-09)

Entradas: bandeja "Sin ubicar", menú "+ acá", aviso de F-06, y desde fuera (`/editar/ubicar`). Siempre en la sala **del área de la obra** (R-03): ese es el lugar que abre `/editar/ubicar`; en otra sala, la bandeja no la lista.

```ts
placeWork(input: { room: Room; grid: Grid; workId: number })
  : Promise<ContentResult<{ shelfId: number }>>
```

Servidor: CAS → la obra existe (`NOT_FOUND`) → no está archivada (`INVALID_INPUT`: "Está archivada: restaurala primero") → `payload.create('shelves', …)`; el hook rechaza otra área (`R-03_VIOLATION`) y un segundo estante (`R-04_VIOLATION`; la acción agrega `details.shelfId` del existente para que el editor lo seleccione). Una obra en borrador se puede ubicar (queda con su badge, R-16).

### F-04 Cambiar las obras de una serie (`updateSeriesWorks`, R-10, A-11, D-14)

1. En el `ShelfPanel` de un estante de serie, junto a los controles de la Fase 3 ("Obras visibles" y el **orden de este estante**, D-14), un botón **`Obras de la serie…`** abre `SeriesWorksEditor` (modal).
2. Lista con el **orden de la serie** (página de la serie y flechas de D-12), rotulado así para no confundirlo con el orden del estante (decisión 9). Agregar (buscador o `Obra nueva`, como en F-02), quitar (×: "sale de la serie; la obra no se archiva ni se borra", R-10), reordenar (arrastre o ↑/↓).
3. `Guardar la serie` → `updateSeriesWorks`. Las obras agregadas aparecen **al final** del orden de cada estante de la serie (AC-dom-13); las quitadas salen de todos sus estantes (A-11).

```ts
updateSeriesWorks(input: {
  seriesId: number
  works: Array<{ id: number } | { new: NewWork & { areaId: number } }>
  room?: Room // si se edita desde una sala: CAS de esa sala
}): Promise<ContentResult<{ works: number[]; createdWorkIds: number[] }>>
```

Servidor: CAS (si hay sala) → la serie existe (`NOT_FOUND`) → límite `maxItemsPerShelf` → las obras elegidas existen y no están archivadas, salvo las archivadas que **ya** eran de la serie (decisión 8; si no, `INVALID_INPUT` con `details.works`) → crear las obras nuevas → `payload.update('series', { works })` (una serie publicada no puede quedar vacía: `SERIES_PUBLISH_EMPTY`). El hook `reconcileSeriesShelves` re-guarda **todos** los estantes de la serie (en todas las salas, con `req`): sus `items` se reconcilian y cada sala sube su `layoutVersion` (otra pestaña con esa sala abierta recibe `CONFLICT` al guardar, que es lo correcto).

El admin sigue pudiendo cambiar `Series.works` en su ficha (mismos hooks).

### F-05 Ubicar una serie en esta sala (`placeSeries`, R-05, R-06)

"+ acá" → `Serie que ya existe` → selector de series **sin estante en esta sala** (publicadas y borradores con badge; no archivadas). También desde la bandeja "Sin ubicar".

```ts
placeSeries(input: { room: Room; grid: Grid; seriesId: number })
  : Promise<ContentResult<{ shelfId: number }>>
```

Servidor: CAS → la serie existe y no está archivada → `payload.create('shelves', { kind: 'series', series, … })`; el índice único `(area, series)` / el hook rechazan un segundo estante en la misma sala (`R-06_VIOLATION`, con `details.shelfId`). Puede estar en cualquier sala (R-05).

### F-06 Quitar estante (Fase 3) → volver a ubicar

Sin cambios en quitar (`edit-mode.md`, AC-edit-33). Lo nuevo es la salida: el aviso de "quedó sin ubicar" ofrece `Ubicar de nuevo` (F-03 o F-05 en esta sala) y la obra queda en la bandeja.

### F-07 Archivar obra (`archiveWork`, R-12)

1. Desde el `ShelfPanel` de un estante de obra (`Archivar obra…`) o la barra de la página de la obra en modo edición.
2. `ArchiveDialog` (modal, foco inicial en `Cancelar`): "Archivar «X»: sale de esta sala y deja de verse en sus series (sigue en ellas y vuelve al restaurarla)." Elección **obligatoria** (decisión 10): `Mostrarla en el depósito` / `No mostrarla`. `Archivar` · `Cancelar`.
3. Éxito: el estante desaparece de la grilla; mensaje con `Deshacer archivado` (llama a `restoreWork` con el mismo lugar mientras el mensaje está a la vista; ver decisión 11).

```ts
archiveWork(input: { workId: number; showInStorage: boolean; room?: Room })
  : Promise<ContentResult<{ removedShelfId: number | null; previousGrid: Grid | null }>>
```

Servidor: CAS (si hay sala) → `payload.update('works', { status: 'archived', showInStorage })`; el hook `syncWorkShelf` borra el estante propio (R-12, con `req`) y su hook sube la versión. La membresía en series no cambia: las series la ocultan (R-12, `visibleWorksOfSeries`). Archivar una obra ya archivada solo cambia `showInStorage`.

### F-08 Restaurar obra (`restoreWork`, R-12)

Entradas: `Restaurar` en el depósito (modo edición) y `Restaurar y ubicar` en el admin, que llevan a `/editar/ubicar?obra={id}&restaurar=1` → la sala de su área en **modo ubicar** con el banner "Restaurar «X»: elegí dónde vuelve" · `Primer lugar libre` · `Restaurar sin ubicar` · `Cancelar` (decisión 11).

```ts
restoreWork(input: { workId: number; place: { room: Room; grid: Grid } | null })
  : Promise<ContentResult<{ shelfId: number | null }>>
```

Servidor, en una transacción: CAS (si hay lugar) → la obra está `archived` (si no, `INVALID_INPUT`) → `payload.update('works', { status: 'published' })` (sin imágenes: `WORK_PUBLISH_NO_IMAGES`, no cambia nada) → si hay lugar, el estante (como `placeWork`). Vuelve sola a sus series (R-12). Sale del depósito (R-16). `showInStorage` queda como estaba (vuelve a valer si se archiva de nuevo). Con `place: null` queda publicada sin estante y aparece en "Sin ubicar".

### F-09 Borrar definitivamente

**Fuera de alcance** (P6.T2, zona de peligro del admin, R-13/R-15).

## Acciones de lectura

Mismo inicio (`requireEditor` primero, zod estricto), sin transacción ni caché:

| Acción                                 | Devuelve                                                                                                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `searchWorks({ q, exclude?, limit? })` | hasta `limit` (≤ 20) obras no archivadas cuyo título contiene `q` (sin distinguir mayúsculas ni tildes), con `id`, título, área, estado, miniatura y proporción |
| `listUnplaced({ areaId })`             | obras publicadas del área sin estante propio (con las series publicadas en que están) y series publicadas o en borrador (con `status`) sin estante en esa sala  |
| `loadPlacementTarget({ workId })`      | lo que necesita el modo ubicar: título, estado, área, proporción de la primera imagen, miniatura y `shelfId` propio si ya tiene                                 |
| `loadContentFormOptions()`             | áreas no archivadas (`id`, nombre) para el selector de área de las obras nuevas                                                                                 |

## Accesibilidad

- Formularios y diálogos en `<dialog>` modal (como `ConflictDialog`): foco inicial en el primer campo (en `ArchiveDialog`, en `Cancelar`), foco atrapado, `Esc` cierra (si hay subidas en curso, pregunta), el foco vuelve a quien lo abrió.
- Cada campo con `<label>`; obligatorios con `aria-required` y el motivo de `Crear` deshabilitado en texto visible ("Falta el título", "Falta al menos una foto").
- Subidas: `<progress>` por archivo con nombre accesible ("Subiendo «foto.jpg», 40 %"; "Procesando «foto.jpg»"); los errores en `role="alert"`; avisos de peso en texto, no solo color.
- Listas ordenables (F-02, F-04): arrastre **y** botones ↑/↓ y × con `aria-label` ("Subir «X»"); la región viva anuncia la posición nueva (WCAG 2.5.7).
- "+ acá" tiene alternativa sin mouse (`Agregar…` en la barra). El modo ubicar se resuelve con `Primer lugar libre` y después flechas (Fase 3).
- Buscador: `role="combobox"` + `listbox`, resultados anunciados ("5 obras").
- Movimiento reducido (D-05): sin animación del fantasma ni del reordenamiento.

## Reglas aplicadas

- **R-01 / A-13:** crear obra o serie crea su estante en la misma transacción; si el estante falla, no queda nada.
- **R-03:** la obra nueva toma el área de la sala; `placeWork` solo ubica en la sala de su área (hook).
- **R-04 / R-06:** un estante de obra por obra, uno de serie por sala (índices únicos + hook); el editor selecciona el existente.
- **R-05 / R-08:** una serie puede ubicarse en cualquier sala y mezclar obras de cualquier área.
- **R-09:** las obras nuevas creadas dentro de una serie no reciben estante propio; se ubican después (F-03).
- **R-10 / A-11 / D-14:** cambiar las obras de una serie no archiva ni borra; todos sus estantes se reconcilian (nuevas al final del orden del estante).
- **R-11:** quitar un estante deja la obra publicada y "sin ubicar"; la bandeja y el aviso permiten volver a ubicarla.
- **R-12:** archivar borra el estante propio y oculta la obra en sus series (sin perder la membresía); restaurar la vuelve a mostrar en ellas y pide ubicación.
- **R-16:** borradores ubicables con badge; las obras archivadas no se ubican sin restaurar.
- **A-15':** `updateTag` en las acciones, después del commit; los hooks siguen con sus etiquetas.
- **A-21' / A-22' / A-23' / A-25:** subida directa a R2 con el protocolo del adaptador; tamaños en el servidor; animaciones sin redimensionar en el cliente; `alt` opcional.
- **A-30 / A-31:** primer lugar libre desde la fila visible; el estante nuevo valida límites y choques con estantes y cartelas.
- **A-42 / A-44':** las acciones de contenido no pasan por "Guardar"; piden la sala sin cambios y hacen CAS sobre `layoutVersion`.
- **A-50:** `requireEditor()` primero en toda acción (también las de lectura); escrituras con `user` y `overrideAccess: false`.
- **D-15:** nada de esto debajo de 1024 px.
- **D-16:** la descripción corta es el descriptor de la cartela.
- **D-18:** el estante nuevo nunca es más angosto que su obra.

## Criterios de aceptación

Niveles: **unit** (Vitest sin base), **comp** (Vitest + jsdom), **int** (Local API contra `pg-test`, llamando a los núcleos de `src/server/content/`), **e2e** (Playwright, escritorio salvo que diga celular; sin R2, modo `server`).

| ID         | Criterio (verificable)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Nivel       | Test                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------- |
| AC-flow-01 | A-50: cada acción de esta spec (escritura y lectura) sin sesión devuelve `UNAUTHORIZED`, no llama a su núcleo ni a `updateTag`, y loguea `[auth] unauthorized action=<acción>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | unit        | `src/server/actions/content.test.ts`                                                                       |
| AC-flow-02 | Entrada inválida → `INVALID_INPUT` sin tocar la base: claves de más, ids no enteros, `grid` negativo, título vacío o > 200, `images` vacío o > 20, `year` fuera de rango, `works` vacío en una serie                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | unit        | `src/server/content/input.test.ts`                                                                         |
| AC-flow-03 | **R-01** / F-01 / A-13: `createWorkAt` crea la obra (`published`, área = la de la sala, imágenes en el orden dado con rol `principal`) y su estante `kind: 'work'` en `grid`, con un item de escala 1, en una transacción; la respuesta trae `state` con el estante nuevo y la versión mayor                                                                                                                                                                                                                                                                                                                                                                             | int         | `tests/int/content-create.int.spec.ts` (`it('R-01: …')`)                                                   |
| AC-flow-04 | R-01 / rollback: si el estante no se puede crear (`GRID_OVERLAP` con otro estante o con su cartela, `GRID_OUT_OF_BOUNDS`), no queda la obra ni sus cambios y `layoutVersion` no cambia                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | int         | `tests/int/content-create.int.spec.ts`                                                                     |
| AC-flow-05 | A-44': con `expectedVersion` vieja, toda acción con `room` → `CONFLICT` con `currentVersion` y no escribe; repetir una creación exitosa con la misma versión → `CONFLICT` (no crea dos)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | int         | `tests/int/content-create.int.spec.ts`, `tests/int/content-place.int.spec.ts`                              |
| AC-flow-06 | Límites: con la sala en `maxShelvesPerArea`, crear o ubicar → `INVALID_INPUT` con `details.limit`; una serie con más obras que `maxItemsPerShelf` → `INVALID_INPUT`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | int         | `tests/int/content-create.int.spec.ts`                                                                     |
| AC-flow-07 | Un `media` inexistente o que no es imagen → `INVALID_INPUT` con `details.media`; con `draft: true` la obra nace en borrador y su estante igual se crea                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | int         | `tests/int/content-create.int.spec.ts`                                                                     |
| AC-flow-08 | F-02 / R-07 / R-08 / R-09: `createSeriesAt` con una obra existente de otra área y una nueva (con su área) crea la obra nueva **sin** estante propio, la serie `published` con ese orden y el estante de serie con `items` en ese orden, todo en una transacción                                                                                                                                                                                                                                                                                                                                                                                                          | int         | `tests/int/content-series.int.spec.ts`                                                                     |
| AC-flow-09 | F-02: una obra elegida archivada o inexistente → `INVALID_INPUT` y no queda nada creado (ni las obras nuevas)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | int         | `tests/int/content-series.int.spec.ts`                                                                     |
| AC-flow-10 | F-05 / R-05 / R-06: `placeSeries` crea el estante en cualquier sala; un segundo estante de la misma serie en la misma sala → `R-06_VIOLATION` con `details.shelfId`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | int         | `tests/int/content-place.int.spec.ts`                                                                      |
| AC-flow-11 | F-03 / R-03 / R-04 / R-09: `placeWork` ubica una obra publicada sin estante de esa área; de otra área → `R-03_VIOLATION`; con estante → `R-04_VIOLATION` con `details.shelfId`; archivada → `INVALID_INPUT`; borrador → se ubica                                                                                                                                                                                                                                                                                                                                                                                                                                         | int         | `tests/int/content-place.int.spec.ts`                                                                      |
| AC-flow-12 | F-04 / R-10 / A-11 / D-14: `updateSeriesWorks` cambia membresía y orden; la obra quitada sigue con su estado; cada estante de la serie (en todas las salas) queda con `items` reconciliados (agregadas al final del orden del estante) y su sala con `layoutVersion` mayor                                                                                                                                                                                                                                                                                                                                                                                               | int         | `tests/int/content-series.int.spec.ts`                                                                     |
| AC-flow-13 | F-04: dejar vacía una serie publicada → `SERIES_PUBLISH_EMPTY` sin cambios                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | int         | `tests/int/content-series.int.spec.ts`                                                                     |
| AC-flow-14 | F-07 / R-12: `archiveWork` deja la obra `archived` con el `showInStorage` elegido, borra su estante propio (y sube la versión de su sala), no toca `Series.works`, y la obra deja de verse en las series para el visitante (`loadArea`, `loadSeries`)                                                                                                                                                                                                                                                                                                                                                                                                                    | int         | `tests/int/content-archive.int.spec.ts`                                                                    |
| AC-flow-15 | F-08 / R-12: `restoreWork` con lugar publica la obra y crea su estante en una transacción; sin imágenes → `WORK_PUBLISH_NO_IMAGES` y sigue archivada sin estante; con `place: null` queda publicada y en `listUnplaced`; una obra no archivada → `INVALID_INPUT`                                                                                                                                                                                                                                                                                                                                                                                                         | int         | `tests/int/content-archive.int.spec.ts`                                                                    |
| AC-flow-16 | A-15': con éxito, `updateTag` se llama después del commit con las etiquetas de la tabla de esta spec para cada acción; con error o conflicto no se llama; `tags` no llega al cliente                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | unit        | `src/server/actions/content.test.ts`                                                                       |
| AC-flow-17 | Logs con el formato `[acción] key=value` de esta spec; un `INTERNAL` manda al cliente solo el mensaje genérico                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | unit        | `src/server/actions/content.test.ts`                                                                       |
| AC-flow-18 | `searchWorks`: encuentra por parte del título sin importar mayúsculas ni tildes, excluye archivadas y los ids de `exclude`, devuelve ≤ 20 con estado y miniatura; `listUnplaced` devuelve solo obras publicadas del área sin estante propio y series publicadas o en borrador (con su estado; nunca archivadas) sin estante en esa sala                                                                                                                                                                                                                                                                                                                                  | int         | `tests/int/content-read.int.spec.ts`                                                                       |
| AC-flow-19 | A-30: `findFreeSpot(occupied, size, fromY)` devuelve el primer lugar libre con `y ≥ fromY` (filas de arriba abajo, x de izquierda a derecha), contando las cartelas (`occupiedRects`); sin `fromY` se comporta como hoy (AC-dom-64)                                                                                                                                                                                                                                                                                                                                                                                                                                      | unit        | `src/domain/grid.test.ts`                                                                                  |
| AC-flow-20 | D-18: `defaultShelfSize` da 6 × 4 para una obra que entra, el ancho mínimo de D-18 para una obra más ancha, 12 × 4 para una serie, y nunca más de 24 columnas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | unit        | `src/domain/work-size.test.ts`                                                                             |
| AC-flow-21 | Subida, chequeo: rechaza SVG y tipos fuera de `Media.mimeTypes` (`TYPE`); avisa sin bloquear > 25 MB (foto) y > 3 MB (GIF/WebP animado, detectado por la cabecera); bloquea > 60 MB (`TOO_LARGE`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | unit        | `src/lib/upload.test.ts`                                                                                   |
| AC-flow-22 | Subida, modo `client`: pide la URL firmada con `{ collectionSlug, filename, filesize, mimeType }`, hace `PUT` con los `headers` devueltos (salvo los prohibidos al navegador, como `Content-Length`) e informa progreso, y crea el `media` con `file` = `{ clientUploadContext, collectionSlug, filename (el saneado por el servidor), mimeType, size }`; modo `server`: multipart directo; abortar → `ABORTED`; errores en español; el archivo viaja con un nombre único (`storageFilename`: slug ASCII + sufijo al azar + extensión del tipo) en los dos modos; abortar antes del `POST /api/media` → `ABORTED` sin crearlo, después no se corta (devuelve el `media`) | unit        | `src/lib/upload.test.ts`                                                                                   |
| AC-flow-23 | Subida, varias: como mucho 2 en paralelo, una barra por archivo, una falla no corta las demás; cancelar el formulario borra los `media` subidos; cancelar o quitar frena también las fotos que esperan en la cola o se están revisando (nunca se suben) y una abortada en "Procesando…" se borra al volver                                                                                                                                                                                                                                                                                                                                                               | unit + comp | `src/lib/upload.test.ts` (cola y `deleteMedia`), `src/components/editor/QuickForms/WorkQuickForm.test.tsx` |
| AC-flow-24 | Reducer: `CONTENT_APPLIED` reemplaza `baseline`, reinicia el historial (Deshacer deshabilitado), selecciona el estante nuevo y deja `dirty = false`; el modo ubicar no entra al historial                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | unit        | `src/components/editor/EditModeProvider/reducer.test.ts`                                                   |
| AC-flow-25 | Con cambios sin guardar, "+ acá", "Ubicar", "Archivar…" y "Obras de la serie…" abren "Tenés cambios sin guardar…"; `Guardar y seguir` guarda y recién entonces abre el formulario; si el guardado falla no abre nada; `Cancelar` no hace nada                                                                                                                                                                                                                                                                                                                                                                                                                            | comp        | `src/components/editor/AddHere/AddHere.test.tsx`                                                           |
| AC-flow-26 | "+ acá": sobre celdas vacías el fantasma (con su cartela) sigue al puntero encajado en la grilla; donde no entra se marca y el clic no abre nada; donde entra abre el menú de cuatro opciones; `Agregar…` de la barra hace lo mismo desde el teclado en el primer lugar libre visible                                                                                                                                                                                                                                                                                                                                                                                    | comp        | `src/components/editor/AddHere/AddHere.test.tsx`, `src/components/editor/GridEditor/GridEditor.test.tsx`   |
| AC-flow-27 | Modo ubicar: banner con nombre; clic en lugar válido llama a `placeWork` (o `restoreWork`) con esa `grid`; `Primer lugar libre` usa `findFreeSpot` desde la fila visible; `Esc`/`Cancelar` salen sin escribir; una obra que ya tiene estante se selecciona sin entrar al modo                                                                                                                                                                                                                                                                                                                                                                                            | comp        | `src/components/editor/PlacingBanner/PlacingBanner.test.tsx`                                               |
| AC-flow-28 | `WorkQuickForm`: `Crear` deshabilitado sin título, sin foto subida o con subidas en curso, con el motivo visible; deshabilitado mientras la acción corre; error en `role="alert"` sin perder lo escrito; `Crear y abrir ficha completa` abre la ficha en pestaña nueva solo si salió bien                                                                                                                                                                                                                                                                                                                                                                                | comp        | `src/components/editor/QuickForms/WorkQuickForm.test.tsx`                                                  |
| AC-flow-29 | `SeriesQuickForm`: buscador (combobox) agrega obras de cualquier área, no repite; `Obra nueva` con área por defecto la de la sala; reordenar con arrastre y ↑/↓; `Crear` exige título y al menos una obra                                                                                                                                                                                                                                                                                                                                                                                                                                                                | comp        | `src/components/editor/QuickForms/SeriesQuickForm.test.tsx`                                                |
| AC-flow-30 | `SeriesWorksEditor`: muestra el orden **de la serie** (rotulado distinto del orden del estante del panel); agregar, quitar (con el aviso de R-10) y reordenar sin arrastre; `Guardar la serie` llama a `updateSeriesWorks` con `room`                                                                                                                                                                                                                                                                                                                                                                                                                                    | comp        | `src/components/editor/SeriesWorksEditor/SeriesWorksEditor.test.tsx`                                       |
| AC-flow-31 | `ArchiveDialog`: foco inicial en `Cancelar`; `Archivar` deshabilitado hasta elegir depósito sí/no; con éxito el estante sale de la grilla y el mensaje ofrece deshacer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | comp        | `src/components/editor/ArchiveDialog/ArchiveDialog.test.tsx`                                               |
| AC-flow-32 | Bandeja "Sin ubicar (N)": lista lo de `listUnplaced` (con "también en «Serie»"), `Ubicar` entra al modo ubicar; tras guardar con estantes quitados, el mensaje ofrece `Ubicar de nuevo` además de `Abrir en el admin`                                                                                                                                                                                                                                                                                                                                                                                                                                                    | comp        | `src/components/editor/UnplacedTray/UnplacedTray.test.tsx`, `reducer.test.ts`                              |
| AC-flow-33 | Admin: la ficha guardada de una obra muestra "Ubicar en su sala" (publicada/borrador) o "Restaurar y ubicar" (archivada) → `/editar/ubicar?obra={id}[&restaurar=1]`, y "Ver en el museo" → `/obra/{slug}` solo si está publicada; sin guardar no muestra nada; `<a>` sin prefetch                                                                                                                                                                                                                                                                                                                                                                                        | comp        | `src/components/admin/PlaceInMuseum/PlaceInMuseum.test.tsx`                                                |
| AC-flow-34 | `/editar/ubicar`: con sesión activa Draft Mode y redirige a `/area/{slug del área}?ubicar=obra:{id}`; sin sesión, al login con `redirect` de vuelta; obra inexistente → `/museo`; al cargar, el editor entra en modo ubicar y saca el parámetro de la URL                                                                                                                                                                                                                                                                                                                                                                                                                | e2e         | `tests/e2e/flow-place.e2e.spec.ts`, `src/components/museum/WorkPage/WorkEditActions.test.tsx`              |
| AC-flow-35 | Página de la obra en modo edición: la barra ofrece `Ubicar en su sala` sin estante propio o `Ver en su sala` con estante, y `Archivar…` (con estante propio) que abre el `ArchiveDialog` en su sala; para el visitante la página no cambia (sigue prerenderizada, sin esa barra)                                                                                                                                                                                                                                                                                                                                                                                         | e2e         | `tests/e2e/flow-place.e2e.spec.ts`                                                                         |
| AC-flow-36 | D-15: a 1023 px no hay "+ acá", bandeja ni modo ubicar, y `/editar/ubicar` termina en "Editá desde una computadora"; a 1024 px el modo ubicar aparece                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | e2e         | `tests/e2e/flow-place.e2e.spec.ts`                                                                         |
| AC-flow-37 | F-01 punta a punta: "+ acá" → subir una foto → `Crear` → el estante queda donde se eligió; en otra sesión de visitante la sala lo muestra en la **primera** visita y la obra tiene su página                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | e2e         | `tests/e2e/flow-create-work.e2e.spec.ts`                                                                   |
| AC-flow-38 | F-02 + F-05: crear una serie con una obra de otra área y una nueva → el visitante la ve en la sala; ubicarla en otra sala → se ve en las dos; la obra nueva no tiene estante propio y aparece en "Sin ubicar" de su área                                                                                                                                                                                                                                                                                                                                                                                                                                                 | e2e         | `tests/e2e/flow-series.e2e.spec.ts`                                                                        |
| AC-flow-39 | F-04: agregar, quitar y reordenar desde `Obras de la serie…` → la página de la serie y los estantes del visitante muestran el cambio; la obra quitada sigue publicada                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | e2e         | `tests/e2e/flow-series.e2e.spec.ts`                                                                        |
| AC-flow-40 | F-06 → F-03: quitar un estante y guardar → `Ubicar de nuevo` → clic en un lugar → el visitante la ve en la sala otra vez                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | e2e         | `tests/e2e/flow-place.e2e.spec.ts`                                                                         |
| AC-flow-41 | F-07 / F-08 (respeta `showInStorage`): archivar con depósito → sale de la sala y está en `/deposito`; `Restaurar` desde el depósito → modo ubicar → vuelve a la sala y sale del depósito; archivar sin depósito → no está en `/deposito` y se restaura con "Restaurar y ubicar" del admin                                                                                                                                                                                                                                                                                                                                                                                | e2e         | `tests/e2e/flow-archive-restore.e2e.spec.ts` (proyecto `serial-flow`)                                      |
| AC-flow-42 | Con cambios sin guardar y una acción de contenido en otra pestaña, `Guardar` de la primera recibe `CONFLICT` (A-44'); una acción de contenido con la sala vieja recarga la sala y avisa sin perder lo escrito                                                                                                                                                                                                                                                                                                                                                                                                                                                            | e2e         | `tests/e2e/flow-conflict.e2e.spec.ts`                                                                      |
| AC-flow-43 | Accesibilidad: axe sin violaciones serias con `WorkQuickForm`, `SeriesQuickForm`, `ArchiveDialog` y la bandeja abiertos; F-01 y F-03 se completan solo con teclado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | e2e         | `tests/e2e/flow-a11y.e2e.spec.ts` (proyecto `serial-flow`)                                                 |
| AC-flow-44 | A-20 / A-22': las URLs de R2 codifican cada segmento (espacio, `#`, `%`) y un `srcset` armado con ellas se parsea; `Media.forceSelect` trae `prefix`, `_objectKey` y `filename` en todo `select`; con R2 activo (credenciales falsas) `fetchMedia` y `searchWorks` devuelven URLs dentro de la carpeta `_objectKey`, codificadas y armadas desde `filename`                                                                                                                                                                                                                                                                                                              | unit + int  | `src/lib/media-url.test.ts`, `src/server/queries/shared.test.ts`, `tests/int/media-r2-urls.int.spec.ts`    |
| AC-flow-45 | Decisión 15 / A-50: crear o reemplazar un `media` con un archivo de más de 60 MB (tamaño declarado, bytes o archivo temporal) → 413 `MEDIA_TOO_LARGE` con el mensaje en español, sin crear nada (también por la Local API y el `POST` de `clientUploads`)                                                                                                                                                                                                                                                                                                                                                                                                                | int         | `tests/int/media.int.spec.ts`                                                                              |
| AC-flow-46 | A-04: en Vercel (`VERCEL` definida) faltan las `S3_*` → el arranque falla con un mensaje claro; fuera de Vercel sigue valiendo el disco local                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | unit        | `src/lib/env.test.ts`                                                                                      |

## Fuera de alcance

- **F-09** (borrado definitivo, R-13/R-15): P6.T2.
- Editar en el lugar el contenido de la cartela o los datos completos de la obra: admin ("Más datos").
- Crear o ubicar en la sala principal o la entrada (puertas, F-10/F-13): Fase 5.
- Archivar o restaurar **series** y archivar obras desde un estante de serie: admin (no hay flujo F-xx propio).
- La vista `/admin/sin-ubicar` y los banners de conteo (P6.T1); "medios sin usar" (P6.T1); `cleanup:orphans` (P6.T5).
- Recordar dónde estaba una obra al archivarla para volver "al mismo lugar" más allá de "Deshacer archivado" (decisión 11: queda en `docs/todo.md`).
- Redimensionar fotos en el navegador antes de subir (`docs/todo.md`, "Subida más rápida").
- Recortes, punto focal y `alt` en el formulario rápido: admin.

## Decisiones del dueño (2026-12-09)

El dueño aceptó las 15 recomendaciones. Cada una con lo elegido y por qué; las técnicas (transacciones, CAS, caché, protocolo de subida, nombres) estaban resueltas arriba.

1. **Entradas para "ubicar" una obra (F-03/F-08): las cuatro, en la Fase 4.** (a) "Ubicar en su sala" / "Restaurar y ubicar" + "Ver en el museo" en la ficha del admin (lo mínimo de P6.T4 se adelanta a P4.T5); (b) la barra de la página de la obra en modo edición; (c) la bandeja "Sin ubicar (N)" de la sala; (d) "Ubicar de nuevo" en el aviso que deja quitar un estante. _Por qué:_ ninguna obra queda sin un camino corto de vuelta a la sala, entre desde donde entre la artista.
2. **"+ acá": fantasma que sigue al mouse sobre lugares libres + botón "Agregar…" en la barra.** _Por qué:_ no ensucia la sala con marcas fijas y tiene alternativa con teclado.
3. **Estante nuevo: 6 × 4 para una obra (o lo justo para que entre, D-18) y 12 × 4 para una serie.** _Por qué:_ un tamaño razonable de entrada; se ajusta después con las herramientas de la Fase 3 (dibujarlo arrastrando era más complejo y peor con teclado).
4. **Formulario rápido de obra: título\*, fotos\*, año (+ "aproximado"), técnica, descripción corta.** Lo demás en el admin. _Por qué:_ lo justo para que la obra se vea bien en la sala y en su cartela.
5. **Estado al crear: publicada**, con la casilla "Todavía no mostrar (borrador)" apagada; el estante se crea igual, con su badge. _Por qué:_ el caso normal es mostrarla ya; el borrador queda a un clic.
6. **"Crear y abrir ficha completa"**: crea y abre la ficha del admin en otra pestaña. _Por qué:_ no se pierde lo escrito ni la sala.
7. **Obras nuevas dentro de una serie (F-02/F-04): sí**, con título\*, fotos\* y área (por defecto la de la sala), sin estante propio (R-09). _Por qué:_ armar una serie de obras que todavía no existen no obliga a salir del flujo.
8. **Se pueden sumar a una serie las obras publicadas y las borradores** (con badge); nunca las archivadas. Una archivada que **ya** es de la serie se conserva al guardar (R-12: sigue en la serie y vuelve al restaurarla), pero no se puede agregar. _Por qué:_ los borradores no los ve el visitante; agregar una archivada no tendría efecto visible.
9. **Orden de la serie y orden del estante, separados**: "Obras de la serie…" edita membresía + orden de la serie, rotulado distinto del orden del estante (D-14). Una obra agregada va al final de los dos. _Por qué:_ editar desde una sala no cambia el orden de los estantes de otras salas.
10. **Archivar con confirmación y elección obligatoria "mostrar en el depósito: sí / no"** (sin valor por defecto). _Por qué:_ es una decisión que la artista tiene que tomar a conciencia; el campo del admin sigue igual.
11. **Restaurar: la artista elige el lugar** en su sala (modo ubicar con "Primer lugar libre" y "Restaurar sin ubicar"). "Deshacer archivado", justo después de archivar, la devuelve al **mismo lugar** (`archiveWork` devuelve `previousGrid` y el editor llama a `restoreWork` con él). _Por qué:_ sin campo nuevo ni migración; "recordar el lugar de antes" para siempre queda en `docs/todo.md`.
12. **Sala con cambios sin guardar: "Guardar y seguir" / "Cancelar"** antes de abrir el formulario. _Por qué:_ menos fricción que deshabilitar los botones y nada frágil como mezclar lo creado con lo no guardado.
13. **Sin "Deshacer" después de crear o ubicar**: el historial arranca de nuevo; para sacarlo, "Quitar estante" (queda sin ubicar). _Por qué:_ borrar obras desde el editor contradiría A-41' (el borrado definitivo es solo del admin).
14. **La bandeja "Sin ubicar" lista también las obras que solo están en series**, marcadas "también en «Serie»". _Por qué:_ R-11 las cuenta como sin ubicar; no se pierde ninguna.
15. **Tope de peso por foto: aviso por encima de 25 MB y bloqueo por encima de 60 MB** (`MAX_UPLOAD_BYTES` en `src/lib/upload-limits.ts`, también en `upload.limits.fileSize` de Payload, así la URL firmada y el multipart lo exigen). _Por qué:_ margen de memoria de sharp en Vercel (la prueba de S-1 fue con 28 MB); configurable en `site.limits` no hace falta todavía.
