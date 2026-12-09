# Spec: modo edición de las salas

> Tarea(s): P3.T2, P3.T3, P3.T4, P3.T6 · Estado: **aprobada** (2026-12-08)
> IDs cubiertos: A-07', A-11, A-31, A-40, A-41, A-41', A-42, A-43, A-44', A-45, A-50, D-03, D-14, D-15, D-16, D-17, D-18, F-06, R-11, R-16
> Relacionadas: `layout-save.md` (la acción de guardar), `public-shared.md` (AC-pub-19), `page-area.md`, `domain-rules.md` (AC-dom-09, AC-dom-13/16/18), `shelf-carousel.md` (D-17), `docs/implementation/cache.md`

## Comportamiento

La artista acomoda **las salas de las áreas** sobre el sitio real, con los mismos dibujos que ve el público (A-43). Lo que hace en el modo edición:

- mover y redimensionar estantes en la grilla de 24 columnas;
- quitar un estante (F-06: la obra o la serie queda "sin ubicar", R-11);
- acomodar cada obra en su estante: correrla arrastrando y elegir su **tamaño propio** (escala de 0,2 a 3, D-18: no depende del estante);
- ubicar la cartela del estante (izquierda, derecha, abajo, o libre con su propia caja) y su ancho;
- elegir el tipo de estante (objetos visuales de categoría `shelf`);
- en un estante de serie: cuántas obras se ven (`maxVisible`) y cuáles, en qué orden (D-14);
- deshacer y rehacer; guardar todo junto (o nada); descartar.

La sala principal, la entrada (Fase 5) y crear obras o series en el lugar (Fase 4) quedan afuera.

### Entrar y salir (A-41', decisión del dueño 2026-12-08)

Al modo edición **se entra solo desde el admin de Payload**. El sitio público no tiene botón de edición: las páginas siguen cacheadas y el visitante no paga nada.

- **En la ficha de cada área** (vista de edición, solo si el documento ya está guardado): botón **"Editar en el museo"** → `/editar/entrar?a=/area/{slug}`. El slug es el **guardado** (no el que se está tipeando).
- **En la navegación del admin**: link **"Editar en el museo"** → `/editar/entrar?a=/museo`.
- Los dos son `<a href>` comunes, **sin prefetch** (un prefetch de una ruta que toca cookies la ejecutaría sin querer). Abren en la misma pestaña.

Rutas (Route Handlers en `src/app/(frontend)/editar/`):

| Ruta                      | Método | Qué hace                                                                                                                                                                                                                          |
| ------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/editar/entrar?a=<path>` | GET    | `payload.auth({ headers })`. Con usuario: `(await draftMode()).enable()` y redirección 307 a `a`. Sin usuario: **no** activa nada y redirige a `/admin/login?redirect=/editar/entrar?a=<path>`. Log `[edit] enter user=… path=…`. |
| `/editar/salir`           | POST   | `(await draftMode()).disable()` y redirección 303 a `a` (el formulario manda la página actual) o `/museo`. No pide sesión: salir siempre se puede. Log `[edit] exit`.                                                             |

- `a` pasa por `safeReturnPath(a)` (pura, `src/lib/edit-path.ts`): solo rutas relativas del museo que empiezan con `/` (no `//`, no `http…`, no `/admin`, `/api`, `/editar`, `/_next`); si no, `/museo`. Evita una redirección abierta.
- "Salir" es un `<form method="post" action="/editar/salir">`, **no** un `<Link>`: la guía de Draft Mode de Next 16 avisa que el prefetch de un link borraría la cookie antes del clic. Entrar y salir son navegaciones completas del navegador, así la caché del router del cliente arranca limpia en los dos sentidos.
- La cookie de Draft Mode (`__prerender_bypass`) dura lo que la sesión del navegador. No es una credencial: **cada render en modo edición y cada acción vuelven a validar la sesión de Payload** (A-50).
- Activar Draft Mode por `GET` con efecto en una cookie es aceptable acá: lo peor que logra un sitio ajeno es que la dueña, si tiene sesión, vea su propia sala en modo edición.

### Cómo se renderiza en modo edición (Cache Components + Draft Mode)

Según las docs de Next 16.4.6 incluidas en el paquete (`guides/draft-mode.md`, `directives/use-cache.md`, `functions/draft-mode.md`) y su código (`server/request/draft-mode.js`):

- Con Draft Mode, **todo scope `'use cache'` se vuelve a ejecutar en cada pedido y no se guarda**; la página sale con `Cache-Control: private, no-cache, no-store` y no entra en la caché ISR. Los visitantes siguen recibiendo la versión cacheada.
- Durante el prerender (build/ISR) `draftMode()` devuelve `isEnabled = false` **sin** volver dinámica la ruta. Por eso la página puede ramificar sin perder el cascarón estático.
- `headers()`/`cookies()` siguen prohibidos dentro de `'use cache'`, aun en Draft Mode. La sesión se lee **fuera** del componente cacheado, dentro de `<Suspense>`.

**Sala de un área (`/area/[slug]`)**, dentro del `<Suspense>` que ya existe:

```
Area({ params })
  ├─ const { isEnabled } = await draftMode()
  ├─ !isEnabled → CachedArea (igual que hoy, visitante)
  └─ isEnabled  → EditableArea (sin caché):
        editor = await getEditor()                 // payload.auth({ headers: await headers() })
        sin editor → CachedArea + EditBar en estado "sesión vencida"
        con editor → loadAreaEditState(payload, { slug }, editor)   // R-16: ve todo, con status
                     null → notFound()
                     → <EditModeProvider initial=…><AreaEditor/></EditModeProvider>
```

- `getEditor()` (`src/server/auth.ts`, P3.T2) devuelve el usuario o `null`; `requireEditor()` hace lo mismo pero lanza `UNAUTHORIZED` (para las acciones, ver `layout-save.md`). Ninguno de los dos se llama dentro de `'use cache'`.
- **Lo que queda cacheado y lo que no:**

  | Pieza                                                     | Visitante                 | Modo edición                                     |
  | --------------------------------------------------------- | ------------------------- | ------------------------------------------------ |
  | `CachedArea`, `getAreaMeta`, `getSiteMeta`, tema          | `'use cache'` + etiquetas | se re-ejecutan sin guardar (Next lo hace solo)   |
  | `EditableArea` (`loadAreaEditState` con `viewer: editor`) | nunca se ejecuta          | sin caché, en cada pedido                        |
  | Código del editor (react-grid-layout, Motion drag, panel) | **no se descarga**        | chunks propios, solo los pide la rama de edición |

