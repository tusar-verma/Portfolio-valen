# Implementación: componentes del museo

> Spec: `docs/specs/public-shared.md` (Componentes, Movimiento y accesibilidad), `docs/specs/theme.md` · Tarea: P2.T3
> Las páginas públicas (P2.T4+) se arman con esto. Los componentes **no consultan datos** y **no saben si están en modo edición** (A-43): reciben las formas de [`queries.md`](queries.md) ya resueltas.

## Archivos (`src/components/`)

**Una carpeta por componente** (ajuste aprobado por el dueño, 2026-12-05): el `.tsx`, su `.module.css` y sus tests viven juntos, y un `index.ts` re-exporta la API pública (`export * from './Foo'`). Se importa la carpeta (`from '../ArtImage'`, `from '@/components/museum/MuseumNav'`) y nunca un archivo de adentro de otro componente. Lo que no es un componente (funciones puras, registro, fixtures de test) vive en `lib/` de su grupo.

```
src/components/
  museum/
    <Componente>/            ← una por componente
      <Componente>.tsx
      <Componente>.module.css   (si tiene estilos)
      <Componente>.test.tsx     (si tiene test; extras: Scene.reduced.test.tsx)
      index.ts                  (export * from './<Componente>')
    lib/                     ← módulos compartidos, sin carpeta propia
      helpers.ts · helpers.test.ts
      blockRegistry.tsx · blockRegistry.test.tsx
      test-fixtures.ts
      no-literals.test.ts       (escanea TODO museum/, AC-theme-14)
  admin/
    ColorField/ · ContrastReport/   (misma forma)
    lib/theme-form.ts · theme-form.test.ts
```

Dependencias entre componentes: siempre por el `index` de la carpeta vecina (`'../ArtImage'`); a `lib/` por `'../lib/helpers'`. La única excepción es `ScrollLayers`, que reutiliza el CSS de `RoomBackground` (`'../RoomBackground/RoomBackground.module.css'`) porque dibuja las mismas capas.

