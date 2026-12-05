# Implementación: componentes del museo

> Spec: `docs/specs/public-shared.md` (Componentes, Movimiento y accesibilidad), `docs/specs/theme.md` · Tarea: P2.T3
> Las páginas públicas (P2.T4+) se arman con esto. Los componentes **no consultan datos** y **no saben si están en modo edición** (A-43): reciben las formas de [`queries.md`](queries.md) ya resueltas.

## Archivos (`src/components/museum/`)

| Archivo                                   | Tipo               | Responsabilidad                                                                                        |
| ----------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `ArtImage.tsx`                            | servidor           | `<img>` con `srcset` de los tamaños de Payload; `<picture>` con el poster si el medio es animado       |
| `AnimatedObject.tsx`                      | servidor           | Estado pedido o `idle`; pista de hover dibujada o por código                                           |
| `ShelfFrame.tsx`                          | servidor           | Estante en 3 partes + línea de apoyo + obras con `scale`/`offset`; tabla por código sin tipo           |
| `RoomBackground.tsx` + `ScrollLayers.tsx` | servidor / cliente | Fondo de sala (`repeat-y`, `cover`, `layers`); `ScrollLayers` es la isla del parallax de scroll        |
| `Scene.tsx`                               | cliente            | Isla de la escena: parallax con el puntero, paneo en celular, pista "deslizá →", capa `mascot`         |
| `SceneStage.tsx`                          | servidor           | Arma la escena: dibuja los objetos de cada capa y se los pasa a `Scene`                                |
| `ShelfGrid.tsx`                           | servidor           | CSS Grid de 24 columnas, DOM en `readingOrder`, una columna en celular                                 |
| `ShelfText.tsx`                           | servidor           | Cartela del estante (`auto` / `custom` con el renderer lexical)                                        |
| `WorkShelf.tsx`, `SeriesShelf.tsx`        | servidor           | Estantes de obra y de serie (D-14)                                                                     |
| `blockRegistry.tsx`                       | servidor           | `register({ kind, Renderer })` (A-45); `work` y `series` registrados                                   |
| `DoorLink.tsx`                            | servidor           | Puerta como `<Link>` real con cartela con el nombre siempre visible                                    |
| `Plaque.tsx`                              | servidor           | Cartela genérica (`ctx-plaque`)                                                                        |
| `MuseumNav.tsx`                           | servidor           | `<nav aria-label="Recorrido">` + `SkipLink`                                                            |
| `MotionProvider.tsx`                      | cliente            | `MotionConfig reducedMotion="user"`                                                                    |
| `ViewTransitionBoundary.tsx`              | servidor           | `<ViewTransition>` de React como mejora (V-03 / D-06); no hace nada si el React del entorno no lo trae |
| `helpers.ts`                              | puro               | `artSources`, `pickState`, `parseAspect`, `cssUrl`, `workHref`, `seriesHref`, `itemTransform`…         |
| `*.module.css`                            | estilos            | Solo tokens `var(--…)`; ningún color ni fuente literal (AC-theme-14)                                   |
| `test-fixtures.ts`                        | tests              | Constructores de `MediaView`, `VisualView`, estantes… para los tests de componentes                    |

Fuera de la carpeta: `src/domain/grid.ts` → `textRect` (AC-pub-10), `src/hooks/media/generatePoster.ts` (AC-pub-18), `src/styles/tokens.css` (tokens de parallax y la transición de la puerta).

## Props (lo que usan las páginas)