- **Otras páginas** (entrada, `/museo`, obra, serie, depósito) en modo edición: se ven como el público (sus scopes se re-ejecutan sin caché) con la `EditBar` arriba en modo "solo navegación" ("Esta página todavía no se edita acá" + "Salir"). (Decisión tomada 7.)
- La `EditBar` de esas páginas sale de un slot del layout `(frontend)` dentro de su propio `<Suspense>`: lee `draftMode()` y, si está activo, `getEditor()`. Nunca hace `await` de la sesión en el nivel superior del layout (bloquearía todo el segmento).
- `generateMetadata` sigue usando `getAreaMeta` (visitante). En modo edición, un área deshabilitada se renderiza igual (la rama de edición no depende de la metadata).

### Datos del editor: `loadAreaEditState` y la proyección compartida

`loadArea(…, editor)` devuelve lo que se **dibuja** (por ejemplo, `text: null` si la cartela está vacía y solo las primeras `maxVisible` obras). El editor necesita los campos **crudos** para editarlos. Se agrega en `src/server/queries/area-edit.ts`:

```ts
interface AreaEditState {
  area: { id: number; slug: string; name: string; status: AreaStatus; layoutVersion: number }
  shelves: EditShelf[]
  catalog: {
    works: Record<number, WorkCard & { status: ContentStatus }> // de estantes de obra y de TODAS las series dibujadas
    series: Record<number, { id; title; slug; status; works: number[]; shortDescription }>
    shelfTypes: VisualView[] // category = 'shelf', no archivados (selector)
    defaultShelfType: VisualView | null
    background: VisualView | null
  }
}
interface EditShelf {
  id: number
  kind: 'work' | 'series'
  work: number | null
  series: number | null
  grid: GridRect
  text: {
    mode: 'auto' | 'custom'
    hasContent: boolean
    custom: RichText | null
    anchor: TextAnchor
    span: number | null
    freeGrid: Partial<GridRect> | null
  }
  items: ShelfItem[] // en el orden del estante (decisión tomada 1, AC-dom-13)
  maxVisible: number | null
  shelfType: number | null
}
```

- **Paridad (A-43):** la conversión `EditShelf + catalog → ShelfView` se extrae de `loadArea` a una función pura `projectShelf(shelf, catalog, viewer)` (`src/server/queries/project-shelf.ts`, sin Payload). La usan `loadArea` (servidor) y el editor (cliente, para la vista previa en vivo). Así el editor dibuja exactamente lo que dibujará el público, con `reconcileItems`, `applyMaxVisible` y la regla de "cartela vacía = sin cartela".
- `loadAreaEditState` también lo devuelve `saveAreaLayout` tras guardar (nuevo punto de partida del editor, ver `layout-save.md`).

### Capa de edición (`src/components/editor/`)

