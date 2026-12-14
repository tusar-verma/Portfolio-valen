# Implementación: capa de edición de la sala

> Spec: `docs/specs/edit-mode.md` · Tareas: **P3.T3**, **P3.T4** (sección [P3.T4](#p3t4-grilla-editable-ajuste-de-obras-y-panel)) y el cableado de Guardar de **P3.T5** (el guardado en sí: [`layout-save.md`](layout-save.md)). Siguen P3.T7 (carrusel) y P3.T6 (E2E de punta a punta).
>
> **P4.T4** (flujos de contenido dentro de la sala: "+ acá", formularios rápidos, modo ubicar, bandeja "Sin ubicar", archivar/restaurar) está en [`content-flows.md`](content-flows.md#ui-del-editor-p4t4). Lo que cambió acá: el reducer suma `CONTENT_APPLIED` (punto de partida nuevo, **reinicia el historial**), `PLACE_START`/`PLACE_CANCEL` (`state.placing`, fuera del historial) y `EditMessage.actions`; `GridEditor` acepta `ghost` (el gancho `onEmptyCell` de la Fase 3) y `locked`; `AreaEditorShell` monta `ContentFlowsProvider` (prop `uploadMode` desde la página). Sin el proveedor, el editor queda como en la Fase 3.

Lo que hay: la rama de edición de `/area/[slug]`, la proyección compartida servidor/cliente (`projectShelf`), el estado del editor (reducer con historial), la barra, la guarda de cambios sin guardar, el borrador local, los badges "no publicado", "Ver como visitante", el bloqueo por debajo de 1024 px (D-15) y el teclado. Desde P3.T4 hay además arrastre y redimensión con el mouse (`GridEditor`), ajuste de cada obra (`ItemAdjuster`) y el panel del estante (`ShelfPanel`). Desde P3.T5 **Guardar** (y Ctrl/Cmd+S) llama a la acción `saveAreaLayout` ([`layout-save.md`](layout-save.md)): con éxito la sala queda limpia (nueva `layoutVersion`, sin borrador local, la guarda deja de preguntar) y el mensaje nombra lo que quedó sin ubicar; con `CONFLICT` aparece el diálogo "Recargar la sala" / "Cancelar" (`ConflictDialog`).

## Archivos

| Archivo                                                         | Responsabilidad                                                                                                                                                                    |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/queries/project-shelf.ts`                           | `projectShelf(shelf, catalog, viewer)`: de un estante "crudo" (`EditShelf`) a la `ShelfView` que dibujan los renderizadores. **Pura**: la usan `loadArea` y el editor (AC-edit-09) |
| `src/server/queries/area.ts`                                    | `readAreaSource` (lee sala, estantes y catálogo una vez) + `loadArea` = `readAreaSource` → `projectShelf` → `readingOrder`. La salida de `loadArea` no cambió                      |
| `src/server/queries/area-edit.ts`                               | `loadAreaEditState(payload, { slug }, viewer)`: estado inicial del editor (sala con `layoutVersion`, estantes crudos, catálogo, tipos de estante). Nunca se cachea                 |
| `src/app/(frontend)/area/[slug]/page.tsx`                       | `Area` mira `draftMode()` **antes** del componente cacheado; con Draft Mode → `EditableArea` (`getEditor()` → editor o sala pública + "Tu sesión venció")                          |
| `src/components/editor/EditorEntry/`                            | **Única** puerta al editor desde layout y página: `LazyAreaEditor` y `LazyEditStatusBar` con `next/dynamic` (AC-edit-07)                                                           |
| `src/components/editor/AreaEditorShell/`                        | `EditModeProvider` + `EditBar` + `children` (la `MuseumNav` del servidor) + `<main>` con `AreaEditor`                                                                              |
| `src/components/editor/EditModeSlot/`                           | Servidor, en el layout: en las demás páginas con Draft Mode dibuja la barra de solo navegación (decisión 7) o "Tu sesión venció"                                                   |
| `src/components/editor/EditModeProvider/reducer.ts`             | Estado del editor: `editReducer`, `initEditState`, `toSavedShelf`, `isLayoutDirty`, `describePosition`. Historial del dominio (`src/domain/history.ts`, 100 pasos)                 |
| `src/components/editor/EditModeProvider/localDraft.ts`          | Borrador local en `localStorage` (`edit:area:{id}:v{version}`): escribir, leer, purgar versiones viejas, `inspectDrafts` al abrir                                                  |
| `src/components/editor/EditModeProvider/EditModeProvider.tsx`   | Contexto: reducer + `useWideScreen` (D-15) + borrador local + `save` (llama al `onSave`; por defecto la acción, vía `AreaEditorShell`) + `dropLocalDraft` + `UnsavedGuard`         |
| `src/components/editor/EditBar/`                                | Barra fija (`role="toolbar"`): deshacer/rehacer, Guardar, Descartar, "Cambios sin guardar", "Ver como visitante", "Abrir en el admin", Salir (POST a `/editar/salir`); mensajes    |
| `src/components/editor/UnsavedGuard/`                           | `beforeunload` + clic en links internos (fase de captura) + `useLeaveGuard()` para "Salir"; `<dialog>` con Cancelar como foco inicial. `guard.ts` decide qué link se intercepta    |
| `src/components/editor/AreaEditor/`                             | La sala con los **mismos** renderizadores (`AreaRoom` + slots `before`/`wrapShelf`): estante seleccionable (`role="group"`, `aria-current`), badges, teclado                       |
| `src/components/editor/StatusBadge/`                            | Cartelita "Borrador" / "Archivada" (`data-status-badge`)                                                                                                                           |
| `src/components/editor/lib/keyboard.ts`                         | `keyCommand` (tecla → comando), `applyNudge`, `isTypingTarget`                                                                                                                     |
| `src/components/editor/lib/controls.module.css`                 | Botones compartidos del editor (solo tokens del tema)                                                                                                                              |
| `src/components/editor/lib/test-fixtures.ts`, `test-render.tsx` | Sala de prueba (Pintura v3: obra publicada, obra en borrador, serie con una obra en borrador), `matchMedia` y `localStorage` de mentira                                            |
| `src/components/museum/ShelfGrid`, `AreaRoom`                   | Slots genéricos nuevos: `wrapShelf(shelf, node)` y `before`. Sin ellos el público se dibuja igual                                                                                  |
| `tests/helpers/edit-room.ts`                                    | E2E: sala propia deshabilitada con estantes de obra en borrador/publicada y de serie, sembrada y borrada por cada spec                                                             |

## Flujo de datos

1. **Pedido.** `/area/pintura` con la cookie `__prerender_bypass`. `Area` (dentro del `<Suspense>`) lee `draftMode()`; sin cookie sigue al `CachedArea` de siempre (nada del editor en el árbol del visitante).
2. **Sesión (A-50).** `EditableArea` llama a `getEditor()`. Sin sesión → `CachedArea` + `<EditStatusBar kind="expired">`. Con sesión → log `[edit] render area=… user=…`.
3. **Estado inicial.** `loadAreaEditState` usa `readAreaSource(…, 'editor')`: la sala aunque esté deshabilitada, todas las obras de cada serie (aun en borrador), la cartela cruda (aunque esté vacía), `items`/`maxVisible` guardados y `layoutVersion`. Además los tipos de estante (`visual-objects` de categoría `shelf`, no archivados).
4. **Cliente.** `EditModeProvider` arranca el reducer con `initEditState(initial)`. `AreaEditor` proyecta el **presente** del historial con `projectShelf(shelf, catalog, viewAsVisitor ? 'visitor' : 'editor')` y lo dibuja con `AreaRoom`/`ShelfGrid`/`blockRegistry` (A-43).
5. **Cambio.** Cada gesto es una acción (`MOVE_RESIZE`, `REMOVE_SHELF`, `SET_TEXT`…). `commit()` descarta lo que no cambia nada, valida el estante cambiado con el dominio (`assertWithinBounds`, `assertNoOverlap`, cartelas incluidas) y empuja **un** paso al historial. Si el dominio rechaza, el estado no cambia y el mensaje va a `role="alert"` (AC-edit-11).
6. **Sucio.** `dirty = isLayoutDirty(areaId, baseline, presente)` = `layoutDiff` sobre `toSavedShelf` (lo que se guardaría), no una bandera.
7. **Borrador local.** Con ~500 ms de retardo, el presente se escribe en `localStorage`; sin cambios, se borra. Al abrir: borrador de la misma versión → se ofrece Recuperar/Descartar; de otra versión → se borra y se avisa; igual a lo guardado → se borra.
8. **Guardar.** `save()` arma `{ areaId, expectedVersion, shelves }` y llama al `onSave`. `AreaEditorShell` pasa por defecto `saveLayoutWithAction` (`lib/saveLayout.ts`: `toLayoutInput` → acción `saveAreaLayout` → `toSaveResult`). `SAVE_START` guarda lo enviado; `SAVE_OK { state, unplaced }` reemplaza `baseline` (y el presente, si no se editó mientras guardaba) y borra el borrador de la versión vieja; `SAVE_CONFLICT` abre `ConflictDialog`; `SAVE_FAIL` deja el mensaje en `role="alert"` y los cambios intactos ([`layout-save.md`](layout-save.md)).

## Dónde se aplica cada regla

| ID                 | Dónde (archivo:función)                                               | Test                                                                                 |
| ------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| AC-edit-05 / R-16  | `page.tsx:EditableArea`, `AreaEditor` (banner)                        | `edit-mode.e2e` "AC-edit-05", `AreaEditor.test` "AC-edit-05 AC-edit-15"              |
| AC-edit-06 / A-50  | `page.tsx:EditableArea`, `EditBar.tsx:EditStatusBar`                  | `edit-mode.e2e` "AC-edit-06", `EditBar.test` "AC-edit-06"                            |
| AC-edit-07         | `EditorEntry` (`next/dynamic`); layout y página no importan el editor | `budget.e2e` "AC-edit-07"                                                            |
| AC-edit-09         | `project-shelf.ts:projectShelf`, `area-edit.ts:loadAreaEditState`     | `project-shelf.test.ts`, `queries-area-edit.int.spec.ts`                             |
| AC-edit-10 / A-42  | `reducer.ts:commit` (historial del dominio, 100)                      | `reducer.test.ts` "AC-edit-10", `EditBar.test` "A-42"                                |
| AC-edit-11 / A-31  | `reducer.ts:validateChanged`                                          | `reducer.test.ts` "AC-edit-11", `AreaEditor.test` "AC-edit-11 AC-edit-23"            |
| AC-edit-12         | `reducer.ts:isLayoutDirty`, `DISCARD`; `EditBar`                      | `reducer.test.ts`, `EditBar.test` "AC-edit-12" (4)                                   |
| AC-edit-13         | `UnsavedGuard.tsx`, `guard.ts:guardedHref`, `EditBar.tsx:ExitForm`    | `guard.test.ts`, `UnsavedGuard.test` (9), `edit-guard.e2e` (4)                       |
| AC-edit-14 / D-15  | `EditModeProvider.tsx:useWideScreen`, `EditBar`, `AreaEditor`         | `EditBar.test` "AC-edit-14", `edit-mode.e2e` "AC-edit-14"                            |
| AC-edit-15 / R-16  | `AreaEditor.tsx` (badges, banner), `projectShelf(…, 'visitor')`       | `AreaEditor.test` (6), `edit-mode.e2e` "AC-edit-15" (2)                              |
| AC-edit-16         | `localDraft.ts`, `EditModeProvider.tsx`                               | `localDraft.test.ts`, `EditModeProvider.test` (7), `edit-guard.e2e` "AC-edit-16" (2) |
| AC-edit-22         | `reducer.ts` (`MOVE_TEXT`, cartela anclada se mueve con el estante)   | `reducer.test.ts` "AC-edit-22"                                                       |
| AC-edit-23         | `keyboard.ts`, `AreaEditor.tsx:onKeyDown`, `describePosition`         | `keyboard.test.ts`, `AreaEditor.test` (7), `edit-mode.e2e` "AC-edit-23"              |
| AC-edit-25 (parte) | `AreaEditor.tsx` (clic selecciona, no navega)                         | `AreaEditor.test`, `edit-mode.e2e` "AC-edit-25"                                      |
| AC-edit-42         | `EditModeProvider.tsx:save`, `EditBar` (`role="alert"`)               | `EditBar.test` "AC-edit-42" (2), `reducer.test.ts`                                   |
| AC-edit-43 (parte) | roles y nombres en `EditBar`/`AreaEditor`                             | `edit-mode.e2e` "AC-edit-43" (axe, sin y con selección; el panel llega en P3.T4)     |
| AC-theme-14        | todo `src/components/editor/**` usa tokens                            | `no-literals.test.ts` (ahora escanea también `editor/`)                              |

Pendiente de otras tareas: AC-edit-08 (`draft.e2e`) y la paridad de capturas en P3.T6. AC-edit-33, 40 y 41 (guardar, F-06, conflicto) quedaron con P3.T5: `tests/e2e/edit-flow.e2e.spec.ts` y `tests/e2e/edit-conflict.e2e.spec.ts`.

## Cómo depurar

- Logs: `[edit] render area=<slug> user=<id>` (cada render de la sala en edición), `[edit] save-failed area=<id>` (excepción del `onSave`).
- Estado: en el navegador, `localStorage` → claves `edit:area:<id>:v<version>`. Borrarlas saca la oferta de "Recuperar".
- Si el editor no aparece: ¿el ancho es ≥ 1024 px? (`[data-edit-small]` en la barra). ¿Hay cookie `__prerender_bypass` **y** `payload-token`? Sin la segunda, la barra dice "Tu sesión venció".

## Avisos "Unexpected cache miss after cache warming phase" (investigado)

Con Draft Mode, `next start` loguea ese aviso en cada página del museo. La causa, leyendo `node_modules/next/dist/server/app-render/`:

1. Con `experimental.partialPrefetching: true`, `getPrefetchingModeForPage` devuelve el modo "runtime" para **todas** las páginas: mira `renderOpts.partialPrefetching` antes que la config del segmento, así que un `prefetch = 'force-disabled'` por página no lo apaga.
2. Todo render dinámico (HTML o navegación RSC; `cachedNavigations` viene prendido con Cache Components) lanza un prefetch en tiempo de ejecución embebido (`spawnRuntimePrefetchWithFilledCaches`): primero "calienta" los `'use cache'` y después renderiza (`prerender-runtime`) esperando encontrarlos.
3. En `use-cache-wrapper.js`, `if (!workStore.isDraftMode) saveToResumeDataCache(…)`: **en Draft Mode no se guarda nada**. La pasada final no encuentra la entrada, avisa `UnexpectedCacheMissError` y deja un hueco dinámico que se completa en el render normal.

Conclusión: **inofensivo**. La página se ve bien, los visitantes no lo disparan (sin cookie) y no es un problema de las claves de caché. Se descartaron `prefetch = 'force-disabled'` (no tiene efecto con `partialPrefetching`) y `experimental.cachedNavigations: false` (empeora la navegación de los visitantes). Si Next agrega una forma de apagarlo por pedido, revisar.

## Desvíos de la spec (decididos en P3.T3)

- La validación de cada gesto chequea solo el estante que cambió (más sus cartelas) contra el resto; el layout entero lo vuelve a validar el servidor al guardar (P3.T5).
- El estante seleccionado usa `aria-current="true"` (no `aria-selected`: no está permitido en `role="group"`, lo marca axe).
- `AreaEditState.area` trae también `intro` (el encabezado de la sala) y `catalog` trae `area` y `visuals` (lo que necesita `projectShelf`).
- El teclado vive en `AreaEditor` (no hay `GridEditor` todavía); P3.T4 lo reusa.
- El contenido de cada estante en edición es `inert`: no navega ni suma paradas de Tab; el estante entero es el foco.
- `ShelfGrid` y `AreaRoom` tienen slots genéricos (`wrapShelf`, `before`) en vez de que el editor reimplemente la grilla.
- Sin `onSave` (solo en tests del provider): "Guardar" deshabilitado y Ctrl+S avisa "Guardar todavía no está disponible.". En conflicto, Ctrl+S avisa "…recargala para poder guardar" y Guardar queda deshabilitado hasta recargar (decisión 6).

## Trampas encontradas

- **Node 26 y `localStorage`.** Node 26 define su propio `localStorage` global (vacío/`undefined` sin `--localstorage-file`) y tapa el de jsdom. Los tests del editor instalan uno en memoria (`installMemoryStorage`).
- **Lint del React Compiler.** `react-hooks/refs` prohíbe escribir refs durante el render y `react-hooks/set-state-in-effect` prohíbe `setState` en efectos: el borrador se mira con `useState(() => inspectDrafts(…))` (lectura pura) y el listener de teclado usa `useEffectEvent`.
- **Hidratación.** `useWideScreen` usa `useSyncExternalStore` con snapshot del servidor `null`: antes de hidratar la barra se dibuja mínima y la sala como la pública; la oferta del borrador local solo aparece con `wide === true`, así el HTML del servidor coincide.
- **CSS Modules puros.** No admiten `:global(html…)` ni `composes` en selectores descendientes: la variable `--edit-bar-h` (desplaza la navegación del museo) vive en `src/app/(frontend)/styles.css` (`html:has([data-edit-bar])`).
- **`beforeunload` después de confirmar.** "Salir sin guardar" envía el formulario (navegación completa); la guarda marca que ya se confirmó para que el navegador no pregunte otra vez.
- **El visitante bajaba el editor.** Next mete en el paquete de una página **todos** los componentes de cliente que importan su layout y su página, se dibujen o no. Importar `EditStatusBar` en el layout y `EditModeProvider` en la página hacía viajar el editor a cada visita (lo atrapó `budget.e2e`). Arreglo: layout y página importan solo `EditorEntry`, que carga el resto con `next/dynamic`.
- **`new Date()` en el prefetch.** Con Draft Mode, el prefetch en tiempo de ejecución también corre la rama de edición; la sesión y las consultas sin caché usan la hora y Next corta ("unstable value `new Date()`"). `EditableArea` empieza con `await connection()`.
- **Foco del diálogo.** `autoFocus` no sirve en un `<dialog>` montado cerrado y `showModal()` enfoca el primer botón; el foco a "Cancelar" se da a mano después de `showModal()`.
- **Payload y los grupos.** `freeGrid` vuelve como `{ x: null, … }`; `toFreeGrid` lo pasa a `null`.
- `no-literals` marca `background: transparent`: usar `background: none`.

## P3.T4: grilla editable, ajuste de obras y panel

Decisiones del 2026-12-08 que entran acá: **D-18** (el tamaño de una obra no depende del estante), **D-16** (filas fijas, cartela recortada) y **D-17** reescrita (carrusel por desborde, en P3.T7). Detalle en `docs/design.md` §13 y en las specs.

### Archivos nuevos o cambiados

| Archivo                                                                                 | Responsabilidad                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/work-size.ts`                                                               | D-18, **pura**: `WORK_BASE_ROWS` (2,8 desde el 2026-12-09; antes 3,25), `FRAME_ROWS`, límites de escala/corrimiento, `workRows`, `clampScale`/`stepScale`/`clampOffset`, `overhangRows`, `workImageSizes` (atributo `sizes`), `findOverlaps` (AC-dom-66/67)                                                                      |
| `src/components/editor/GridEditor/`                                                     | react-grid-layout 2.4 (`useContainerWidth`, `noCompactor` + `preventCollision`, 24 columnas, fila = ancho/32, sin márgenes). `layout.ts` (puro): claves `shelf:{id}`/`text:{id}`, `toGridLayout`, `cellBox`, `drawnTextRect`. Cartelas ancladas en una capa encima; las libres son ítems propios                                 |
| `src/components/editor/ItemAdjuster/`                                                   | `ItemAdjuster`: manijas (Motion `drag`) sobre cada obra del estante seleccionado, flechas = 1 % (Shift 10 %), `+`/`-` = ±0,05. `ItemScaleControl` (panel): deslizador 0,2–3 con vista previa (`withScalePreview`, sin historial) y un paso al soltar; − / + / Restablecer                                                        |
| `src/components/editor/ShelfPanel/`                                                     | Panel fijo a un costado (arranca del lado opuesto al estante): título + estado, "Ver en el museo" (solo publicada: la página de un borrador es 404, P4.T6), admin en pestaña nueva, tipo de estante, cartela (ubicación y ancho), tamaño de cada obra con avisos, controles del tipo (`editorRegistry`), "Quitar estante" (F-06) |
| `src/components/editor/SeriesControls/`                                                 | Controles de un estante de serie: "Obras visibles" (`maxVisibleSchema`) y orden de las obras (↑/↓ y arrastre nativo); marca qué se ve y qué queda "en la serie, no en el estante"                                                                                                                                                |
| `src/components/editor/lib/editorRegistry.tsx`                                          | A-45: por cada `kind` de `blockRegistry`, `label`, `EditorControls` (o `null`) y `schema` zod (AC-edit-44). Solo lo importan componentes del editor: no viaja al visitante                                                                                                                                                       |
| `src/components/editor/lib/useRoomWarnings.ts`                                          | Avisos medidos (no bloquean): obra que pisa otro estante o una cartela (D-18), cartela que no entra (D-16), obras que no entran a lo ancho (D-17)                                                                                                                                                                                |
| `src/components/editor/AreaEditor/`                                                     | Pasa el `GridEditor` por el slot `grid` de `AreaRoom`; `ItemAdjuster` en el estante seleccionado; `ShelfPanel` fuera de la sala (sus teclas no mueven estantes); badges "Obra encimada" / "Texto recortado"                                                                                                                      |
| `src/components/editor/EditModeProvider/reducer.ts`                                     | Límites desde `@/domain/work-size`; `REORDER_ITEMS` ordena y después reconcilia; `rejection(state, action)` (el motivo de un gesto inválido, para marcar durante el arrastre)                                                                                                                                                    |
| `src/domain/series.ts`, `src/hooks/shelves/reconcileItems.ts`                           | `reconcileItems` conserva el **orden del estante** y agrega al final (en orden de serie) las obras nuevas (AC-dom-13/16/18)                                                                                                                                                                                                      |
| `src/components/museum/ShelfFrame`, `WorkShelf`, `SeriesShelf`, `ShelfGrid`, `AreaRoom` | D-18 en el público: alto de obra = `--work-rows` × `--work-unit` (`100cqh / --shelf-rows`); el `transform` solo traslada. `ShelfGrid`: filas fijas (`grid-auto-rows: var(--row-unit)`), cartela recortada, `ShelfTextCell` exportado. `AreaRoom` acepta `grid`                                                                   |
| `src/server/queries/shared.ts`                                                          | `isDrawable`: un estante dibujado (V-07) se dibuja con sus partes aunque no tenga estados (antes se descartaba)                                                                                                                                                                                                                  |
| `tests/helpers/edit-room.ts`, `seedUser.ts`                                             | `seedEditRoom(slug, name, { textRight })`: cartela a la derecha para probar choques; usuarios `editGridUser`, `editItemUser`, `editPanelUser`                                                                                                                                                                                    |

### Dónde se aplica cada regla (P3.T4)

| Criterio               | Dónde                                                                                                            | Test                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| AC-edit-20             | `GridEditor` (config RGL, mismos renderizadores, manijas e/w/s/se/sw)                                            | `GridEditor.test`, `GridEditor.drop.test`, `layout.test`, `edit-grid.e2e`                                           |
| AC-edit-21 / AC-dom-09 | `onDrag` (marca `data-invalid`) y `onDragStop` (despacha; si rechaza, remonta)                                   | `GridEditor.drop.test`, `edit-grid.e2e`                                                                             |
| AC-edit-22             | capa de cartelas ancladas (`cellBox`), cartela libre = ítem `text:{id}`                                          | `GridEditor.test`, `GridEditor.drop.test`, `layout.test`, `edit-grid.e2e`                                           |
| AC-edit-23             | teclado de `AreaEditor` sobre la grilla                                                                          | `AreaEditor.test`, `GridEditor.test`                                                                                |
| AC-edit-30             | `ItemAdjuster`, `ItemScaleControl`, `preview.ts`                                                                 | `ItemAdjuster.test`, `preview.test`, `edit-item.e2e`                                                                |
| AC-edit-31             | `ShelfPanel` (tipo de estante)                                                                                   | `ShelfPanel.test`, `edit-panel.e2e`, `queries-area-edit.int` (F-12)                                                 |
| AC-edit-32 / D-14      | `SeriesControls`                                                                                                 | `ShelfPanel.test`, `edit-panel.e2e`                                                                                 |
| AC-edit-34 / D-16      | `ShelfGrid.module.css`, `ShelfTextCell`, `useRoomWarnings`                                                       | `ShelfGrid.test`, `GridEditor.test`, `useRoomWarnings.test`, `ShelfPanel.test`                                      |
| AC-edit-35 / D-18      | `ShelfFrame` (`--work-unit`), `workRows`                                                                         | `work-size.test`, `ShelfFrame.test`, `ItemAdjuster.test`, `GridEditor.drop.test`, `edit-grid.e2e`                   |
| AC-edit-36 / D-18      | `findOverlaps`, `useRoomWarnings`, `ShelfPanel`                                                                  | `work-size.test`, `useRoomWarnings.test`, `ShelfPanel.test`, `edit-item.e2e`                                        |
| AC-edit-37 / AC-dom-68 | `minShelfColumns`, `shelfMinColumns`, reducer (`tooNarrow`), `minW`, panel                                       | `work-size.test`, `reducer.test`, `layout.test`, `ShelfPanel.test`, `edit-grid.e2e`                                 |
| AC-edit-38 / V-07      | `ShelfFrame.module.css` (puntas que se achican, pista recortada)                                                 | `ShelfFrame.test`, `edit-grid.e2e`                                                                                  |
| AC-edit-39 / AC-dom-69 | `work-placement.ts`, `ItemAdjuster` (`dragConstraints`, `FIT_ITEMS`), reducer                                    | `work-placement.test`, `reducer.test`, `ItemAdjuster.test`, `edit-item-drag.e2e`                                    |
| AC-car-10…13           | `work-placement.ts` (pista), `ItemAdjuster` (desplazamiento automático), `useRoomWarnings`, `ShelfCarouselLayer` | `work-placement.test`, `useRoomWarnings.test`, `ShelfCarouselControls.test`, `ShelfFrame.test`, `edit-carousel.e2e` |
| AC-edit-44 / A-45      | `editorRegistry`                                                                                                 | `editorRegistry.test`                                                                                               |
| AC-dom-13/16/18        | `reconcileItems`                                                                                                 | `series.test`, `shelves.int`, `series.int`, `queries-area.int`, `queries-area-edit.int`                             |
| F-06                   | "Quitar estante" del panel (`REMOVE_SHELF`)                                                                      | `ShelfPanel.test`, `edit-panel.e2e`                                                                                 |

### Desvíos de la spec (P3.T4)

- **Panel.** Fijo a un costado, arranca del lado opuesto al estante y se pasa al otro con un botón; no se arrastra libremente.
- **Tipo de estante.** `<select>` con los nombres, sin miniaturas.
- **Carrusel.** No entró en P3.T4; llegó en P3.T7 (ver [Carrusel en el editor](#carrusel-en-el-editor-p3t7)). El editor avisa cuando la fila de obras es más larga que el estante.
- **Escala en el arrastre de la manija.** El arrastre solo corre la obra; la escala se cambia con `+`/`-` o desde el panel.

### Trampas encontradas (P3.T4)

- **react-grid-layout guarda su layout interno** y solo lo reemplaza si cambian las props (`deepEqual`). Para volver atrás un suelto inválido se remonta con `key={epoch}`.
- **`useContainerWidth` en jsdom da 0.** Los tests de componente fijan `clientWidth` a 1280 (o reemplazan la librería por una de mentira para llamar `onDragStop`).
- **El CSS de react-grid-layout no se importa:** el módulo propio estiliza `.react-grid-placeholder` y `.react-resizable-handle-*` con `:global(...)` y solo tokens.
- **La unidad de la obra:** `container-type: size` en el estante y `--work-unit: calc(100cqh / var(--shelf-rows))`; en escritorio es igual a `--row-unit`, en celular sigue a la celda con zoom.
- **Manijas antes de cargar la imagen:** miden 0; se vuelven a medir con el evento `load` (captura) y `ResizeObserver`. Un arrastre sobre una caja de ancho 0 no corre nada.
- **El panel tapaba las manijas** del estante seleccionado si estaba del mismo lado: arranca del lado opuesto.
- **Estantes dibujados sin estados** (como el del seed) no se dibujaban: `isDrawable` pedía estados. Ahora alcanza con alguna parte (`shelfParts`).

### Arreglos tras la prueba del dueño (2026-12-08): estante angosto y cartela debajo

Con un estante de obra achicado a ~4 columnas y la cartela debajo:

1. **El dibujo del estante era más ancho que su caja.** Causa: las puntas del estante dibujado (`.cap`) eran `flex: none` con su ancho natural; en un estante angosto las dos puntas juntas medían más que la celda y la pista se salía. Arreglo: las puntas se achican hasta la mitad (`flex: 0 1 auto; min-width: 0; max-width: 50%`, `object-fit: cover` recortando hacia adentro) y la pista del estante dibujado tiene `overflow: hidden` de red de seguridad (AC-edit-38).
2. **La obra se salía de la caja.** Causa: nada impedía un estante más angosto que su obra (con D-18 la obra tiene tamaño propio). Arreglo (AC-edit-37, AC-dom-68): `minShelfColumns` (obra más ancha: `filas × proporción × 24/32` + 0,375 columnas del marco por código, que era `content-box` y sumaba 16 px; desde el 2026-12-09 el marco va adentro y es proporcional, ver abajo) es el `minW` de react-grid-layout y lo valida el reducer en `MOVE_RESIZE` (mouse y teclado) y en `ADJUST_ITEM`/`RESET_ITEM`. Agrandar una obra que no entra se **rechaza** con el motivo (más limpio que agrandar el estante solo, que podría chocar con otro). Solo cuando el gesto empeora: un estante guardado angosto no bloquea los demás gestos; el panel muestra el mínimo y avisa. No cuenta `offsetX` (correr la obra es a propósito).
3. **La cartela cortada a mitad de renglón y sin relleno abajo.** Causa: la caja de 2 filas (80 px a 1280) tenía 40 px de relleno fijo (8 + 8 de la caja, 12 + 12 de la cartela) y renglones de 22,5 px: el texto se cortaba donde caía. Arreglo (D-16): renglón = media fila, rellenos = un renglón en total, `-webkit-line-clamp: 2h − 1` (`textLines`) con "…"; la letra sigue a la fila (`clamp(0.75rem, 0.36 × fila, 1.125rem)`). La caja no crece (filas fijas). El alto no es configurable aparte: sale de la ubicación (debajo = 2 filas = 3 renglones). "Texto recortado" mide el alto natural sacando el recorte un instante (`textOverflows`).
4. **Bugs que salieron al probarlo:** (a) soltar una manija de tamaño hacía un `click` fuera del dibujo del estante que lo deseleccionaba (y el teclado dejaba de andar); ahora un clic dentro de un ítem de la grilla lo selecciona. (b) Motion a veces no avisa `onDragEnd` si se suelta en el mismo cuadro del último movimiento y la obra quedaba corrida a medias; la manija confirma también en su `pointerup` (una sola vez) con los valores de Motion.

### Arreglos tras la prueba del dueño (2026-12-09): mover obras dentro del estante

Con un estante dibujado de 24 columnas y una obra chica:

**Causas (reproducidas con `edit-item-drag.e2e` antes de tocar nada: arrastrar 400 px movía la obra ~54 px, su propio ancho):**

1. **El límite era ±100 % de la propia obra.** `offsetX/Y` es % de la caja de la obra y `clampOffset` lo cortaba en [-100, 100]: una obra se podía alejar de su lugar (centrada por el reparto de la fila) a lo sumo su propio ancho/alto. Una obra chica casi no se alejaba del centro; una mediana o grande no llegaba a los bordes del estante.
2. **El arrastre no tenía límites.** Motion sin `dragConstraints`: la manija y la vista previa (`translate`) seguían al mouse a cualquier lado y al soltar el recorte la traía de vuelta ("vuelve a donde estaba" / "se va hacia el centro").
3. **No había área.** `offsetY` positivo (hasta +100 %) metía la obra dentro de la tabla del estante.
4. **Teclado.** El efecto "el foco sigue al estante elegido" corría en cada cambio del layout y le sacaba el foco a la manija: la segunda flecha movía el **estante**. Además el paso era 1 % de la obra (en una chica, menos de medio píxel).
5. **Selección.** Todas las manijas tenían siempre borde punteado: no se distinguía la obra elegida de las demás ni del estante.

**Arreglo (sin librería nueva: Motion alcanzaba, faltaba el área):**

- `src/domain/work-placement.ts` (puro, AC-dom-69): `placementArea` (caja del estante hasta la línea de apoyo), `restBox`, `offsetRange` (% hacia adentro; más alta → apoyada, más ancha → centrada), `dropOffset`, `nudgeOffset`, `dragBounds` (px para Motion), `clampToRange`, `isWithinRange`; para el carrusel (largo automático, AC-car-10/11; controlado, AC-car-14…16) `trackOverflows`, `carouselAreas`, `autoScrollSpeed`, `autoScrollTick` y `revealScroll`. `OFFSET_STEP` = 0,01 (0,5 % de una obra de 800 px eran 4 px) y `OFFSET_LIMIT` = 10 000 (red de seguridad).
- `ItemAdjuster`: mide el área (la línea de apoyo es el borde de abajo de la lista de obras) y, por obra, su caja y su rango; dibuja el área (`[data-placement-area]`); `dragConstraints` = `dragBounds(...)` con `dragElastic={0}`; al soltar, `dropOffset`. La manija y la obra vuelven a 0 en un efecto de layout cuando llega el corrimiento nuevo (sin un cuadro en el lugar viejo). Mientras se arrastra no se vuelve a medir (el `translate` correría la medida).
- **Reacomodo:** después de un cambio de las obras o la grilla del estante elegido (no al elegirlo), si una obra quedó afuera se despacha `FIT_ITEMS`, que corrige el presente **sin** sumar un paso. No corre durante la vista previa de escala del panel (`canFit`).
- **Obra elegida:** borde transparente por defecto; `:focus` o `[data-dragging]` → punteado `--ctx-link`. `pointerdown` enfoca la manija. `AreaEditor` ya no le saca el foco a algo que esté adentro del estante elegido.
- Flechas: ¼ de fila (Shift 1 fila) convertidos a % con lo que mide la obra; una flecha contra el borde no suma un paso vacío.
- Panel: "Corrida X % / Y % de su tamaño, siempre dentro del área de las obras".

**Trampas:**

- Los `dragConstraints` de Motion son px **relativos a donde arranca el arrastre** (el origen del valor `x`/`y`), no coordenadas de página: se calculan desde el corrimiento actual.
- Redondear el rango **hacia adentro** (`ceil` el mínimo, `floor` el máximo): redondear al más cercano dejaba la obra un pelito afuera.
- jsdom no dibuja: `ItemAdjuster.test` reemplaza `getBoundingClientRect` por una geometría de mentira (estante 1280 × 160, línea a 136, obra `--work-rows` × 40 px centrada).

### Arreglo tras la prueba del dueño (2026-12-09): soltar la obra fuera del estante

**Síntoma:** arrastrar una obra contra un borde del área y soltar el mouse **fuera** de la caja del estante (sobre un hueco de la grilla) la dejaba dibujada afuera (≈ 120 px a la derecha); moverla de nuevo, o el estante, la devolvía.

**Causa (reproducida con `edit-item-drag.e2e`, sala `-angosto`: estante de 6 columnas con celdas vacías a la derecha):** al soltar fuera de la manija, el navegador manda el `click` al **ancestro común** de donde se apretó y donde se soltó (la sala). `AreaEditor.onClickCapture` lo tomaba como "clic en un hueco" y **deseleccionaba el estante**: la manija se desmontaba antes de su efecto de layout que vuelve el `translate` de la vista previa a 0. El corrimiento sí se guardaba bien (limitado al área, `onDragEnd` de Motion llega igual, un cuadro después), pero el `li` de la obra quedaba con `style.translate` del arrastre (los px hasta el borde) **sumado** a su corrimiento nuevo: el doble, fuera del área. Moverla otra vez pisaba ese `translate`. Soltar sobre otro estante o sobre la propia caja no lo mostraba (el clic re-elegía un estante); por eso los e2e anteriores (estante de 24 columnas) no lo veían.

**Arreglo (`WorkHandle` en `ItemAdjuster.tsx`):**

- Al empezar el arrastre se registran listeners de `window` (captura): `pointerup`, `pointercancel` y `blur` cierran el arrastre **en el mismo evento** (no esperan el `onDragEnd` de Motion, que queda de respaldo y no hace nada si ya cerró).
- El `pointerup` arma un tragador del `click` que le sigue (`stopPropagation` en captura de `window`, una vez; se desarma con un `setTimeout` por si no hay clic, p. ej. al soltar fuera de la ventana): ese clic es del arrastre, no elige ni deselecciona nada.
- `finish` lee `x`/`y` (ya limitados por `dragConstraints`), corta la sesión de Motion (`useDragControls().cancel()`, sin `onDragEnd` ni animación) y frena `x`/`y` (`stop()`): nada los mueve después del reseteo. Un solo `ADJUST_ITEM`.
- Si la manija se desmonta en pleno arrastre (p. ej. Escape), un efecto de limpieza borra el `translate` de la obra y suelta los listeners.

**Tests:** `ItemAdjuster.test` (comp, jsdom con la geometría de mentira): arrastre con eventos de puntero que termina con `pointercancel`, `pointerup` lejos (con el clic en la sala) o `blur` → la obra queda pegada arriba a la derecha del área, sin `translate`, el estante sigue elegido y un solo paso. Sin los listeners, los tres fallan. `edit-item-drag.e2e`: soltar arriba a la derecha, sobre la parte de arriba de la página y fuera de la ventana (estante ancho) y sobre celdas vacías / debajo de la sala (estante angosto) → adentro del área ±1 px apenas se suelta, sin `translate`, estante elegido, un paso.

**Trampa:** el `click` que cierra un arrastre cae en el ancestro común de `pointerdown` y `pointerup`, no en el elemento arrastrado. Todo arrastre dentro del editor que termine fuera de su elemento tiene que tragarse ese clic o el editor lo toma como "clic en un hueco".

### Decisiones del dueño (2026-12-09): obra a escala 1 justa en el estante y marco proporcional

Respuestas a las preguntas abiertas del arreglo anterior (`design.md` D-18, `edit-mode.md` decisión 13):

1. **Arriba, el área termina en el borde de la caja del estante** (lo que ya hacía `placementArea`): las obras no flotan por encima del estante.
2. **`WORK_BASE_ROWS` = 2,8 filas, marco incluido** (antes 3,25 sin el marco). Se deriva en `work-size.ts`: `DEFAULT_SHELF_ROWS × (1 − SHELF_TRACK_SHARE × (100 − CODE_SUPPORT_LINE_Y) / 100)` = 4 × (1 − 0,3 × 1) = 2,8: el alto del área de un estante de 4 filas con la tabla por código (la pista ocupa el 30 % de abajo, `--track-h`, y la línea de apoyo de la tabla es su canto). Un test compara `SHELF_TRACK_SHARE` con `--track-h` de `ShelfFrame.module.css`. A escala 1 la obra mide justo el área: apoyada, sin lugar para subir (`edit-item.e2e`).
3. **Marco proporcional y adentro.** `WorkShelf.module.css` (`.link .art`): `box-sizing: border-box` y `--art-frame: calc(var(--work-unit, var(--row-unit)) * 0.2)` (`FRAME_ROWS`; 8 px a 1280 px como antes); `ArtImage.module.css` usa `var(--art-frame, var(--space-2))` para el borde, el filo interno (la mitad) y su desplazamiento, así la ficha de la obra y el depósito no cambian. Ya no hace falta medir "lo visible" aparte: la caja `[data-shelf-item]` es todo lo que se ve (se sacaron la unión de cajas del `ItemAdjuster` y el parámetro `size` de `offsetRange`/`restBox`). `workColumns` = ((filas − 0,4) × proporción + 0,4) × 24/32, sin el margen fijo de 0,375 columnas (`FRAME_ALLOWANCE_COLUMNS` se borró).

**Ancho exacto de la caja.** El navegador redondea el borde del marco a píxeles enteros (7 px a 1280 px, 6 px a 1024 px), así que un ancho que sale de la imagen + borde varía unas décimas de píxel entre anchos, y un corrimiento grande (una obra chica en la esquina de un estante ancho: ≈ 1670 %) lo multiplica: 3,7 px a 1024 px (lo atrapó el e2e). Arreglo: `ShelfFrame` recibe `aspect` (proporción de la imagen, `workAspect`) y fija el ancho de la caja en filas (`.item[data-aspect]`); el enlace y la imagen la llenan (`object-fit: contain`). Las obras sin imagen siguen con el ancho de su contenido.

**Paridad entre anchos (resuelta):** todo lo de la obra (alto, marco, ancho) y el estante escalan con la sala, así que `translate(x%, y%)` cae en el mismo lugar relativo a cualquier ancho. `edit-item-drag.e2e` pone una obra chica en la esquina de arriba a la derecha a 1280 px y la recupera (borrador local) a 1024 y 1440 px: sigue en la esquina (±1 px) y adentro del área. Público y edición usan el mismo `ShelfFrame`/`WorkLink`.

**Impacto en el seed:** las obras (escala 1) bajan de ≈ 3,65 filas visibles (3,25 + 16 px) a 2,8 filas: ≈ 146 px → 112 px a 1280 px (−23 %). En los estantes del seed (tipo dibujado con `supportLineY` 40: área de 3,28 filas) ya no sobresalen (antes asomaban ≈ 0,37 fila por arriba); quedan ≈ 0,48 fila de aire. Los anchos mínimos bajan (una obra 4:3 a escala 1 pide 3 columnas en vez de 4) y todos los estantes del seed (12 y 24 columnas) siguen siendo válidos; no hay choques nuevos (las obras son más chicas).

**Trampas:**

- Una obra muy chica (escala 0,2 = 0,56 filas) es casi todo marco: 0,4 filas de marco y 0,16 de imagen.
- `workImageSizes` sigue usando `filas × proporción` (incluye el marco): pide una imagen apenas más grande de lo necesario, sin efecto visible.

## P5.T7: herramienta "Escondites"

`EditBar` suma **Escondites (N)** (`aria-pressed`). Activa, `AreaEditor` bloquea la grilla (`locked`) y dibuja `SpotsLayer` como la capa `mascot` de `AreaRoom` (mismo marco en % que el bichito público). El estado vive en `EditModeProvider` (`spots`), fuera del historial de estantes: suma a `dirty`, "Descartar" lo vuelve a lo guardado y `save` lo manda en `mascotSpots` solo si cambió. Detalle en [`mascot.md`](mascot.md#editor-de-escondites-p5t7-f-14).

## P3.T6: e2e de la fase 3

### Mapa de cobertura e2e (modo edición)

| Criterio                         | Spec e2e                                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-edit-01, 03                   | `edit-enter.e2e`                                                                                                                                                                            |
| AC-edit-05, 06, 14, 15           | `edit-mode.e2e`                                                                                                                                                                             |
| AC-edit-07                       | `budget.e2e` (el visitante no baja código del editor)                                                                                                                                       |
| AC-edit-08, AC-pub-19            | `draft.e2e` (nuevo): `Cache-Control` sin caché; un cambio sin invalidar se ve solo en edición; obra en borrador con su badge solo para la editora; la cookie sin sesión no suma nada (A-50) |
| AC-edit-13, 16                   | `edit-guard.e2e`                                                                                                                                                                            |
| AC-edit-21, 23, 25, 35, 37, 38   | `edit-grid.e2e`                                                                                                                                                                             |
| AC-edit-24, AC-edit-34 (paridad) | `edit-parity.e2e` (nuevo)                                                                                                                                                                   |
| AC-edit-30, 36, 39               | `edit-item.e2e`, `edit-item-drag.e2e`                                                                                                                                                       |
| AC-edit-31, 32, 34               | `edit-panel.e2e`                                                                                                                                                                            |
| AC-edit-33 (F-06), AC-edit-40    | `edit-flow.e2e`                                                                                                                                                                             |
| AC-edit-41                       | `edit-conflict.e2e`                                                                                                                                                                         |
| AC-edit-43                       | `a11y.e2e`                                                                                                                                                                                  |

### Paridad: cajas, no capturas

`edit-parity.e2e` mide, a 1280 y 1440 px y sin selección, la caja (relativa a la grilla) de cada estante, cartela e imagen de obra en la sala pública y en modo edición, y exige ±1 px y las mismas cajas en los dos. No hay línea base de píxeles: dependería del antialiasing de fuentes de cada sistema operativo (la de Windows fallaría en el CI de Linux) y cualquier cosa que cambie píxeles mueve alguna de esas cajas. También compara el recorte de la cartela (`-webkit-line-clamp`). Con P3.T7 el estante de serie es un carrusel y la sala de prueba trae 8 obras de más (`seriesExtraWorks`) para que desborde: se compara en su posición inicial (con "Obras anteriores" deshabilitada en los dos) y después de avanzar una página en cada lado, con movimiento reducido y esperando a que el scroll se quede quieto (AC-car-08).

### Bug encontrado por la paridad

La cartela (`.text`) tenía `box-sizing: content-box` con relleno. En edición (posición absoluta con alto y ancho explícitos) la caja medía el alto de sus celdas **más** el relleno vertical (165,75 px en vez de 156 a 1280 px); en público, `width: 100%` hacía lo mismo con el ancho (16 px de más, tapando parte de la columna vecina). Arreglo: `box-sizing: border-box` en `.text` y `.text[data-placed]` (`ShelfGrid.module.css`): la caja es la de sus celdas en los dos modos (D-16). `textLines` ya contaba el relleno dentro de la caja, así que los renglones no cambian.

### Carrusel en el editor (P3.T7)

El `GridEditor` dibuja el mismo `SeriesShelf` (A-43), así que el carrusel aparece igual que en público (detalle del CSS, las flechas y los atributos en [`components.md`](components.md)). Dos cosas son propias del editor:

- **Las flechas viven fuera del contenido `inert`.** El contenido del estante es `inert` (sus links no navegan), y por eso los botones de adentro no se pueden tocar. `AreaEditor` dibuja una `ShelfCarouselLayer` aparte, hermana del contenido y con `z-index: 4` (las manijas del `ItemAdjuster` son `z-index: 3`), y oculta la de adentro con CSS. `data-carousel-control` está en el `cancel` del arrastre de react-grid-layout (`DRAG_CANCEL`), así que apretar una flecha no arrastra el estante.
- **El `ItemAdjuster` ajusta la página visible.** Las manijas se miden sobre cada obra dibujada (y otra vez con cada `scroll` de la fila); las de las obras fuera de la vista se recortan a lo ancho de la fila (`.layer[data-carousel]`, `clip-path`). Para ajustar otra, se avanza con las flechas. El aviso "la fila de obras es más larga que el estante" (`useRoomWarnings`) mide `trackOverflows(scrollWidth, clientWidth)` de la fila.

#### Largo automático (2026-12-09, AC-car-10…13)

**Bug del dueño** (sala `pruebas`, serie de 8 obras en un estante de 12 columnas): mover una obra del carrusel traía todas las obras de la serie a la página visible; avanzar y mover otra, lo mismo. **Causa raíz:** `measure()` del `ItemAdjuster` calculaba el área de las obras con la **caja visible** del estante (`placementArea(caja, línea)`) para todas las obras. Una obra desplazada fuera de la vista tenía su caja en reposo fuera de esa área, así que `offsetRange` le daba un rango que no incluía su corrimiento guardado; cualquier cambio cambia la huella (`signature`) y el reacomodo (`FIT_ITEMS`, AC-edit-39) "arreglaba" todas las obras que no estaban en su rango: las corría al borde visible. Reproducido primero con `tests/e2e/edit-carousel.e2e.spec.ts` (fallaba).

**Arreglo** (decisión del dueño, `design.md` §13, "largo automático"):

- `work-placement.ts` (puro, TDD): `trackOverflows(reposos, principioDeLaPista, anchoVisible)` decía si era carrusel según el lugar **natural** de las obras (sin corrimientos; cambió el 2026-12-10, ver abajo); `carouselAreas(filaVisible, principioDeLaPista)` da `range` (desde el principio de la pista, sin final: `right = Infinity`; el alto de siempre) y `drag` (la fila visible); `autoScrollStep(punteroX, visible)` (48 px de borde, hasta 20 px por cuadro; reemplazado el 2026-12-10) y `revealScroll(caja, visible)`.
- `measure()`: principio de la pista = borde de la fila − `scrollLeft`. Si la fila es desplazable (`overflow-x` ≠ `visible`, `scrollWidth > clientWidth`) y `trackOverflows`, cada obra lleva `range` de la pista y `dragRange` de la fila visible. Sin carrusel, igual que antes. El reacomodo ya no toca obras fuera de la vista (están en su rango).
- **Arrastre:** Motion limita la obra a la fila visible (`dragRange`). Al arrancar se guarda `scrollLeft`; un `requestAnimationFrame` mira el puntero (`pointermove` de `window`) y, cerca de un borde, desplaza la fila. Primero pinta la obra con el desplazamiento nuevo (al final de la pista, su `translate` estira lo desplazable) y después mueve la fila, si no el navegador frena el desplazamiento en el final viejo. La obra se pinta con `translate = x + (scrollLeft − inicial)`; al soltar, el corrimiento es `dropOffset(x + desplazado)` contra `range`.
- **Teclado:** las flechas usan `range` (la pista); si la obra sale de la vista, en el siguiente dibujado la fila la sigue (`revealScroll`).
- **Sin encaje:** el `scroll-snap` de la fila se sacó (en edición y en público, para que sigan iguales): volvía a enganchar el desplazamiento cuando cambiaba una obra.
- **Avisos:** `measureRoom` recorta cada obra a lo ancho de la fila si la fila desborda (fuera de la vista no pisa el estante de al lado, AC-car-13); `SeriesWorkBadges` no dibuja el badge de una obra fuera de la vista y se vuelve a medir con el `scroll`.
- **Flechas sobre la tabla (AC-car-12):** ver `components.md`; no pisan las obras ni sus manijas.

#### Carrusel controlado y creado por la artista (2026-12-10, AC-car-14…16)

**Pedido del dueño** (tras probar el largo automático): arrastrar contra el borde desplazaba demasiado rápido y dejaba mucho espacio sin control; volver hacia una obra era igual de brusco. Y quería poder **crear el carrusel** corriendo una obra más allá del borde aunque las obras entren. Decisión y valores en `design.md` §13 y `shelf-carousel.md`; solo estantes de serie.

**Causas de lo incontrolable** (dos):

1. `autoScrollStep` devolvía hasta **20 px por cuadro**, sin retardo: 1200 px/s a 60 Hz, 2400 a 120 Hz, apenas el puntero tocaba la franja.
2. **Al volver**, la pista se achicaba con la obra: el `translate` de la última obra es lo que estira la fila, así que al traerla hacia adentro el `scrollWidth` bajaba por debajo de `scrollLeft + clientWidth`, el navegador recortaba `scrollLeft` y, como la obra se pinta con `x + (scrollLeft − inicial)`, el recorte volvía a achicar la pista en el siguiente movimiento: la vista quedaba pegada a la obra y toda la fila corría a la velocidad del puntero.

**Arreglo:**

- `work-placement.ts` (puro, TDD, 100 %): `autoScrollSpeed(punteroX, visible)` en px/s (0 fuera de la franja de 48 px; adentro, `40 + 280 × t²` con `t` = profundidad / 48, tope 320 en el borde y afuera) y `autoScrollTick(estado, punteroX, visible, ahora)` → `{ estado, delta }`: retardo de 300 ms en la franja (se reinicia al salir o al cambiar de borde), `dt` con el tiempo de `requestAnimationFrame` (como mucho 50 ms), `delta` en px enteros y la fracción guardada en `carry`. `trackOverflows(largoDeLaPista, anchoVisible)` pasa a comparar el `scrollWidth` (que ya suma las obras corridas) con el ancho visible.
- `measure()`: **pista** (`track`) en todo estante de serie con la fila desplazable (`overflow-x` `auto`/`scroll`, `clientWidth > 0`), entren o no las obras: `range` de la pista y `dragRange` de la fila visible. **Carrusel** (`data-carousel`, recorte de manijas) solo si `trackOverflows(scrollWidth, clientWidth)`. Un estante de obra nunca tiene pista: el área es su caja.
- **Sostener la pista (AC-car-15):** al arrancar el arrastre, la fila lleva `data-track-hold` y `--track-hold = scrollLeft + clientWidth` px; el `::after` de `.items[data-track-hold]` (`ShelfFrame.module.css`, posicionado en la fila, 1 px de alto, invisible) estira lo desplazable hasta ahí sin tocar el reparto de las obras. Cada cuadro del desplazamiento automático primero pone `--track-hold = destino + clientWidth` y después mueve la fila (al final de la pista la alarga lo justo; hacia el principio la achica con la vista) y pinta la obra. Al soltar, **después** de calcular el corrimiento (si la pista se achica, el navegador corre la fila y `scrolled()` cambiaría), se saca el sostén: la pista mide hasta la obra más lejana.
- **Teclado:** con `range` de la pista, las flechas llevan la obra más allá del borde aunque las obras entren; `revealScroll` hace que la fila la siga. De vuelta adentro, el `scrollWidth` baja y el carrusel desaparece.
- **Flechas en el editor:** la fila cambia de largo sin cambiar de tamaño (el `ResizeObserver` no se entera), así que `ShelfCarouselControls` también mira los cambios de `style` de la fila y sus obras (`MutationObserver`, `attributeFilter: ['style']`). Su propio `--row-scrollbar` solo se escribe si cambia (si no, se despertaría a sí mismo).
- **Aviso del panel:** `CAROUSEL_NOTE` = "La fila de obras es más larga que el estante: se recorre con las flechas del carrusel." (vale para los dos casos).
- **Trampa de Chromium (encontrada por el e2e de AC-car-16):** cuando cambia **solo el `transform`** de una obra (flechas del teclado, deshacer, reacomodo), Chromium no hace layout y el desborde de la fila queda viejo: la obra quedaba en x = 2051 con la fila en `scrollWidth` = 624 (lo mismo que `clientWidth`), sin carrusel ni forma de llegar a ella. Reasignar el mismo `transform` a mano o cualquier layout de la fila lo recalcula bien. En el público no pasa (la página se dibuja de cero). Arreglo: `refreshTrackOverflow(fila)` (`museum/lib/track-overflow.ts`) pone `data-reflow` (+1 px de padding, `ShelfFrame.module.css`), lee `scrollWidth` y lo saca. Lo llaman el efecto de medida de `ItemAdjuster` (cuando cambian las obras), `reveal()` de la manija (su efecto corre **antes** que el del estante) y el `MutationObserver` de `ShelfCarouselControls` (cubre deshacer con el estante sin seleccionar). Es un atributo y no el `style` para no despertar a ese mismo observador. Test: `track-overflow.test.tsx`; e2e AC-car-16.
- Tests: `work-placement.test.ts` (AC-car-14/16), `ItemAdjuster.test.tsx` (AC-car-15/16: teclado crea y saca el carrusel, tope izquierdo, estante de obra, sostén durante el arrastre), `ShelfCarouselControls.test.tsx` (AC-car-16), `ShelfFrame.test.tsx` (regla del sostén), `useRoomWarnings.test.tsx`; e2e en `edit-carousel.e2e.spec.ts` (AC-car-14/15 con tiempos medidos en la página, AC-car-16 con teclado + paridad con el público, con arrastre, y estante de obra).
