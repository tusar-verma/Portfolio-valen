# Implementación: capa de edición de la sala

> Spec: `docs/specs/edit-mode.md` · Tareas: **P3.T3** (esta). Siguen P3.T4 (`GridEditor`, `ItemAdjuster`, panel), P3.T5 (`saveAreaLayout`), P3.T7 (carrusel) y P3.T6 (E2E de punta a punta).

Lo que hay: la rama de edición de `/area/[slug]`, la proyección compartida servidor/cliente (`projectShelf`), el estado del editor (reducer con historial), la barra, la guarda de cambios sin guardar, el borrador local, los badges "no publicado", "Ver como visitante", el bloqueo por debajo de 1024 px (D-15) y el teclado. Todavía **no** hay arrastre ni redimensión con el mouse (P3.T4) ni guardado (P3.T5): "Guardar" queda deshabilitado con el título "Guardar todavía no está disponible".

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