| Componente         | Responsabilidad                                                                                                                                                                                                                                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EditModeProvider` | **Cliente.** Contexto + reducer puro (`reducer.ts`) con el historial de `src/domain/history.ts`. Estado: `baseline` (lo guardado), `history` (`History<EditLayout>`), `selection`, `viewAsVisitor`, `save` (`idle`/`saving`/`error`/`conflict`), `message`. Ver "Reducer".                                                       |
| `EditBar`          | **Cliente.** Barra fija arriba, `role="toolbar"`, `aria-label="Modo edición"`. Ver "Barra".                                                                                                                                                                                                                                      |
| `AreaEditor`       | **Cliente.** Arma la sala en modo edición: `RoomBackground` + encabezado (igual que `AreaRoom`) + `GridEditor` + `ShelfPanel`. Debajo de 1024 px (D-15) o con "Ver como visitante" dibuja el `ShelfGrid` público con la proyección del estado actual.                                                                            |
| `GridEditor`       | **Cliente.** react-grid-layout 2.4.x envolviendo **los mismos** renderizadores del registro (`renderBlock`). Ver "GridEditor".                                                                                                                                                                                                   |
| `ItemAdjuster`     | **Cliente.** Ajuste de cada obra dentro del estante seleccionado (Motion drag + escala).                                                                                                                                                                                                                                         |
| `ShelfPanel`       | **Cliente.** Panel flotante del estante seleccionado: tipo, cartela, controles propios del `kind` (de `editorRegistry`), quitar, links al admin.                                                                                                                                                                                 |
| `UnsavedGuard`     | **Cliente.** Guarda de cambios sin guardar (links internos, `beforeunload`, "Salir").                                                                                                                                                                                                                                            |
| `editorRegistry`   | `registerEditor({ kind, EditorControls, schema })` (A-45). v1: `work` (sin controles extra), `series` (`maxVisible` + obras). **Precisa A-45:** vive aparte de `blockRegistry` para que el JS del editor no entre en el bundle público; un test asegura que todo `kind` de `blockRegistry` tiene su entrada en `editorRegistry`. |

Los componentes del museo (`src/components/museum/`) **no cambian ni saben** que están en modo edición: no importan nada de Payload ni de servidor, así que corren igual dentro de un componente cliente. Los links que dibujan se neutralizan en el editor (ver "Selección").

#### Reducer (`EditModeProvider/reducer.ts`, puro)

`EditLayout` = la lista de `EditShelf` editables (lo que manda Guardar). Acciones:

| Acción                                                                                                  | Efecto                                                                           |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `MOVE_RESIZE { id, grid }`                                                                              | nueva grilla del estante                                                         |
| `MOVE_TEXT { id, freeGrid }`                                                                            | caja de la cartela libre                                                         |
| `SET_TEXT { id, anchor?, span? }`                                                                       | al pasar a `free`, `freeGrid` arranca en el `textRect` actual (no se mueve nada) |
| `SET_SHELF_TYPE { id, shelfType \| null }`                                                              | `null` = el por defecto del área                                                 |
| `SET_MAX_VISIBLE { id, n \| null }`                                                                     | solo `kind = series`; `null` = todas                                             |
| `REORDER_ITEMS { id, works[] }`                                                                         | orden de las obras en un estante de serie (D-14)                                 |
| `ADJUST_ITEM { id, work, scale?, offsetX?, offsetY? }` / `RESET_ITEM`                                   | ajuste de una obra; reset = 1, 0, 0                                              |
| `REMOVE_SHELF { id }`                                                                                   | F-06: sale de la grilla; se borra al guardar                                     |
| `UNDO` / `REDO` / `DISCARD`                                                                             | historial; `DISCARD` empuja `baseline` como estado nuevo (se puede deshacer)     |
| `SELECT` / `TOGGLE_VISITOR`                                                                             | **no** entran al historial                                                       |
| `SAVE_START` / `SAVE_OK { state }` / `SAVE_FAIL { code, message }` / `SAVE_CONFLICT { currentVersion }` | ciclo de guardado                                                                |

- **Una entrada de historial por gesto** (al soltar un arrastre, al soltar el control de escala, por clic en un botón), nunca por píxel. Límite: 100 (el valor por defecto de `createHistory`; ver decisión 3).
- Antes de empujar un estado, el reducer lo valida con el dominio (`assertLayoutValid` con las cartelas: AC-dom-09, y `assertWithinBounds`). Si no pasa, **no** cambia nada y deja `message` con el texto del `DomainError` ("El texto de este estante pisa al estante «X»"). El cliente adelanta el error; el servidor vuelve a validar.
- `dirty` = `layoutDiff(baseline, present)` tiene algo (sin contar `selection` ni `viewAsVisitor`). Guardar con éxito reemplaza `baseline` por lo que devuelve el servidor; el historial se conserva (deshacer después de guardar deja la sala otra vez "con cambios").

#### Barra (`EditBar`, A-41)

`Modo edición · {nombre del área} [badge si no está activa]` · `Deshacer` · `Rehacer` · `Guardar` · `Descartar` · `Ver como visitante` (interruptor, `aria-pressed`) · `Abrir en el admin` (ficha del área, pestaña nueva) · `Salir`.

- `Guardar` deshabilitado si no hay cambios o mientras guarda ("Guardando…"). `Deshacer`/`Rehacer` según `canUndo`/`canRedo`. `Descartar` deshabilitado sin cambios.
- Indicador "Cambios sin guardar" cuando `dirty`.
- Mensajes (éxito, error, rechazo de un movimiento) en una región `aria-live="polite"`; errores de guardado en `role="alert"`.
- A-41 menciona `Editar sala`: con la entrada desde el admin ya se está editando; su lugar lo ocupa el interruptor `Ver como visitante`.
- La barra ocupa su alto arriba (empuja el contenido hacia abajo) y **no** achica el ancho de la sala: así la grilla mide lo mismo que la pública (paridad).

#### D-15: pantallas chicas

Con `matchMedia('(min-width: 1024px)')` falso, la barra muestra solo "Editá desde una computadora" y `Salir`; la sala se dibuja como la pública, sin manijas. El estado (y los cambios sin guardar) se conserva en memoria: si la ventana vuelve a ≥ 1024 px, el editor reaparece igual. Antes de hidratar se ve la sala pública (mismo renderizador), así no hay salto.

#### Selección, manijas y navegación

- Clic (o Enter/Espacio) sobre un estante lo **selecciona**: contorno con `--focus-width` y `--ctx-link`, manijas de tamaño, `ShelfPanel` abierto. **No navega**: el editor intercepta en captura los clics en `a[href]` dentro de la grilla.
- Para ir a la obra o serie: en el panel, "Ver en el museo" (navega dentro del modo edición, pasando por la guarda) y "Editar ficha completa" → `/admin/collections/works/{id}` o `/admin/collections/series/{id}` en **pestaña nueva** (no se pierden cambios).
- Clic en un hueco o `Esc`: deselecciona.
- Con un estante seleccionado, sus obras muestran el `ItemAdjuster`.
- **Badges "no publicado" (R-16):** el editor ve todo con su `status`. Marca con una cartela chica ("Borrador", "Archivada"):
  - un estante de obra cuya obra no está `published`;
  - un estante de serie cuya serie no está `published`;
  - cada obra no publicada dentro de un estante de serie (en su lugar, sin perder el orden);
  - el área: banner "Esta sala no está abierta al público (deshabilitada/archivada)".
- **"Ver como visitante"**: oculta manijas, contornos y badges, y dibuja con `projectShelf(…, visitor)`, es decir, sin lo que R-16 oculta. Mientras está activo no se puede editar; los cambios sin guardar se mantienen y se ven aplicados.

#### Teclado y accesibilidad

Atajos (desactivados si el foco está en un campo de texto o un `<select>`):

| Tecla                                  | Acción                                                 |
| -------------------------------------- | ------------------------------------------------------ |
| Tab / Shift+Tab                        | recorre los estantes en orden de lectura (D-03)        |
| Enter / Espacio                        | selecciona el estante con foco                         |
| Flechas                                | mueve el estante seleccionado 1 celda                  |
| Shift + flechas                        | cambia el tamaño (→ ancho +1, ↓ alto +1, ← / ↑ achica) |
| Supr / Retroceso                       | quita el estante seleccionado (se puede deshacer)      |
| Ctrl/Cmd+Z · Ctrl/Cmd+Shift+Z · Ctrl+Y | deshacer · rehacer · rehacer                           |
| Ctrl/Cmd+S                             | guardar (evita el diálogo del navegador)               |
| Esc                                    | deselecciona / cierra el panel o el diálogo            |

- Cada estante en la grilla es un elemento con `tabindex="0"`, `role="group"`, `aria-roledescription="estante"` y `aria-label` "«Título», columna 3, fila 10, 6 × 4"; `aria-selected` cuando está elegido. Tras mover o redimensionar, la región viva anuncia la posición nueva (o el motivo del rechazo).
- Todo lo que se hace arrastrando tiene alternativa sin arrastre (teclado y controles del panel): WCAG 2.5.7.
- Diálogos (conflicto, salir con cambios) con `<dialog>` modal, foco inicial en la acción segura y vuelta del foco al cerrar.
- Movimiento reducido (D-05): sin transiciones de react-grid-layout ni animaciones del editor.

#### Borrador local (decisión tomada 5)

- Con cada cambio (con un retardo de ~500 ms), el estado presente se guarda en `localStorage` con la clave `edit:area:{id}:v{layoutVersion}`. Se borra al guardar con éxito, al descartar hasta quedar limpio y al recargar tras un conflicto.
- Al abrir la sala en modo edición, si hay un borrador para **la misma** `layoutVersion`: "Tenés cambios sin guardar de {hora}. Recuperar · Descartar". Recuperar lo empuja como un paso del historial.
- Si hay borradores de **otra** versión de esa sala, se borran y se avisa: "Había cambios sin guardar sobre una versión vieja de la sala; se descartaron".
- Si `localStorage` no está disponible (modo privado, cuota), el editor sigue sin borrador, sin error.

#### Guarda de cambios sin guardar

Con `dirty`:

- **Links internos** (navegación del museo, "Ver en el museo"): un listener en captura sobre `a[href]` del documento frena la navegación y abre "Tenés cambios sin guardar. ¿Salir igual?" (`Guardar y seguir` · `Salir sin guardar` · `Cancelar`). Confirmado, navega con `router.push`.
- **Recargar, cerrar la pestaña o ir a otro sitio**: `beforeunload` (el diálogo del navegador).
- **"Salir"**: el mismo diálogo antes de enviar el formulario.
- **Atrás/adelante del navegador** dentro del sitio no se puede frenar de forma confiable en el App Router; lo cubre el borrador local (ver "Borrador local").

### GridEditor (react-grid-layout 2.4.x, A-07')

Solo existe en modo edición; el público sigue con CSS Grid. Configuración:

| Opción                 | Valor                                                                                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ancho                  | `useContainerWidth({ measureBeforeMount: true })`: mide el mismo contenedor que la grilla pública; renderiza la grilla recién medida                        |
| `gridConfig`           | `cols: 24`, `rowHeight: width / 32` (la misma `--row-unit` que la pública: 40 px a 1280), `margin: [0, 0]`, `containerPadding: [0, 0]`, `maxRows: Infinity` |
| `compactor`            | `noCompactor` con `preventCollision: true` (nada se empuja ni se reacomoda solo; soltar sobre otro estante vuelve atrás)                                    |
| `dragConfig`           | `threshold: 3`, `bounded: false` (la sala crece hacia abajo), `cancel` = los controles del `ItemAdjuster` y del panel                                       |
| `resizeConfig.handles` | `['e', 's', 'se', 'w', 'sw']`                                                                                                                               |
| alto                   | lo ocupado + 8 filas vacías abajo, para poder bajar estantes                                                                                                |

Elementos del layout de react-grid-layout:

- `shelf:{id}` por estante: arrastrable y redimensionable. Adentro, `renderBlock({ shelf: projectShelf(...), areaSlug, priority })`, el mismo renderizador que la sala pública.
- `text:{id}` por cartela **libre** (`free`): arrastrable y redimensionable por su cuenta (`MOVE_TEXT`).
- Las cartelas **ancladas** (`left`/`right`/`below`) **no** son elementos de react-grid-layout: se dibujan en una capa encima de la grilla, ubicadas con `textRect` y la misma cuenta de celdas (`x × ancho/24`, `y × alto de fila`). Durante el arrastre o la redimensión de su estante siguen a la posición candidata (vista previa en vivo); al soltar, quedan donde quedó el estante. Así la cartela propia nunca bloquea a su estante, y los choques con cartelas los decide el dominio al soltar (abajo). _Precisado en P3.T4: la versión anterior las ponía como elementos `static`, pero react-grid-layout no deja sacar un `static` del layout a mitad de un arrastre sin rearmar todo._
- Una cartela que no se dibuja (auto sin descripción, custom vacío) no ocupa celdas (AC-dom-09) y no se dibuja en el editor.

**Choques con cartelas en el cliente (AC-dom-09):** `preventCollision` solo conoce los elementos del layout (estantes y cartelas libres) y no sabe que la cartela anclada de un estante viaja con él. Por eso, en `onDragStop`/`onResizeStop`, el `GridEditor` manda la grilla candidata al reducer (`MOVE_RESIZE`/`MOVE_TEXT`), que la valida con el dominio (`assertWithinBounds` + `assertNoOverlap` con las cartelas). Si no vale, la grilla vuelve a la posición anterior (react-grid-layout se vuelve a montar con el layout del estado) y la región viva anuncia el motivo. Durante el arrastre (`onDrag`/`onResize`) el estante se marca (`data-invalid`, contorno con `--ctx-accent`) si la posición candidata no vale.

**Paridad con la grilla pública (D-16):** react-grid-layout ubica con `transform` absoluto y filas de alto fijo. La grilla pública pasa a **filas fijas** (`grid-auto-rows: var(--row-unit)` en `ShelfGrid.module.css`, en lugar de `minmax(var(--row-unit), auto)`), así que con columnas iguales, margen 0 y el mismo ancho las posiciones coinciden (±1 px de redondeo) siempre. Una cartela cuyo texto no entra en su caja se **corta en el último renglón entero con "…"** (`-webkit-line-clamp`/`line-clamp`) en público y en edición, sin comerse el relleno ni el borde de abajo: el renglón mide media fila (`--row-unit / 2`) y los rellenos suman un renglón, así que una caja de `h` filas lleva `2h − 1` renglones (`textLines`; debajo del estante: 2 filas = 3 renglones; al costado, las filas del estante; libre, las de su caja). La caja **no crece** al angostar el estante. El editor marca esa cartela con el badge "Texto recortado" y el aviso del panel (se mide el alto natural del texto sin el recorte; no bloquea el guardado). Precisado el 2026-12-08: el alto no es configurable aparte (sale de la ubicación); para más texto, cartela libre más alta. Por qué (D-16): la cartela de la sala es un **descriptor corto**; el detalle completo está en la ficha de la obra.

**Lugar para "+ acá" (Fase 4):** `GridEditor` acepta un `onEmptyCell?(rect)` opcional (sin uso en la Fase 3), y `EditShelf.id` está pensado para que la Fase 4 agregue estantes nuevos sin cambiar el contrato.

### ItemAdjuster (A-11, D-18)

Con un estante seleccionado, cada obra visible tiene:

- **Dos rectángulos (AC-edit-39, precisado el 2026-12-09):** con el estante elegido se ven (a) **la caja del estante** (la celda de la grilla; el contorno de selección) y (b) **el área de las obras** (`[data-placement-area]`, relleno suave y línea de puntos): a lo ancho, la caja del estante; abajo, la **línea de apoyo** (las obras se apoyan sobre el estante o flotan arriba, nunca pisan la tabla); arriba, el borde de arriba de la caja del estante. **Cada píxel visible de una obra (marco incluido) queda dentro de (b)** al arrastrar, con las flechas, al cambiar la escala y al redimensionar el estante. Excepción (D-18): una obra **más alta** que el área no entra entera: se queda apoyada en la línea (sin corrimiento vertical) y sobresale por arriba; si pisa otro estante o una cartela, sigue el aviso "Obra encimada" (no bloquea). Una obra **más ancha** que el área (un estante guardado más angosto, AC-dom-68) queda centrada. Cuentas puras en `src/domain/work-placement.ts` (AC-dom-69).
- **Correr:** arrastre con Motion (`drag`, `dragMomentum={false}`, `dragElastic={0}`, `dragConstraints` en px = el área (b) medida): la obra no puede salir mientras se arrastra, así que **queda exactamente donde se suelta** (±2 px). El resultado se guarda en `offsetX`/`offsetY` como **% de la caja de la obra** (la misma unidad que `itemTransform` en el público), redondeado a 0,01. El límite es el área, no un número: una obra chica en un estante ancho puede correrse varias veces su propio ancho (±10 000 % es solo una red de seguridad). Una entrada de historial al soltar.
- **Obra elegida (AC-edit-39):** la manija de una obra no tiene marco hasta que se la elige; la elegida (con foco, por clic o Tab, o arrastrándose) lleva **borde punteado**. El estante elegido conserva su contorno sólido: elegir una obra no cambia la selección del estante. El foco se queda en la manija después de cada ajuste (antes volvía al estante y la segunda flecha movía el estante).
- **Reacomodo:** si un gesto deja una obra fuera del área (agrandarla con + / el panel, angostar el estante), el editor la corre hasta el borde **en el mismo paso** del historial (`FIT_ITEMS` corrige el presente sin sumar un paso: un deshacer vuelve atrás las dos cosas). Lo guardado que ya estaba afuera no se toca al elegir el estante; se acomoda con el primer gesto.
- **Tamaño (escala, D-18):** control deslizante en el panel (y botones − / +), de 0,2 a 3 en pasos de 0,05. Es el **tamaño propio** de la obra en la sala: alto = `escala × 3,25` filas (`WORK_BASE_ROWS`), el ancho sale de la imagen. **No depende del estante**: redimensionar el estante no cambia sus obras. El panel muestra el alto resultante ("3,25 filas"). La vista previa es en vivo y la entrada de historial va al soltar.
- **Más alta que el estante (D-18):** se apoya en la línea del estante y sobresale hacia arriba. Si la caja de una obra pisa otro estante o una cartela dibujada, el editor la marca (`data-overhang`) y el panel avisa "«Obra» pisa el estante «X»" / "…la cartela de «X»". **No bloquea** el cambio ni el guardado (es una decisión visual de la artista). Se detecta midiendo en el cliente las cajas dibujadas (`findOverlaps`, pura).
- **Restablecer:** escala 1, offset 0.
- **Teclado:** con la obra enfocada, flechas = ¼ de fila de la sala (Shift = 1 fila; antes 1 % / 10 % de la obra, que en una obra chica era menos de un píxel), siempre dentro del área; `+`/`-` = ±0,05 de escala.
- Las obras de un estante de serie que `maxVisible` deja afuera no se ven, así que no se ajustan; sus valores se conservan.
- En un estante en modo carrusel (D-17, `shelf-carousel.md`, P3.T7) se ajustan las obras de la ventana visible; las flechas del carrusel siguen funcionando con el estante seleccionado (están en el `cancel` del arrastre de react-grid-layout).

### ShelfPanel

Panel flotante (no cambia el ancho de la sala), anclado al costado del estante seleccionado y movible. Secciones:

1. **Encabezado:** título de la obra o serie + badge de estado. Links "Ver en el museo" y "Editar ficha completa" (admin, pestaña nueva).
2. **Tipo de estante:** "Por defecto del área" + los `shelfTypes` (miniatura y nombre). Cambia en vivo. Un tipo nuevo creado en el admin aparece al recargar (F-12).
3. **Cartela:** ubicación (izquierda / derecha / abajo / libre) y ancho en columnas (`span`). Si la ubicación o el ancho chocan, se rechaza con el motivo. El **contenido** del texto (automático o personalizado) se edita en el admin: link "Editar el texto en el admin" → `/admin/collections/shelves/{id}` (decisión tomada 2). Si el texto no entra, el panel lo avisa (D-16).
4. **Controles del tipo** (`editorRegistry`): para `series`:
   - "Obras visibles": número (vacío = todas; entero ≥ 1).
   - Lista de **todas** las obras de la serie en el orden del estante, reordenable por arrastre y con botones ↑ / ↓; las primeras N marcadas "se ven", el resto "en la serie, no en el estante". Las no publicadas, con su badge.
   - Vista previa: `applyMaxVisible` sobre las visibles, igual que el público (incluido "ver toda la serie (N)").
   - Si las obras que se muestran no entran a lo ancho del estante (D-17 reescrita por D-18: carrusel por desborde), el panel lo dice: "Las obras no entran a lo ancho: se ven con las flechas del carrusel" (se mide `scrollWidth > clientWidth` de la fila).
5. **Quitar estante** (F-06): botón secundario. Se puede deshacer, así que no pide confirmación; el mensaje dice "Al guardar, «X» queda sin ubicar (sigue publicada)".

### Al guardar

`Guardar` llama a `saveAreaLayout(areaId, expectedVersion, shelves)` (`layout-save.md`):

- **Éxito:** `baseline` = el estado que devuelve el servidor (con la `layoutVersion` nueva), mensaje "Guardado". Si se quitaron estantes, el mensaje los nombra: "«X» quedó sin ubicar" (link a la lista del admin).
- **Caché pública:** la acción llama a `updateTag('area:{id}')` después del commit. El visitante siguiente **espera los datos nuevos** (no ve la versión vieja, a diferencia de `revalidateTag(tag, 'max')` de los hooks).
- **`CONFLICT`:** diálogo "Esta sala cambió en otra pestaña o en el admin desde que la abriste." `Recargar la sala` (pierde los cambios) · `Cancelar` (sigue viendo sus cambios; `Guardar` queda bloqueado hasta recargar). (Decisión tomada 6.)
- **Error de dominio** (`GRID_OVERLAP`, `R-0x_VIOLATION`…), **`INVALID_INPUT`**, **`INTERNAL`:** mensaje con el texto en español; no se guardó nada; el estado del editor queda igual.
- **`UNAUTHORIZED`:** "Tu sesión venció. Iniciá sesión en el admin (pestaña nueva) y volvé a Guardar." Los cambios se conservan.

## Reglas aplicadas

- A-41' / A-50: modo edición = Draft Mode activado tras `payload.auth`; cada render en modo edición y cada acción vuelven a validar la sesión.
- A-43 / A-07': mismos renderizadores (`renderBlock`, `projectShelf`) en público y en edición; react-grid-layout solo envuelve.
- A-31 / AC-dom-09: el cliente valida límites y choques (estantes y cartelas) antes de aceptar un cambio; el servidor vuelve a validar.
- A-42: cambios acumulados con deshacer/rehacer; guardado explícito y atómico.
- A-44': `expectedVersion` = la `layoutVersion` con la que se cargó (o la del último guardado).
- A-11 / D-14: el editor modifica solo el ajuste visual (`items`), `maxVisible` y el orden de las obras del estante; qué obras hay lo sigue diciendo la serie.
- R-11 / F-06: quitar un estante nunca toca la obra ni la serie.
- R-16: el editor ve todo, con badges; "Ver como visitante" aplica la misma visibilidad que el público.
- D-15: edición solo con ≥ 1024 px.
- D-03: el orden de tabulación de los estantes es el de lectura.
- D-16: filas fijas en la grilla; la cartela es un descriptor corto, se corta con "…" en renglones enteros si no entra y el editor avisa.
- D-18 (precisado 2026-12-08): un estante no puede ser más angosto que su obra más ancha (`minShelfColumns`; en una serie, una obra; el resto es el carrusel). Achicarlo (mouse: `minW` de react-grid-layout; teclado y reducer: `SHELF_TOO_NARROW`) o agrandar una obra más allá del estante se rechaza con el motivo; un estante guardado más angosto no bloquea otros gestos y el panel avisa. El dibujo del estante mide exactamente su celda (las puntas se achican, nunca lo empujan afuera).
- D-17 (reescrita por D-18): un estante de serie pasa a carrusel solo si sus obras no entran a lo ancho (`shelf-carousel.md`).
- D-18: cada obra tiene su tamaño propio (`escala × 3,25` filas), independiente del estante; si es más alta que el estante sobresale hacia arriba y el editor avisa sin bloquear.

## Criterios de aceptación

| ID         | Criterio (verificable)                                                                                                                                                                                                                                                                                                                                                                                                                  | Test                                                                                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-edit-01 | A-41': con sesión, `GET /editar/entrar?a=/area/x` activa Draft Mode y redirige a `/area/x`; sin sesión no activa nada y redirige al login del admin con `redirect` de vuelta                                                                                                                                                                                                                                                            | `tests/e2e/edit-enter.e2e.spec.ts`                                                                                                                                                  |
| AC-edit-02 | `safeReturnPath`: acepta `/area/x`, `/museo`, `/obra/y?serie=z`; rechaza `https://…`, `//x`, `/admin`, `/api/…`, `/editar/…`, `/_next/…`, vacío → `/museo`                                                                                                                                                                                                                                                                              | `src/lib/edit-path.test.ts`                                                                                                                                                         |
| AC-edit-03 | `POST /editar/salir` desactiva Draft Mode y vuelve a la página pública (con `Cache-Control` cacheable de nuevo); un `GET` no lo desactiva                                                                                                                                                                                                                                                                                               | `tests/e2e/edit-enter.e2e.spec.ts`                                                                                                                                                  |
| AC-edit-04 | Admin: la ficha de un área guardada muestra "Editar en el museo" con `href=/editar/entrar?a=/area/{slug guardado}`; un área nueva sin guardar no lo muestra; la navegación tiene el link general a `/museo`. Ambos son `<a>` sin prefetch                                                                                                                                                                                               | `src/components/admin/EditInMuseum/EditInMuseum.test.tsx`, `tests/e2e/admin.e2e.spec.ts`                                                                                            |
| AC-edit-05 | R-16: en modo edición, `/area/{slug}` de un área `disabled` se ve con el banner "no está abierta al público"; para un visitante sigue en 404                                                                                                                                                                                                                                                                                            | `tests/e2e/edit-mode.e2e.spec.ts`                                                                                                                                                   |
| AC-edit-06 | A-50: con la cookie de Draft Mode pero sin sesión de Payload, la sala se ve como la pública, sin manijas, y la barra dice "Tu sesión venció"                                                                                                                                                                                                                                                                                            | `tests/e2e/edit-mode.e2e.spec.ts`                                                                                                                                                   |
| AC-edit-07 | El visitante no descarga código del editor (ningún chunk con react-grid-layout ni `src/components/editor`); AC-area-11 sigue cumpliéndose y `next build` sigue marcando `/area/[slug]` como prerenderizada (◐)                                                                                                                                                                                                                          | `tests/e2e/budget.e2e.spec.ts` + revisión de la salida de `pnpm build` en CI                                                                                                        |
| AC-edit-08 | **AC-pub-19 (pendiente de la Fase 2):** con Draft Mode, la respuesta trae `Cache-Control: private, no-cache, no-store…`; un cambio escrito por la Local API sin invalidar se ve en modo edición y **no** en otra sesión de visitante (que sigue cacheada)                                                                                                                                                                               | `tests/e2e/draft.e2e.spec.ts`                                                                                                                                                       |
| AC-edit-09 | `projectShelf` da la misma `ShelfView` que `loadArea` para los mismos datos (visitante y editor); `loadAreaEditState` devuelve la cartela cruda aunque esté vacía, todas las obras de cada serie y la `layoutVersion`                                                                                                                                                                                                                   | `src/server/queries/project-shelf.test.ts`, `tests/int/queries-area-edit.int.spec.ts`                                                                                               |
| AC-edit-10 | A-42: cada acción de edición empuja una sola entrada de historial; deshacer/rehacer la recorren; el límite es 100; `SELECT` y `TOGGLE_VISITOR` no entran al historial                                                                                                                                                                                                                                                                   | `src/components/editor/EditModeProvider/reducer.test.ts`                                                                                                                            |
| AC-edit-11 | A-31 / AC-dom-09: un cambio que deja el layout inválido (fuera de las 24 columnas, estante sobre estante, estante sobre cartela ajena, cartela sobre estante o cartela) no cambia el estado y deja el mensaje del dominio                                                                                                                                                                                                               | `src/components/editor/EditModeProvider/reducer.test.ts`                                                                                                                            |
| AC-edit-12 | `dirty` sigue a `layoutDiff(baseline, present)`; `Guardar` y `Descartar` se deshabilitan sin cambios; `Descartar` vuelve a lo guardado y se puede deshacer                                                                                                                                                                                                                                                                              | `reducer.test.ts`, `src/components/editor/EditBar/EditBar.test.tsx`                                                                                                                 |
| AC-edit-13 | Con cambios sin guardar: un link interno abre el diálogo (Cancelar no navega); `beforeunload` está registrado; "Salir" pregunta. Sin cambios, nada pregunta                                                                                                                                                                                                                                                                             | `tests/e2e/edit-guard.e2e.spec.ts`                                                                                                                                                  |
| AC-edit-14 | D-15: a 1023 px la barra dice "Editá desde una computadora" y no hay manijas; a 1024 px aparece el editor; los cambios sin guardar sobreviven al cambio de ancho                                                                                                                                                                                                                                                                        | `tests/e2e/edit-mode.e2e.spec.ts`                                                                                                                                                   |
| AC-edit-15 | R-16: badges en estante de obra en borrador, estante de serie no publicada, obra en borrador dentro de una serie (en su lugar) y banner del área no activa; "Ver como visitante" los oculta junto con lo que el público no ve                                                                                                                                                                                                           | `src/components/editor/AreaEditor/AreaEditor.test.tsx`, `tests/e2e/edit-mode.e2e.spec.ts`                                                                                           |
| AC-edit-16 | Borrador local: un cambio sin guardar queda en `localStorage` con la clave de área y versión; al volver con la misma versión se ofrece Recuperar/Descartar; con otra versión se descarta y se avisa; sin `localStorage` el editor funciona igual                                                                                                                                                                                        | `src/components/editor/EditModeProvider/localDraft.test.ts`, `tests/e2e/edit-guard.e2e.spec.ts`                                                                                     |
| AC-edit-20 | A-07': `GridEditor` usa 24 columnas, `rowHeight = ancho/32`, márgenes y padding 0, `noCompactor` con `preventCollision`, y adentro de cada elemento el renderizador de `blockRegistry`                                                                                                                                                                                                                                                  | `src/components/editor/GridEditor/GridEditor.test.tsx`                                                                                                                              |
| AC-edit-21 | AC-dom-09 en el cliente: soltar un estante de modo que su cartela anclada pise otro estante vuelve a la posición anterior y anuncia el motivo; la cartela propia no bloquea a su estante                                                                                                                                                                                                                                                | `GridEditor.test.tsx`, `tests/e2e/edit-grid.e2e.spec.ts`                                                                                                                            |
| AC-edit-22 | La cartela anclada se mueve con su estante; la libre se arrastra y redimensiona sola; pasar a `free` no mueve la cartela; una cartela vacía no bloquea                                                                                                                                                                                                                                                                                  | `reducer.test.ts`, `GridEditor.test.tsx`                                                                                                                                            |
| AC-edit-23 | Teclado: flechas mueven, Shift+flechas redimensionan, Supr quita, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, Ctrl+S guarda, Esc deselecciona; la región viva anuncia la posición; los atajos no actúan dentro de un campo                                                                                                                                                                                                                          | `GridEditor.test.tsx`, `tests/e2e/edit-grid.e2e.spec.ts`                                                                                                                            |
| AC-edit-24 | **Paridad (A-43, A-07', D-16, D-17, D-18):** con filas fijas y un estante en carrusel en su posición inicial, a 1280 y 1440 px, sin selección, la caja de cada `[data-shelf-id]` y `[data-text-for]` en modo edición coincide con la pública (±1 px), y la captura de la sala difiere ≤ 1 % de píxeles                                                                                                                                  | `tests/e2e/edit-parity.e2e.spec.ts`                                                                                                                                                 |
| AC-edit-25 | Clic en un estante lo selecciona y no navega; "Ver en el museo" navega (con la guarda); "Editar ficha completa" abre `/admin/collections/{works\|series}/{id}` en pestaña nueva                                                                                                                                                                                                                                                         | `tests/e2e/edit-grid.e2e.spec.ts`                                                                                                                                                   |
| AC-edit-30 | A-11 / D-18: arrastrar una obra guarda `offsetX/Y` en % de su caja (pasos de 0,01, límite = el área de las obras, AC-edit-39), con una entrada de historial al soltar; escala (tamaño propio) de 0,2 a 3 en pasos de 0,05; Restablecer = 1, 0, 0; teclado equivalente (flechas = ¼ fila, Shift = 1 fila)                                                                                                                                | `src/components/editor/ItemAdjuster/ItemAdjuster.test.tsx`, `tests/e2e/edit-item.e2e.spec.ts`                                                                                       |
| AC-edit-31 | El selector de tipo lista "Por defecto del área" + los objetos visuales `shelf` no archivados; elegir uno cambia el dibujo en vivo                                                                                                                                                                                                                                                                                                      | `src/components/editor/ShelfPanel/ShelfPanel.test.tsx`                                                                                                                              |
| AC-edit-32 | D-14: en un estante de serie, "Obras visibles" y el orden de la lista cambian la vista previa igual que `applyMaxVisible` en público (incluido "ver toda la serie (N)"); los botones ↑/↓ reordenan sin arrastre                                                                                                                                                                                                                         | `ShelfPanel.test.tsx`                                                                                                                                                               |
| AC-edit-33 | F-06 / R-11: quitar un estante lo saca de la grilla y se puede deshacer; al guardar, la obra sigue publicada, aparece en "sin ubicar" y el mensaje la nombra                                                                                                                                                                                                                                                                            | `tests/e2e/edit-flow.e2e.spec.ts`                                                                                                                                                   |
| AC-edit-34 | D-16: una cartela con texto que no entra se corta con "…" en su último renglón entero (2h − 1 renglones, relleno intacto) igual en público y en edición, su caja no crece al angostar el estante, y el editor la marca con el aviso; guardar no se bloquea                                                                                                                                                                              | `src/components/museum/ShelfGrid/ShelfGrid.test.tsx`, `src/components/editor/lib/useRoomWarnings.test.tsx`, `tests/e2e/edit-panel.e2e.spec.ts`, `tests/e2e/edit-parity.e2e.spec.ts` |
| AC-edit-35 | D-18: redimensionar un estante (mouse o teclado) no cambia el tamaño de sus obras; cambiar la escala de una obra cambia su alto a `escala × 3,25` filas en público y en edición, sin importar el ancho ni el alto del estante                                                                                                                                                                                                           | `src/domain/work-size.test.ts`, `src/components/museum/ShelfFrame/ShelfFrame.test.tsx`, `tests/e2e/edit-grid.e2e.spec.ts`                                                           |
| AC-edit-37 | D-18: un estante no se achica por debajo de su obra más ancha (mouse, teclado y reducer); agrandar una obra que ya no entraría se rechaza con el motivo; el panel dice el ancho mínimo y avisa si lo guardado es más angosto                                                                                                                                                                                                            | `src/domain/work-size.test.ts`, `reducer.test.ts`, `layout.test.ts`, `ShelfPanel.test.tsx`, `tests/e2e/edit-grid.e2e.spec.ts`                                                       |
| AC-edit-38 | V-07 / D-18: el dibujo del estante (tabla o tres partes) mide exactamente el ancho de su celda, en público y en edición; la obra no se sale por los costados                                                                                                                                                                                                                                                                            | `ShelfFrame.test.tsx`, `tests/e2e/edit-grid.e2e.spec.ts`                                                                                                                            |
| AC-edit-39 | A-11 / D-18: con el estante elegido se ven su caja y el área de las obras (de la caja a la línea de apoyo); una obra arrastrada a cualquier punto queda donde se suelta (±2 px) y a cualquier esquina queda en el borde del área; flechas, + / − y angostar el estante tampoco la sacan (reacomodo sin paso extra); una obra más alta que el área se apoya en la línea; la obra elegida tiene borde punteado y el estante sigue elegido | `src/domain/work-placement.test.ts`, `reducer.test.ts`, `ItemAdjuster.test.tsx`, `tests/e2e/edit-item-drag.e2e.spec.ts`                                                             |
| AC-edit-36 | D-18: una obra más alta que su estante sobresale hacia arriba sin recortarse; si pisa otro estante o una cartela, el editor la marca y el panel lo avisa; guardar no se bloquea                                                                                                                                                                                                                                                         | `src/domain/work-size.test.ts`, `src/components/editor/ShelfPanel/ShelfPanel.test.tsx`, `tests/e2e/edit-item.e2e.spec.ts`                                                           |
| AC-edit-40 | Editar → Guardar → en otra sesión de visitante la sala muestra el cambio en la **primera** visita (`updateTag`)                                                                                                                                                                                                                                                                                                                         | `tests/e2e/edit-flow.e2e.spec.ts`                                                                                                                                                   |
| AC-edit-41 | A-44': dos pestañas editan la misma sala; guarda la primera; la segunda recibe el diálogo de conflicto; "Recargar la sala" trae lo de la primera                                                                                                                                                                                                                                                                                        | `tests/e2e/edit-conflict.e2e.spec.ts`                                                                                                                                               |
| AC-edit-42 | Un error de guardado (dominio, `INVALID_INPUT`, `UNAUTHORIZED`) muestra el mensaje en `role="alert"` y deja el estado del editor intacto                                                                                                                                                                                                                                                                                                | `src/components/editor/EditBar/EditBar.test.tsx`                                                                                                                                    |
| AC-edit-43 | Accesibilidad: axe sin violaciones serias en la sala en modo edición (sin selección y con un estante seleccionado y el panel abierto); todo se puede hacer sin mouse                                                                                                                                                                                                                                                                    | `tests/e2e/a11y.e2e.spec.ts`                                                                                                                                                        |
| AC-edit-44 | A-45: todo `kind` de `blockRegistry` tiene entrada en `editorRegistry`; un `kind` sin controles propios muestra solo las secciones comunes                                                                                                                                                                                                                                                                                              | `src/components/editor/lib/editorRegistry.test.tsx`                                                                                                                                 |

## Fuera de alcance

- Sala principal (puertas, F-13), entrada, escondites del bichito (F-14): Fase 5. `Hall.layoutVersion` no se usa todavía.
- Crear obras o series en el lugar, "+ acá", agregar a su sala, colocar una serie en otra sala (F-01…F-05): Fase 4. Queda el gancho `onEmptyCell` y el `id` opcional en el contrato.
- Editar el contenido del texto de la cartela en el lugar (decisión tomada 2: se edita en el admin).
- Vista previa del celular (D-03) dentro del editor: el celular se sigue viendo en el sitio público.
- Botón de edición en el sitio público (decisión del dueño: solo desde el admin). "Ver en el museo" desde las fichas de obras y series: Fase 4.
- Edición colaborativa o en tiempo real: hay una sola editora; los conflictos se resuelven con A-44'.
- Dependencias nuevas que esto agrega: `react-grid-layout` 2.4.x (P3.T4).

## Decisiones tomadas (2026-12-08)

El dueño aprobó las recomendaciones de este borrador:

1. **Orden de las obras en un estante de serie (D-14):** `reconcileItems` conserva el orden del estante y agrega al final, en el orden de la serie, las obras nuevas. "Cuáles se ven" = las primeras `maxVisible`. Cambian AC-dom-13/16/18 (`domain-rules.md`).
2. **Texto de la cartela:** en la Fase 3 el modo edición solo cambia ubicación y ancho; el contenido se edita en el admin.
3. **Historial:** 100 pasos, uno por gesto.
4. **"Descartar":** vuelve a lo guardado como un paso más del historial, sin confirmación.
5. **Borrador local:** sí, en `localStorage` por área y versión (sección "Borrador local").
6. **Conflicto:** `Recargar la sala` · `Cancelar`; sin "guardar igual" ni rebase.
7. **Otras páginas en modo edición:** se ven como el público, con la barra en modo "solo navegación".
8. **Filas fijas en la grilla pública (D-16):** la cartela que no entra se recorta y el editor avisa. Motivo del dueño: en la sala, el texto junto al estante es un **descriptor corto**; el detalle completo está en la ficha de la obra, que opcionalmente muestra ese mismo descriptor como resumen (P3.T8).
9. **Límites configurables:** viven en el global `site` (grupo "Límites"), ver `layout-save.md`. El carrusel de estante (D-17) ya no usa un límite: es por desborde (D-18, `shelf-carousel.md`).
10. **Tamaño propio de las obras (D-18, 2026-12-08, tras probar P3.T3):** la escala de `items` es el tamaño de la obra en la sala (`escala × 3,25` filas), no una fracción del estante; redimensionar el estante no cambia sus obras; una obra más alta que su estante sobresale hacia arriba y el editor avisa sin bloquear.
11. **Escrituras del admin:** toda escritura de layout fuera de la acción sube `layoutVersion`, incluida la reconciliación de `items` (ver `layout-save.md`).
12. **Área de las obras (D-18 precisado, 2026-12-09, tras probar P3.T4):** las obras se mueven dentro del área (caja del estante hasta la línea de apoyo) y quedan donde se sueltan; el límite de ±100 % de la propia obra se reemplaza por el área; nunca por debajo de la línea de apoyo; una obra más alta que el área se apoya en la línea y sobresale (D-18). Ver AC-edit-39.