| Carpeta (en `museum/`)                                                                    | Tipo                                | Responsabilidad                                                                                                                         |
| ----------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ArtImage/`                                                                               | servidor                            | `<img>` con `srcset` de los tamaños de Payload; `<picture>` con el poster si el medio es animado                                        |
| `AnimatedObject/`                                                                         | servidor                            | Estado pedido o `idle`; pista de hover dibujada o por código                                                                            |
| `ShelfFrame/`                                                                             | servidor                            | Estante en 3 partes + línea de apoyo + obras con `scale`/`offset`; tabla por código sin tipo                                            |
| `ShelfCarouselControls/`                                                                  | cliente (flechas) + servidor (capa) | Carrusel por desborde del estante de serie (D-17): flechas "Obras anteriores/siguientes", capa sobre el estante, ids y nombre accesible |
| `RoomBackground/` + `ScrollLayers/`                                                       | servidor / cliente                  | Fondo de sala (`repeat-y`, `cover`, `layers`); `ScrollLayers` es la isla del parallax de scroll                                         |
| `Scene/`                                                                                  | cliente                             | Isla de la escena: capas fijas (ADR 0005), paneo nativo en celular, pista "deslizá →", capa `mascot`                                    |
| `SceneStage/`                                                                             | servidor                            | Arma la escena: dibuja los objetos de cada capa (ancla por la base, ADR 0004) y se los pasa a `Scene`                                   |
| `ShelfGrid/`                                                                              | servidor                            | CSS Grid de 24 columnas, DOM en `readingOrder`, una columna en celular                                                                  |
| `ShelfText/`                                                                              | servidor                            | Cartela del estante (`auto` / `custom` con el renderer lexical)                                                                         |
| `WorkShelf/`, `SeriesShelf/`                                                              | servidor                            | Estantes de obra y de serie (D-14)                                                                                                      |
| `DoorLink/`                                                                               | servidor                            | Puerta como `<Link>` real con cartela con el nombre siempre visible                                                                     |
| `Plaque/`                                                                                 | servidor                            | Cartela genérica (`ctx-plaque`)                                                                                                         |
| `PageParts/`                                                                              | servidor                            | `Notice`, `NoticeLink`, `SrOnly`: piezas chicas que comparten las páginas                                                               |
| `MuseumNav/`                                                                              | servidor                            | `<nav aria-label="Recorrido">` + `SkipLink`                                                                                             |
| `MotionProvider/`                                                                         | cliente                             | `MotionConfig reducedMotion="user"`                                                                                                     |
| `TiltController/`                                                                         | cliente (isla)                      | Inclina hacia el cursor lo que lleva `data-tilt` (V-06): solo puntero fino y sin movimiento reducido; no renderiza nada                 |
| `ViewTransitionBoundary/`                                                                 | servidor                            | `<ViewTransition>` de React como mejora (V-03 / D-06); no hace nada si el React del entorno no lo trae                                  |
| `AreaRoom/`, `SeriesPage/`, `StoragePage/`, `StorageViewer/`, `WorkPage/`, `WorkGallery/` | servidor / cliente                  | Las piezas grandes de cada página (sala, serie, depósito, ficha de la obra y su galería)                                                |
| `lib/helpers.ts`                                                                          | puro                                | `artSources`, `pickState`, `parseAspect`, `cssUrl`, `workHref`, `seriesHref`, `itemTransform`…                                          |
| `lib/blockRegistry.tsx`                                                                   | servidor                            | `register({ kind, Renderer })` (A-45); `work` y `series` registrados                                                                    |
| `*/*.module.css`                                                                          | estilos                             | Solo tokens `var(--…)`; ningún color ni fuente literal (AC-theme-14)                                                                    |
| `lib/test-fixtures.ts`                                                                    | tests                               | Constructores de `MediaView`, `VisualView`, estantes… para los tests de componentes                                                     |

En `admin/`: `ColorField/` y `ContrastReport/` (campos del admin de `Theme`) y `lib/theme-form.ts` (puente puro formulario → dominio). Sus rutas en `src/globals/Theme.ts` apuntan al archivo (`'/components/admin/ColorField/ColorField#ColorField'`); tras moverlos se corrió `pnpm generate:importmap`.

Fuera de la carpeta: `src/domain/grid.ts` → `textRect` (AC-pub-10), `src/hooks/media/generatePoster.ts` (AC-pub-18), `src/styles/tokens.css` (tokens de `--scroll-gain`, `--door-hover-scale` y la transición de la puerta).

## Props (lo que usan las páginas)

```ts
// Servidor
<ArtImage media={MediaView} fallbackAlt={string} sizes={string}
          maxSize?={'thumb'|'shelf'|'detail'} priority?={boolean} frame?={'code'|'none'}
          decorative?={boolean} className?={string} />

<AnimatedObject visual={VisualView} state?={string /* 'idle' */} decorative?={boolean}
                alt?={string|null} sizes={string} priority?={boolean} className?={string} />

<ShelfFrame shelfType={VisualView|null} entries={ShelfEntry[]} rows?={number /* 4 */} mode?={'row'|'scroll'} carousel?={{ id, label }} className?={string} />
// ShelfEntry = { key, scale, offsetX, offsetY, node: ReactNode }

<RoomBackground background={VisualView|null} variant?={'room'|'scene'} className?>{children}</RoomBackground>

<ShelfGrid shelves={ShelfView[]} areaSlug={string} priorityCount?={number /* 2 */} />
<ShelfText text={ShelfTextView} className?={string} />
<WorkShelf shelf={WorkShelfView} priority?={boolean} />
<SeriesShelf shelf={SeriesShelfView} areaSlug={string} priority?={boolean} />

<SceneStage scene={SceneView} backdrop?={ReactNode} extras?={SceneExtra[]}
            hint?={boolean /* true */} label?={string} className?={string} />
// SceneExtra = { key, layer /* depth */, x, y, width: number|null, z, node: ReactNode }

<DoorLink name={string} href={string} visual={VisualView|null} priority?={boolean} className?={string} />
<Plaque title?={ReactNode} headingLevel?={1|2|3|4} meta?={ReactNode} as?={ElementType} className?>{children}</Plaque>
<MuseumNav back?={{ href: string, label: string } | null} />   // incluye <SkipLink />
<SkipLink />                    // solo el link (la entrada no lleva MuseumNav)
export const MAIN_ID = 'contenido' // id que debe tener el <main> de cada página
<ViewTransitionBoundary>{children}</ViewTransitionBoundary>