```ts
// Servidor
<ArtImage media={MediaView} fallbackAlt={string} sizes={string}
          maxSize?={'thumb'|'shelf'|'detail'} priority?={boolean} frame?={'code'|'none'}
          decorative?={boolean} className?={string} />

<AnimatedObject visual={VisualView} state?={string /* 'idle' */} decorative?={boolean}
                alt?={string|null} sizes={string} priority?={boolean} className?={string} />

<ShelfFrame shelfType={VisualView|null} entries={ShelfEntry[]} mode?={'row'|'scroll'} className?={string} />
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
- **Sala principal** (`/museo`): `<RoomBackground background variant="scene">` pasado como `backdrop` de `SceneStage`; las puertas van en `extras`: `{ key, layer: door.layer, x, y, width, z, node: <DoorLink name href visual priority={door.y < 70} /> }`.
- **Área**: `<RoomBackground background={area.background}>` con `<ShelfGrid shelves={area.shelves} areaSlug={area.slug} />` dentro.
- **Obra** (galería): `ArtImage` con `sizes` del layout; `frame="code"` si no hay marco dibujado.

## Decisiones y cómo funciona

- **Parallax sin re-render.** `Scene` escribe `--mx`, `--my` (puntero, -1..1, suavizado con `useSpring`) y `--sx` (paneo, de `useScroll({ container, axis: 'x' })`) en el lienzo; cada capa se mueve con CSS: `translate3d(calc((var(--mx) + var(--sx) * 2) * var(--depth) * var(--parallax-px)), …)`. `--parallax-px` y `--scroll-gain` (tokens nuevos de `tokens.css`) valen 0 con `prefers-reduced-motion` (D-05); además el CSS pone `transform: none` y el JS no escribe nada con `useReducedMotion()`. Mayor `depth` = capa más cercana (más se mueve y queda arriba).
- **Celular (< 768 px).** El visor mide `100dvh` con `overflow-x: auto`; el lienzo toma el ancho por proporción (`--ratio`). Arranca centrado (efecto al montar). El visor es enfocable (`tabindex=0`, `role=group`) solo si realmente se desplaza.
- **Pista "deslizá →".** Vive en `Scene` (no en `MuseumNav`, porque la entrada no lleva nav). El HTML del servidor nunca la trae (`useSyncExternalStore` con `getServerSnapshot = false`): aparece en el cliente si `localStorage['museo:swipe-hint-seen']` no existe, y se va al primer paneo o a los 6 s, dejando la clave. Solo se ve en celular (CSS).
- **Capa del bichito.** `Scene` siempre dibuja `<div data-layer="mascot" aria-hidden>` vacío, arriba de todo y sin eventos de puntero (Fase 5).
- **Grilla.** `ShelfGrid` ubica con `--grid-column` / `--grid-row` (variables inline; el CSS las aplica con ≥ 768 px). `--row-unit = 100cqw / 32` (40 px a 1280 px; el contenedor es `container-type: inline-size`); las filas son `minmax(var(--row-unit), auto)`, así que una cartela larga agranda la fila en vez de pisar el estante siguiente. En celular, `aspect-ratio = 4w / 3h` (el de la celda de escritorio) mantiene la proporción del estante. El DOM es `readingOrder` y cada estante va seguido de su cartela.
- **`textRect`.** `left`/`right` toman `span` (por defecto 5) recortado al espacio libre; sin lugar caen a `below` con el ancho del estante. `below`: debajo, 2 filas, `span` por defecto = ancho del estante. `free`: la celda de `freeGrid`, completando lo que falte.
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

| ID                | Dónde                                                               | Test                                                           |
| ----------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| A-22', A-25       | `helpers.ts:artSources/altFor`, `ArtImage.tsx`                      | `ArtImage.test.tsx` (AC-pub-05), `helpers.test.ts`             |
| V-04, V-06, D-04  | `AnimatedObject.tsx`, `helpers.ts:pickState`                        | `AnimatedObject.test.tsx` (AC-pub-06)                          |
| V-07, A-11        | `ShelfFrame.tsx`                                                    | `ShelfFrame.test.tsx` (AC-pub-09)                              |
| V-08              | `RoomBackground.tsx:effectiveMode`                                  | `RoomBackground.test.tsx`                                      |
| A-07', A-31, D-03 | `ShelfGrid.tsx`                                                     | `ShelfGrid.test.tsx` (AC-pub-07)                               |
| A-31, AC-pub-10   | `src/domain/grid.ts:textRect`                                       | `src/domain/grid.test.ts`                                      |
| A-45              | `blockRegistry.tsx`                                                 | `blockRegistry.test.tsx` (AC-pub-08)                           |
| D-14              | `SeriesShelf.tsx`, `helpers.ts:workHref/seriesHref`                 | `SeriesShelf.test.tsx` (AC-area-05, AC-area-14)                |
| V-03, AC-hall-*   | `DoorLink.tsx`, `ViewTransitionBoundary.tsx`, `tokens.css`          | `DoorLink.test.tsx` (AC-hall-05/09/10)                         |
| A-30, D-01, D-02' | `Scene.tsx`, `SceneStage.tsx`                                       | `Scene.test.tsx`, `Scene.reduced.test.tsx` (AC-entrance-04/10) |
| D-05              | `tokens.css`, `Scene.tsx`, `ScrollLayers.tsx`, `MotionProvider.tsx` | `Scene.reduced.test.tsx`; e2e (AC-pub-11, en la tarea de a11y) |
| AC-pub-18         | `src/hooks/media/generatePoster.ts`, `Media.ts`                     | `tests/int/media-poster.int.spec.ts`, `generatePoster.test.ts` |
| AC-theme-14       | todos los `*.tsx` / `*.css` de la carpeta                           | `no-literals.test.ts`                                          |

## Cómo depurar

- Logs: `[ArtImage] skip media=…` (sin fuente liviana), `[blockRegistry] unknown kind=…`, `[generatePoster] media=… poster=…` / `failed …`.
- Una imagen que no aparece: ¿el medio tiene tamaños? Un original > 1600 px sin tamaños no se dibuja a propósito.
- Parallax que no se mueve: ¿`prefers-reduced-motion` activo en el sistema? Con eso `--parallax-px` vale 0.

## Trampas encontradas

- **Tests con `localStorage` en Node ≥ 25:** el `localStorage` experimental de Node pisa al de jsdom (`window.localStorage` queda `undefined`). Los tests de `Scene` instalan un `Storage` de memoria con `Object.defineProperty`.
- **`useReducedMotion` de `motion` lee `matchMedia` una sola vez por módulo:** el caso con movimiento reducido va en su propio archivo (`Scene.reduced.test.tsx`).
- jsdom no trae `ResizeObserver` / `IntersectionObserver` (los usa `useScroll`): los tests los reemplazan por uno vacío.
- Los CSS Modules no se procesan en vitest: los tests no miran clases sino atributos `data-*`, variables inline y estructura.
- `ViewTransition` solo existe en el React canary de Next; con el React de `node_modules` es `undefined` (por eso el wrapper `ViewTransitionBoundary`).
- Orden de Tab en la sala: las puertas (`extras`) van antes que los objetos de **su** capa, pero las capas van por `depth`; si las puertas de una sala están en capas distintas, el Tab sigue las capas (spec: "puertas por `x` creciente").
- Objeto de escena sin `width`: se dibuja al 20 % del ancho (`DEFAULT_OBJECT_WIDTH`).
