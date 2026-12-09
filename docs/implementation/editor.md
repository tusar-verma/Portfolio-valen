# Implementación: capa de edición de la sala

> Spec: `docs/specs/edit-mode.md` · Tareas: **P3.T3** y **P3.T4** (sección [P3.T4](#p3t4-grilla-editable-ajuste-de-obras-y-panel)). Siguen P3.T5 (`saveAreaLayout`), P3.T7 (carrusel) y P3.T6 (E2E de punta a punta).

Lo que hay: la rama de edición de `/area/[slug]`, la proyección compartida servidor/cliente (`projectShelf`), el estado del editor (reducer con historial), la barra, la guarda de cambios sin guardar, el borrador local, los badges "no publicado", "Ver como visitante", el bloqueo por debajo de 1024 px (D-15) y el teclado. Desde P3.T4 hay además arrastre y redimensión con el mouse (`GridEditor`), ajuste de cada obra (`ItemAdjuster`) y el panel del estante (`ShelfPanel`). Todavía **no** hay guardado (P3.T5): "Guardar" queda deshabilitado con el título "Guardar todavía no está disponible".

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
| `src/components/editor/EditModeProvider/EditModeProvider.tsx`   | Contexto: reducer + `useWideScreen` (D-15) + borrador local + `save` (llama al `onSave` que traiga P3.T5) + `UnsavedGuard`                                                         |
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
8. **Guardar.** `save()` arma `{ areaId, expectedVersion, shelves }` y llama al `onSave` que pasa la página. En P3.T3 no se pasa ninguno (llega con `saveAreaLayout` en P3.T5); el flujo `SAVE_START` → `SAVE_OK` / `SAVE_CONFLICT` / `SAVE_FAIL` ya está probado con un `onSave` de mentira.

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

Pendiente de otras tareas: AC-edit-20/21/24 y AC-edit-44 (`editorRegistry`) en P3.T4; AC-edit-40/41 y el diálogo de conflicto en P3.T5/T6; AC-edit-08 (`draft.e2e`) en P3.T6.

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
- Sin `onSave` en T3: "Guardar" deshabilitado y Ctrl+S avisa "Guardar todavía no está disponible.". El diálogo de conflicto (`SAVE_CONFLICT`) se dibuja en P3.T5.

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

| Archivo                                                                                 | Responsabilidad                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/domain/work-size.ts`                                                               | D-18, **pura**: `WORK_BASE_ROWS` (3,25), límites de escala/corrimiento, `workRows`, `clampScale`/`stepScale`/`clampOffset`, `offsetFromDrag`, `overhangRows`, `workImageSizes` (atributo `sizes`), `findOverlaps` (AC-dom-66/67)                                                                 |
| `src/components/editor/GridEditor/`                                                     | react-grid-layout 2.4 (`useContainerWidth`, `noCompactor` + `preventCollision`, 24 columnas, fila = ancho/32, sin márgenes). `layout.ts` (puro): claves `shelf:{id}`/`text:{id}`, `toGridLayout`, `cellBox`, `drawnTextRect`. Cartelas ancladas en una capa encima; las libres son ítems propios |
| `src/components/editor/ItemAdjuster/`                                                   | `ItemAdjuster`: manijas (Motion `drag`) sobre cada obra del estante seleccionado, flechas = 1 % (Shift 10 %), `+`/`-` = ±0,05. `ItemScaleControl` (panel): deslizador 0,2–3 con vista previa (`withScalePreview`, sin historial) y un paso al soltar; − / + / Restablecer                        |
| `src/components/editor/ShelfPanel/`                                                     | Panel fijo a un costado (arranca del lado opuesto al estante): título + estado, "Ver en el museo", admin en pestaña nueva, tipo de estante, cartela (ubicación y ancho), tamaño de cada obra con avisos, controles del tipo (`editorRegistry`), "Quitar estante" (F-06)                          |
| `src/components/editor/SeriesControls/`                                                 | Controles de un estante de serie: "Obras visibles" (`maxVisibleSchema`) y orden de las obras (↑/↓ y arrastre nativo); marca qué se ve y qué queda "en la serie, no en el estante"                                                                                                                |
| `src/components/editor/lib/editorRegistry.tsx`                                          | A-45: por cada `kind` de `blockRegistry`, `label`, `EditorControls` (o `null`) y `schema` zod (AC-edit-44). Solo lo importan componentes del editor: no viaja al visitante                                                                                                                       |
| `src/components/editor/lib/useRoomWarnings.ts`                                          | Avisos medidos (no bloquean): obra que pisa otro estante o una cartela (D-18), cartela que no entra (D-16), obras que no entran a lo ancho (D-17)                                                                                                                                                |
| `src/components/editor/AreaEditor/`                                                     | Pasa el `GridEditor` por el slot `grid` de `AreaRoom`; `ItemAdjuster` en el estante seleccionado; `ShelfPanel` fuera de la sala (sus teclas no mueven estantes); badges "Obra encimada" / "Texto recortado"                                                                                      |
| `src/components/editor/EditModeProvider/reducer.ts`                                     | Límites desde `@/domain/work-size`; `REORDER_ITEMS` ordena y después reconcilia; `rejection(state, action)` (el motivo de un gesto inválido, para marcar durante el arrastre)                                                                                                                    |
| `src/domain/series.ts`, `src/hooks/shelves/reconcileItems.ts`                           | `reconcileItems` conserva el **orden del estante** y agrega al final (en orden de serie) las obras nuevas (AC-dom-13/16/18)                                                                                                                                                                      |
| `src/components/museum/ShelfFrame`, `WorkShelf`, `SeriesShelf`, `ShelfGrid`, `AreaRoom` | D-18 en el público: alto de obra = `--work-rows` × `--work-unit` (`100cqh / --shelf-rows`); el `transform` solo traslada. `ShelfGrid`: filas fijas (`grid-auto-rows: var(--row-unit)`), cartela recortada, `ShelfTextCell` exportado. `AreaRoom` acepta `grid`                                   |
| `src/server/queries/shared.ts`                                                          | `isDrawable`: un estante dibujado (V-07) se dibuja con sus partes aunque no tenga estados (antes se descartaba)                                                                                                                                                                                  |
| `tests/helpers/edit-room.ts`, `seedUser.ts`                                             | `seedEditRoom(slug, name, { textRight })`: cartela a la derecha para probar choques; usuarios `editGridUser`, `editItemUser`, `editPanelUser`                                                                                                                                                    |

### Dónde se aplica cada regla (P3.T4)

| Criterio               | Dónde                                                                          | Test                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| AC-edit-20             | `GridEditor` (config RGL, mismos renderizadores, manijas e/w/s/se/sw)          | `GridEditor.test`, `GridEditor.drop.test`, `layout.test`, `edit-grid.e2e`                         |
| AC-edit-21 / AC-dom-09 | `onDrag` (marca `data-invalid`) y `onDragStop` (despacha; si rechaza, remonta) | `GridEditor.drop.test`, `edit-grid.e2e`                                                           |
| AC-edit-22             | capa de cartelas ancladas (`cellBox`), cartela libre = ítem `text:{id}`        | `GridEditor.test`, `GridEditor.drop.test`, `layout.test`, `edit-grid.e2e`                         |
| AC-edit-23             | teclado de `AreaEditor` sobre la grilla                                        | `AreaEditor.test`, `GridEditor.test`                                                              |
| AC-edit-30             | `ItemAdjuster`, `ItemScaleControl`, `preview.ts`                               | `ItemAdjuster.test`, `preview.test`, `edit-item.e2e`                                              |
| AC-edit-31             | `ShelfPanel` (tipo de estante)                                                 | `ShelfPanel.test`, `edit-panel.e2e`, `queries-area-edit.int` (F-12)                               |
| AC-edit-32 / D-14      | `SeriesControls`                                                               | `ShelfPanel.test`, `edit-panel.e2e`                                                               |
| AC-edit-34 / D-16      | `ShelfGrid.module.css`, `ShelfTextCell`, `useRoomWarnings`                     | `ShelfGrid.test`, `GridEditor.test`, `useRoomWarnings.test`, `ShelfPanel.test`                    |
| AC-edit-35 / D-18      | `ShelfFrame` (`--work-unit`), `workRows`                                       | `work-size.test`, `ShelfFrame.test`, `ItemAdjuster.test`, `GridEditor.drop.test`, `edit-grid.e2e` |
| AC-edit-36 / D-18      | `findOverlaps`, `useRoomWarnings`, `ShelfPanel`                                | `work-size.test`, `useRoomWarnings.test`, `ShelfPanel.test`, `edit-item.e2e`                      |
| AC-edit-37 / AC-dom-68 | `minShelfColumns`, `shelfMinColumns`, reducer (`tooNarrow`), `minW`, panel     | `work-size.test`, `reducer.test`, `layout.test`, `ShelfPanel.test`, `edit-grid.e2e`               |
| AC-edit-38 / V-07      | `ShelfFrame.module.css` (puntas que se achican, pista recortada)               | `ShelfFrame.test`, `edit-grid.e2e`                                                                |
| AC-edit-39 / AC-dom-69 | `work-placement.ts`, `ItemAdjuster` (`dragConstraints`, `FIT_ITEMS`), reducer  | `work-placement.test`, `reducer.test`, `ItemAdjuster.test`, `edit-item-drag.e2e`                  |
| AC-edit-44 / A-45      | `editorRegistry`                                                               | `editorRegistry.test`                                                                             |
| AC-dom-13/16/18        | `reconcileItems`                                                               | `series.test`, `shelves.int`, `series.int`, `queries-area.int`, `queries-area-edit.int`           |
| F-06                   | "Quitar estante" del panel (`REMOVE_SHELF`)                                    | `ShelfPanel.test`, `edit-panel.e2e`                                                               |

### Desvíos de la spec (P3.T4)

- **Panel.** Fijo a un costado, arranca del lado opuesto al estante y se pasa al otro con un botón; no se arrastra libremente.
- **Tipo de estante.** `<select>` con los nombres, sin miniaturas.
- **Carrusel.** No entra en P3.T4 (no es chico: necesita `--row-headroom` calculado en el servidor). Queda para P3.T7; el editor ya avisa cuando las obras no entran a lo ancho.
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
2. **La obra se salía de la caja.** Causa: nada impedía un estante más angosto que su obra (con D-18 la obra tiene tamaño propio). Arreglo (AC-edit-37, AC-dom-68): `minShelfColumns` (obra más ancha: `filas × proporción × 24/32` + 0,375 columnas del marco por código, que es `content-box` y suma 16 px) es el `minW` de react-grid-layout y lo valida el reducer en `MOVE_RESIZE` (mouse y teclado) y en `ADJUST_ITEM`/`RESET_ITEM`. Agrandar una obra que no entra se **rechaza** con el motivo (más limpio que agrandar el estante solo, que podría chocar con otro). Solo cuando el gesto empeora: un estante guardado angosto no bloquea los demás gestos; el panel muestra el mínimo y avisa. No cuenta `offsetX` (correr la obra es a propósito).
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

- `src/domain/work-placement.ts` (puro, AC-dom-69): `placementArea` (caja del estante hasta la línea de apoyo), `restBox`, `offsetRange` (% hacia adentro; más alta → apoyada, más ancha → centrada), `dropOffset`, `nudgeOffset`, `dragBounds` (px para Motion), `clampToRange`, `isWithinRange`. `OFFSET_STEP` = 0,01 (0,5 % de una obra de 800 px eran 4 px) y `OFFSET_LIMIT` = 10 000 (red de seguridad).
- `ItemAdjuster`: mide el área (la línea de apoyo es el borde de abajo de la lista de obras) y, por obra, su caja y su rango; dibuja el área (`[data-placement-area]`); `dragConstraints` = `dragBounds(...)` con `dragElastic={0}`; al soltar, `dropOffset`. La manija y la obra vuelven a 0 en un efecto de layout cuando llega el corrimiento nuevo (sin un cuadro en el lugar viejo). Mientras se arrastra no se vuelve a medir (el `translate` correría la medida).
- **Reacomodo:** después de un cambio de las obras o la grilla del estante elegido (no al elegirlo), si una obra quedó afuera se despacha `FIT_ITEMS`, que corrige el presente **sin** sumar un paso. No corre durante la vista previa de escala del panel (`canFit`).
- **Obra elegida:** borde transparente por defecto; `:focus` o `[data-dragging]` → punteado `--ctx-link`. `pointerdown` enfoca la manija. `AreaEditor` ya no le saca el foco a algo que esté adentro del estante elegido.
- Flechas: ¼ de fila (Shift 1 fila) convertidos a % con lo que mide la obra; una flecha contra el borde no suma un paso vacío.
- Panel: "Corrida X % / Y % de su tamaño, siempre dentro del área de las obras".

**Trampas:**

- Los `dragConstraints` de Motion son px **relativos a donde arranca el arrastre** (el origen del valor `x`/`y`), no coordenadas de página: se calculan desde el corrimiento actual.
- Redondear el rango **hacia adentro** (`ceil` el mínimo, `floor` el máximo): redondear al más cercano dejaba la obra un pelito afuera.
- **El marco sobresale de la caja de la obra.** El marco por código (`ArtImage`, borde `content-box` de 8 px) hace que la imagen mida el alto de su `<li>` **más 16 px**, y sobresale por arriba. "Cada píxel" se mide sobre lo visible (la unión del `<li>` y sus hijos), mientras que el % del corrimiento es del `<li>` (lo que usa `translate`): `offsetRange(visible, área, tamañoDelLi)`. La manija cubre lo visible.
- **Con la tabla por código, una obra de escala 1 no entra a lo alto de un estante de 4 filas:** la línea de apoyo es el canto de la tabla (el 30 % de abajo es la tabla), así que el área mide 2,8 filas y la obra 3,25 filas + marco. Se queda apoyada (no se puede subir) y sobresale ~0,5 fila por arriba, como ya pasaba (D-18). Con un estante dibujado de línea a la mitad (`supportLineY` 50) el área mide 3,4 filas.
- jsdom no dibuja: `ItemAdjuster.test` reemplaza `getBoundingClientRect` por una geometría de mentira (estante 1280 × 160, línea a 136, obra `--work-rows` × 40 px centrada).
- **Paridad (pendiente, pregunta abierta):** el público dibuja el mismo `translate(x%, y%)`, así que al mismo ancho de pantalla la obra está en el mismo lugar que en el editor. A **otro** ancho no es exacto: todo escala con la sala salvo el marco por código de la obra (16 px fijos, `--space-2` por lado), y el % es de la caja de la obra con marco. El error en px es ≈ `corrimiento/100 × 16 × (1 − ancho/ancho del editor)`: una obra mediana corrida 200 % que se editó a 1280 px se pasa ~6 px a 1024 px; una obra chica pegada al borde (≈1200 %) puede pasarse ~35 px. Arreglos posibles (cambian decisiones, los decide el dueño): marco proporcional a la fila (igual a 1280 px) o guardar el corrimiento en % del estante (A-11).