// Cliente
<MotionProvider>{children}</MotionProvider>   // en el layout, envolviendo el <body>
<Scene aspect={string} layers={SceneLayerSlot[]} backdrop?={ReactNode} hint?={boolean} label?={string} />
// SceneLayerSlot = { key, depth, children: ReactNode }  (normalmente lo arma SceneStage)

// blockRegistry
register({ kind: 'work'|'series', Renderer }) · getBlock(kind) · registeredKinds() · renderBlock({ shelf, areaSlug, priority })
```

Los tipos (`MediaView`, `VisualView`, `SceneView`, `ShelfView`, `ShelfTextView`…) salen de `src/server/queries/*`.

### Cómo se usa en cada página

- **Entrada** (`/`): `<SceneStage scene={data.scene} />` dentro de `<main id={MAIN_ID}>`; `<SkipLink />` (sin `MuseumNav`). Sin objetos con link: cartela con `<Plaque>` + link "Entrar al museo".
- **Sala principal** (`/museo`): `<RoomBackground background variant="scene">` pasado como `backdrop` de `SceneStage`; las puertas van en `extras`: `{ key, layer: door.layer, x, y, width, z, node: <DoorLink name href visual priority={door.y - HALL_DOOR_HEIGHT < 70} /> }`.
- **Área**: `<RoomBackground background={area.background}>` con `<ShelfGrid shelves={area.shelves} areaSlug={area.slug} />` dentro.
- **Obra** (galería): `ArtImage` con `sizes` del layout; `frame="code"` si no hay marco dibujado.

## Decisiones y cómo funciona

- **Escenas fijas (2026-12-05, [ADR 0005](../adr/0005-escenas-fijas.md)).** `Scene` ya no tiene parallax: no escribe `--mx/--my/--sx`, no usa `useSpring`/`useScroll`/`useReducedMotion` ni mueve las capas (se quitaron `--parallax-px`, `--sway-deg` y `--hover-scale`). `.layer` solo lleva `isolation: isolate`: cada capa apila sus `z` por separado y el orden entre capas es el del DOM (`depth` ascendente). Antes el `transform` de la capa hacía ese aislamiento sin querer. `--scroll-gain` (parallax de scroll de `ScrollLayers`) sigue.
- **Puertas y objetos con link crecen.** `--door-hover-scale: 1.2` (0 de movimiento → `1`) en `tokens.css`. `DoorLink.module.css` escala `.art` / `.generic` con `.door:hover` y `.door:focus-visible`; `SceneStage.module.css` escala `.link .art` con `.link:hover` / `:focus-visible`. Siempre desde `transform-origin: 50% 100%` (la base, ADR 0004). El wrapper `.object` no recibe la escala (sigue con su único `translateY(-100%)`). Se escala el dibujo y no la cartela.
- **Luz en las escenas.** `DoorLink`: `.door::before` = `--wall-spot` con máscara de degradé (foco en la pared, detrás), `.stage::after` = elipse con `radial-gradient(closest-side, var(--shadow-ink), transparent)` corrida `--shadow-dx` (sombra de contacto; en hover se ensancha con la puerta). `SceneStage`: `.link::before/::after` igual, para los objetos con link (la puerta del museo). Funciona sobre fondo dibujado y sobre el de código. Todo con tokens; con movimiento reducido solo desaparece la escala.
- **Celular (< 768 px).** El visor mide `100dvh` con `overflow-x: auto`; el lienzo toma el ancho por proporción (`--ratio`). Arranca centrado (efecto al montar). El visor es enfocable (`tabindex=0`, `role=group`) solo si realmente se desplaza.
- **Objetos de escena anclados por la base (2026-12-05, [ADR 0004](../adr/0004-escena-anclada-por-la-base.md)).** `y` es donde apoya el objeto (sus pies) y `x` su borde izquierdo. `SceneStage` pone `top: y%` en el wrapper `.object` y el CSS le suma `transform: translateY(-100%)`: el borde de abajo cae en `y`. Se eligió el wrapper porque es el único elemento que no tiene otro transform: el parallax va en la capa (`Scene.module.css`) y el hover/escala dentro de `AnimatedObject` / `ShelfFrame`, así que nada se pisa. Las puertas de la sala (`SceneExtra`) usan el mismo `place()`. Consecuencia: una fachada a todo el ancho con base `y = 100` se ve igual que antes con `y = 0` (misma proporción que la escena).
- **Resumen en la ficha (D-16, P3.T8).** `WorkPage` dibuja `<p data-work-abstract>` (`--font-text`, 1.125em) arriba de la descripción completa solo si `showAbstract` y `shortDescription` (sin espacios) tienen valor; sin descripción completa, la descripción corta no se repite (antes era el reemplazo). Test: AC-work-15.
- **Volumen y luz (2026-12-05, spec `theme.md`).** Los estilos del museo solo usan los tokens de luz de `tokens.css`: `ShelfFrame` (foco de spot `::before`, tabla con canto y cara superior `::before`, partes dibujadas con `--filter-cast`), `ArtImage` (bisel del marco por código), `RoomBackground` (viñeta + zócalo solo en modo `code`), `WorkPage` (foco detrás de la imagen principal), `AnimatedObject` / `DoorLink` / `SceneStage` (foco, sombra de contacto, `--filter-cast`) / portada de la serie (`--filter-cast`). Inclinación: `WorkLink`, `SeriesPage` y las miniaturas de `WorkGallery` llevan `data-tilt`; `TiltController` (en el layout) escribe `data-tilt-active` y `--tilt-px/-py`; el giro lo hace `tokens.css` sobre la `<img>`. `AnimatedObject` conserva su pista (solo brillo, sin balanceo): es de objetos de escena y puertas, no de las obras, así que no hay dos efectos sobre lo mismo; su filtro de hover repite `--filter-cast` para no perder la sombra.
- **Portada de la serie entera (2026-12-05).** `SeriesPage.module.css`: `.cover img { width: auto; max-width: 100%; max-height: 60dvh; object-fit: contain }` sobre `--color-wall`, centrada. Antes era un banner de `max-height: 40dvh` con `object-fit: cover` que recortaba la obra.
- **Tamaño de las imágenes de escena.** `SceneStage` calcula el `sizes` de cada objeto con `sceneImageSizes(width, aspect)` (`helpers.ts`): `width` vw en escritorio y `width × aspect` vh en celular (el lienzo mide el alto de la pantalla). Con un `sizes` fijo, la fachada a todo el ancho bajaba la versión de 400 px y se veía borrosa.
- **Pista "deslizá →".** Vive en `Scene` (no en `MuseumNav`, porque la entrada no lleva nav). El HTML del servidor nunca la trae (`useSyncExternalStore` con `getServerSnapshot = false`): aparece en el cliente si `localStorage['museo:swipe-hint-seen']` no existe, y se va al primer paneo o a los 6 s, dejando la clave. Solo se ve en celular (CSS).
- **Capa del bichito.** `Scene` siempre dibuja `<div data-layer="mascot" aria-hidden>` vacío, arriba de todo y sin eventos de puntero (Fase 5).
- **Carrusel de estante de serie por desborde (D-17 reescrita por D-18, P3.T7, spec `shelf-carousel.md`).** Solo CSS para recorrer, JS solo para las flechas.
  - _Detección:_ en escritorio la fila de obras (`.items`, un `<ul>`) de un estante en `mode="scroll"` es **siempre** `overflow-x: auto` + `overscroll-behavior-x: contain` + barra fina con colores del tema (`scrollbar-width: thin`, `scrollbar-color: color-mix(--ctx-muted 55 %) transparent`) (`@media (min-width: 768px)` en `ShelfFrame.module.css`). Sin `scroll-snap` desde el 2026-12-09 ("largo automático": el encaje movía el desplazamiento al cambiar una obra). Si las obras entran (y ninguna está corrida más allá del borde) no hay nada que desplazar ni barra; si no entran, o la artista corrió una más allá del borde (2026-12-10, AC-car-16), la fila se corre de costado. El servidor no mide nada. Sin JS: barra, trackpad, Shift + rueda y Tab (la fila lleva `tabindex="0"`). La rueda vertical no se toca. Celular (< 768 px): igual que antes (`top: 0`, sin flechas).
  - _Reparto sin cortar el principio:_ cada obra lleva `margin-inline-start: auto` y la última `margin-inline-end: auto` (n + 1 márgenes = `space-evenly`); si no sobra lugar valen 0 y la fila arranca en el borde izquierdo.
  - _Obras altas:_ `overflow-x: auto` recorta también en vertical, así que `ShelfFrame` calcula `--row-headroom` (máx. `overhangRows` de las obras con `availableRows(rows, supportY)`) y `--row-footroom` (máx. `sinkRows`) y la caja de la fila se extiende `top: calc(-headroom × --work-unit)` hacia arriba y hacia abajo lo que baja la obra más corrida. Si hay headroom, la caja agrandada no recibe el puntero (`data-overhang` → `pointer-events: none`; las obras sí). Las flechas miden el alto de la barra clásica y lo ponen en `--row-scrollbar` para que las obras sigan apoyadas en la línea.
  - _Accesibilidad:_ el `<ul>` conserva su rol de lista (axe exige que los `<li>` estén en una lista; con `role="region"` los huérfanos fallarían) y suma `aria-roledescription="carrusel"`, `aria-label="Obras de «serie», N obras"` y `tabindex="0"`. Sin JS van siempre; `ShelfCarouselControls` los saca si `scrollWidth <= clientWidth` y los vuelve a poner si desborda.
  - _Flechas (`ShelfCarouselControls`, cliente chico, no importa nada del editor):_ un `ResizeObserver` sobre la fila y sus obras + el evento `scroll` + un `MutationObserver` de los `style` de la fila y sus obras (2026-12-10: en el editor, correr una obra alarga o acorta la pista sin cambiar el tamaño de nada; `--row-scrollbar` solo se escribe si cambia, para no despertarse a sí mismo; antes de medir, `refreshTrackOverflow` de `lib/track-overflow.ts` fuerza un layout de la fila porque Chromium no recalcula el desborde cuando cambia solo un `transform`, ver `editor.md`); solo si desborda dibuja dos `<button>` ("Obras anteriores" / "Obras siguientes", `aria-controls` a la fila), deshabilitados en los extremos (el foco pasa a la otra flecha para no perderse). Avanzan `clientWidth` con `scrollBy`; con `prefers-reduced-motion` usan `behavior: 'auto'`. Ocultas en celular por CSS.
  - _Largo automático (2026-12-09, AC-car-10/11):_ la pista del carrusel es lo que ocupan las obras más lo que alguna se haya corrido más allá del final. No hay nada que calcular: el `translate` de una `<li>` suma al desbordamiento desplazable de la fila (CSS Overflow; verificado en Chromium), así que el público, el editor y la página sin JS tienen el mismo `scrollWidth` y cada obra en el mismo lugar. Hacia la izquierda un `translate` no agranda nada: por eso la pista arranca en el borde y el editor no deja correr una obra antes del principio. Desde el 2026-12-10 eso también crea el carrusel en un estante cuyas obras entran (AC-car-16): el público no necesitó cambios. Única regla solo para el editor: `.items[data-track-hold]::after` (caja vacía posicionada hasta `--track-hold`) sostiene la pista mientras se arrastra (AC-car-15); en el público el atributo nunca está.
  - _Dónde se dibujan:_ `ShelfCarouselLayer` (servidor) es una capa `position: absolute; inset: 0; z-index: 4; container-type: size` que `SeriesShelf` pone dentro del estante. AC-car-12 (2026-12-09): las flechas van **a la altura de la tabla**, en sus puntas, debajo de la línea de apoyo: `--plank-zone = 0,3 × (100 − --support-y) × 1cqh` (la parte de la pista del estante debajo de donde se apoyan las obras), `--arrow-size = clamp(24px, --plank-zone, 2.25rem)` y `--arrow-top = 100cqh − zona + max(0, (zona − tamaño) / 2)`: centradas en la franja, y si la franja es más baja que 24 px arrancan en la línea de apoyo y sobresalen por abajo (nunca hacia las obras). Con `hasMore` ("ver toda la serie", abajo a la derecha) la capa lleva `data-more` y "siguientes" se pone al lado de "anteriores". En el editor el contenido del estante es `inert` y las manijas del `ItemAdjuster` (`z-index: 3`) taparían las flechas: `AreaEditor` dibuja su propia `ShelfCarouselLayer` **fuera** del `inert` y oculta la de adentro (`.content [data-carousel-layer]`). Ids y texto: `carouselRowId(shelfId)`, `carouselLabel(title, n)`.
  - _Qué no hay:_ `site.limits.shelfMaxWorks` (eliminado), avance automático, puntos de página.
- **Tamaño de obra propio (D-18, P3.T4).** `ShelfFrame` recibe `rows` (alto del estante en filas) y pone `--shelf-rows`; su raíz es `container-type: size` y define `--work-unit: calc(100cqh / var(--shelf-rows))` (= `--row-unit` en escritorio). Cada obra tiene `height: calc(var(--work-unit) * var(--work-rows))` con `--work-rows = workRows(scale)` (2,8 filas a escala 1, D-18 2026-12-09); la imagen de `WorkLink` lleva el marco por código **adentro** (`box-sizing: border-box`) con `--art-frame: calc(var(--work-unit) * 0.2)` (8 px a 1280 px), que `ArtImage` usa para el borde y el filo interno (fuera del estante sigue siendo `--space-2`): así la caja de la obra es todo lo que se ve y escala con la sala. Con la proporción de la imagen (`ShelfEntry.aspect`, `workAspect`), la caja tiene ancho exacto (`.item[data-aspect]`: `(filas − 0,4) × proporción + 0,4` filas) y el enlace y la imagen la llenan: el navegador redondea el borde a píxeles enteros (7 px a 1280, 6 px a 1024) y sin esto el ancho variaba unas décimas de píxel, que un corrimiento de 1600 % volvía varios píxeles; el `transform` solo traslada (`itemTransform`). Las obras se reparten con márgenes automáticos (no se corta el principio si desbordan) y pueden sobresalir por arriba. `WorkLink` recibe `grid` (no `columns`) para calcular `sizes` con `workImageSizes`.
- **Dibujo del estante = su celda (AC-edit-38).** Las puntas del estante dibujado se achican hasta la mitad y se recortan hacia adentro; la pista del dibujado tiene `overflow: hidden`. Antes eran `flex: none` y en un estante angosto se salían.
- **Serie en celular sin recortes (2026-12-09).** En modo `scroll` (< 768 px) la fila `.items` tiene `overflow-x: auto`, que obliga a recortar también en vertical. Sin `top`, la fila medía lo que la obra más alta y una obra corrida hacia arriba dentro de su área (D-18) se cortaba. Ahora la fila de desplazamiento lleva `top: 0`: ocupa toda la caja del estante. Una obra más alta que el estante ("Obra encimada") todavía puede recortarse arriba en ese modo.
- **Cartela en renglones (D-16).** Desde 768 px: renglón = `--row-unit / 2`, rellenos que suman un renglón, `-webkit-line-clamp: var(--text-lines)` con `--text-lines = textLines(h) = 2h − 1` (lo pone `ShelfTextCell`, que ahora pide `rows`). El `GridEditor` define `--row-unit` en px para las cartelas del editor.
- **Filas fijas (D-16, P3.T4).** `grid-auto-rows: var(--row-unit)`: la cartela ya no agranda la fila; se recorta (`overflow: hidden`) y el editor avisa. `ShelfTextCell` (exportado) dibuja la cartela; el editor la usa ubicada a mano (`placed`). `AreaRoom` acepta `grid` para reemplazar la `ShelfGrid` (lo usa el `GridEditor`).
- **Grilla.** `ShelfGrid` ubica con `--grid-column` / `--grid-row` (variables inline; el CSS las aplica con ≥ 768 px). `--row-unit = 100cqw / 32` (40 px a 1280 px; el contenedor es `container-type: inline-size`); las filas eran `minmax(var(--row-unit), auto)` hasta P3.T4; ahora son fijas (ver "Filas fijas"). En celular, `aspect-ratio = 4w / 3h` (el de la celda de escritorio) mantiene la proporción del estante, con un tope de `MOBILE_MAX_ASPECT = 2.5`: sin él, un estante de 24 columnas (8:1) quedaba como una tira de ~45 px a todo el ancho del celular y sus obras no se veían. El DOM es `readingOrder` y cada estante va seguido de su cartela.
- **`textRect` / `occupiedRects` (AC-dom-09).** `occupiedRects(grid, text)` devuelve la grilla del estante y la celda de su cartela (`textRect`); el dominio la usa para validar que un estante con su texto no pise a otro estante ni su texto. `textRect` recorta siempre a las 24 columnas, así que el texto propio nunca sale de la grilla. `left`/`right` toman `span` (por defecto 5) recortado al espacio libre; sin lugar caen a `below` con el ancho del estante. `below`: debajo, 2 filas, `span` por defecto = ancho del estante. `free`: la celda de `freeGrid`, completando lo que falte.
- **Estante dibujado.** `--support-y` (0-100) es la línea de apoyo dentro de la pieza; las obras quedan a `(100 - support-y)%` de la altura de la pieza desde abajo (`--track-h: 30%` de la sala). Sin `supportLineY`, 50. La tabla por código apoya sobre su canto (0). `offsetX/Y` son % del propio objeto (`translate(%)`), con `transform-origin` abajo al centro.
- **`ArtImage`.** El `srcset` sale de los tamaños que existen; **nunca** el original: sin tamaños solo vale si mide ≤ 1600 px, si no devuelve `null` y loguea `[ArtImage] skip media=…`. La sala pasa `maxSize="shelf"` (nunca `detail`).
- **Puertas.** El link contiene el dibujo (decorativo) y la cartela con el nombre; el nombre accesible es el del área. `transitionTypes={['door-open']}` + `ViewTransitionBoundary` + las reglas `::view-transition-old(.door-out)` de `tokens.css` giran la puerta sobre su bisagra (solo con `prefers-reduced-motion: no-preference`). Sin soporte, navegación normal. **El layout debe envolver el contenido en `<ViewTransitionBoundary>`**.
- **`blockRegistry`.** Un `kind` sin renderizador no se dibuja y loguea `[blockRegistry] unknown kind=…`.

## Poster de los animados (AC-pub-18)

**Qué:** al subir un GIF / WebP animado / APNG se guarda su primer cuadro como `sizes.poster` (WebP, ≤ 1600 px, con transparencia). `ArtImage` lo usa en `<picture><source media="(prefers-reduced-motion: reduce)">`.

**Mecanismo elegido: hook `beforeChange` (`src/hooks/media/generatePoster.ts`) + un tamaño `poster` de relleno en `imageSizes`.**

- Payload 3.x **no puede** dar el primer cuadro por `imageSizes`: la opción `animated` de sharp se decide una vez por archivo (`createImageSizes`), no por tamaño; todos los tamaños de un animado salen animados.
- Hacerlo con campos propios no hereda el ciclo de vida del archivo (borrado, subida a R2, URLs). Un **tamaño** sí: el plugin `storage-s3` sube todo lo que esté en `data.sizes` y `req.payloadUploadSizes`; `deleteAssociatedFiles` borra los archivos de `sizes`; `url` la calcula Payload.
- Por eso `Media.upload.imageSizes` declara `poster` con `width/height: 100000` y sin `withoutEnlargement`: Payload lo **omite siempre** (`getImageResizeAction` → `'omit'`) y solo crea las columnas. El hook, con sharp, detecta si el original es animado (`pages > 1` o chunk `acTL` de APNG) y, si lo es, llena `data.sizes.poster` y el archivo:
  - **Disco local** (tests, sin R2): escribe `<nombre>-poster.webp` en `staticDir`.
  - **R2**: deja el buffer en `req.payloadUploadSizes.poster`; el `afterChange` del plugin lo sube junto a los otros tamaños (`getIncomingFiles`).
- En estáticos no hace nada (sin archivo extra). Reemplazar un animado por un estático deja el poster vacío y el plugin borra el viejo. Un fallo de sharp se loguea (`[generatePoster] failed …`) y **no** impide la subida.
- Migración `…_media_poster` (6 columnas `sizes_poster_*` + un índice). `generate:types` agrega `sizes.poster`.
- **No verificado contra R2 real** (sin credenciales): el camino R2 está cubierto con un test unitario del hook con `disableLocalStorage` (`src/hooks/media/generatePoster.test.ts`); conviene mirar un animado subido en el preview.
- `MediaView.poster` lo expone la capa de consultas (`shared.ts`).

## Dónde se aplica cada regla

| ID                | Dónde                                                               | Test                                                             |
| ----------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------- |
| A-22', A-25       | `lib/helpers.ts:artSources/altFor`, `ArtImage/`                     | `ArtImage.test.tsx` (AC-pub-05), `helpers.test.ts`               |
| V-04, V-06, D-04  | `AnimatedObject.tsx`, `helpers.ts:pickState`                        | `AnimatedObject.test.tsx` (AC-pub-06)                            |
| V-07, A-11        | `ShelfFrame.tsx`                                                    | `ShelfFrame.test.tsx` (AC-pub-09)                                |
| D-17, D-18        | `ShelfFrame.module.css`, `ShelfCarouselControls/`                   | `ShelfCarouselControls.test.tsx` (AC-car-05, 06), `carousel.e2e` |
| V-08              | `RoomBackground.tsx:effectiveMode`                                  | `RoomBackground.test.tsx`                                        |
| A-07', A-31, D-03 | `ShelfGrid.tsx`                                                     | `ShelfGrid.test.tsx` (AC-pub-07)                                 |
| A-31, AC-pub-10   | `src/domain/grid.ts:textRect`                                       | `src/domain/grid.test.ts`                                        |
| A-31, AC-dom-09   | `src/domain/grid.ts:occupiedRects/assertNoOverlap`                  | `src/domain/grid.test.ts`, `tests/int/shelves.int.spec.ts`       |
| A-45              | `blockRegistry.tsx`                                                 | `blockRegistry.test.tsx` (AC-pub-08)                             |
| D-14              | `SeriesShelf.tsx`, `helpers.ts:workHref/seriesHref`                 | `SeriesShelf.test.tsx` (AC-area-05, AC-area-14)                  |
| V-03, AC-hall-*   | `DoorLink.tsx`, `ViewTransitionBoundary.tsx`, `tokens.css`          | `DoorLink.test.tsx` (AC-hall-05/09/10)                           |
| A-30, D-01, D-02' | `Scene.tsx`, `SceneStage.tsx` (base: `top` + `translateY(-100%)`)   | `Scene.test.tsx`, `Scene.reduced.test.tsx` (AC-entrance-04/10)   |
| D-05              | `tokens.css`, `Scene.tsx`, `ScrollLayers.tsx`, `MotionProvider.tsx` | `Scene.reduced.test.tsx`; e2e (AC-pub-11, en la tarea de a11y)   |
| AC-pub-18         | `src/hooks/media/generatePoster.ts`, `Media.ts`                     | `tests/int/media-poster.int.spec.ts`, `generatePoster.test.ts`   |
| AC-theme-14       | todos los `*.tsx` / `*.css` de la carpeta                           | `no-literals.test.ts`                                            |
| AC-theme-15..17   | `TiltController.tsx`, `tokens.css`, `themes.css`, estilos del museo | `TiltController.test.tsx`, `theme.test.ts`, `volume.e2e.spec.ts` |

## Cómo depurar

- Logs: `[ArtImage] skip media=…` (sin fuente liviana), `[blockRegistry] unknown kind=…`, `[generatePoster] media=… poster=…` / `failed …`.
- Una imagen que no aparece: ¿el medio tiene tamaños? Un original > 1600 px sin tamaños no se dibuja a propósito.
- Una puerta que no crece al hover: ¿`prefers-reduced-motion` activo? Con eso `--door-hover-scale` vale 1. Las escenas no tienen parallax (ADR 0005).

## Trampas encontradas

- **Tests con `localStorage` en Node ≥ 25:** el `localStorage` experimental de Node pisa al de jsdom (`window.localStorage` queda `undefined`). Los tests de `Scene` instalan un `Storage` de memoria con `Object.defineProperty`.
- **`useReducedMotion` de `motion` lee `matchMedia` una sola vez por módulo:** el caso con movimiento reducido va en su propio archivo (`Scene.reduced.test.tsx`).
- jsdom no trae `ResizeObserver` / `IntersectionObserver` (los usa `useScroll`): los tests los reemplazan por uno vacío.
- Los CSS Modules no se procesan en vitest: los tests no miran clases sino atributos `data-*`, variables inline y estructura.
- `ViewTransition` solo existe en el React canary de Next; con el React de `node_modules` es `undefined` (por eso el wrapper `ViewTransitionBoundary`).
- Orden de Tab en la sala: las puertas (`extras`) van antes que los objetos de **su** capa, pero las capas van por `depth`; si las puertas de una sala están en capas distintas, el Tab sigue las capas (spec: "puertas por `x` creciente").
- Objeto de escena sin `width`: se dibuja al 20 % del ancho (`DEFAULT_OBJECT_WIDTH`).
