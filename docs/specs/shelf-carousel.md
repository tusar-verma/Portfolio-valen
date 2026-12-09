# Spec: carrusel de estante de serie

> Tarea(s): P3.T7 · Estado: **aprobada, implementada** (2026-12-08; reescrita el mismo día por D-18; "largo automático" y flechas sobre la tabla, 2026-12-09)
> IDs cubiertos: D-03, D-05, D-14, D-17, D-18, A-43, A-45, V-01
> Relacionadas: `page-area.md` (estante de serie), `public-shared.md` (`SeriesShelf`, `ShelfFrame`), `edit-mode.md` (editor y paridad)

## Comportamiento

Un estante de serie pasa a **carrusel cuando sus obras no entran a lo ancho del estante** (D-17, reescrita por D-18 el 2026-12-08). Cada obra tiene su propio tamaño en la sala (D-18: `scale × 2,8` filas de alto con su marco, con el ancho de su imagen), así que **no hay un número fijo** de obras por estante: tres obras grandes pueden desbordar un estante en el que entran ocho chicas.

- **Escritorio (≥ 768 px):** si la fila de obras es más ancha que el estante, las obras corren de costado dentro del estante (sin encaje desde el 2026-12-09, ver "Largo automático"). A la altura de la tabla del estante, en sus puntas, dos flechas ("Obras anteriores" / "Obras siguientes") avanzan **una página visible** (el ancho visible de la fila). Una flecha se deshabilita en su extremo. El estante dibujado (V-07) no se mueve: solo corre la fila de obras.
- **Si entran:** igual que hoy, repartidas a lo ancho del estante con el mismo espacio entre ellas y a los costados (equivalente a `space-evenly`), sin flechas ni barra.
- **Celular (< 768 px, D-03):** sigue como hoy: las obras de un estante de serie se desplazan de costado con el dedo (`page-area.md`); el carrusel no agrega nada. Sin flechas.

Los estantes de obra (una sola obra) nunca son carrusel. Una obra más ancha que su estante de obra lo desborda a los costados (D-18); el editor avisa si pisa algo.

### Qué cambió respecto de la primera versión (D-17 original)

La primera versión fijaba **K = 6** obras a la vez (`site.limits.shelfMaxWorks`, rango 3–12) y repartía el ancho del estante entre K. Con D-18 el ancho de cada obra ya no sale del estante, así que K no dice si las obras entran. Por eso:

- **`site.limits.shelfMaxWorks` se elimina.** Nunca llegó al código (los límites son de P3.T5): no hay migración. Un tope por estante ya existe y lo elige la artista: `maxVisible` (D-14).
- Las flechas avanzan una **página visible** (el `clientWidth` de la fila), no K obras.
- La sala no lee `site` para el carrusel: `loadArea`/`projectShelf` no cambian y la página de la sala no suma la etiqueta `site` por esto.

### Relación con D-14 (`maxVisible`, obras elegidas, "ver toda la serie")

1. **Qué obras van en el estante (D-14):** las visibles de la serie en el **orden del estante**, recortadas a `maxVisible` si la artista lo puso (`applyMaxVisible`). Si quedan obras afuera, "ver toda la serie (N)" con N = total visible.
2. **Si hace falta carrusel (D-17/D-18):** solo si esas obras, con su tamaño propio, no entran a lo ancho.

### Cómo se detecta el desborde sin JS (solo CSS)

No se mide nada en el servidor (no conoce el ancho de la pantalla) ni hace falta JS para recorrer:

- En escritorio, la fila de obras de un estante de serie es **siempre** un contenedor `overflow-x: auto` con `overscroll-behavior-x: contain` y una barra fina con colores del tema (`scrollbar-width: thin`, `scrollbar-color` con `--ctx-muted`; la clásica de Windows era gruesa y oscura sobre la tabla). Si las obras entran, no hay nada que desplazar: no aparece barra ni se nota el contenedor.
- Reparto parejo **sin cortar el principio** cuando desborda: cada obra lleva `margin-inline-start: auto` y la última además `margin-inline-end: auto` (n + 1 márgenes automáticos = `space-evenly`); cuando no sobra espacio, los márgenes automáticos valen 0 y la fila empieza en el borde izquierdo (con `justify-content: space-evenly` el desborde se repartiría a los dos lados y las primeras obras quedarían fuera de alcance).
- **Obras más altas que el estante (D-18) y el recorte del scroll:** un contenedor con `overflow-x: auto` recorta también en vertical. Para que una obra alta siga sobresaliendo hacia arriba, la caja de la fila se extiende hacia arriba (y hacia abajo) lo que necesitan sus obras: el servidor conoce el alto de cada obra en filas (`scale × 2,8`, marco incluido) y su corrimiento, así que `SeriesShelf` pasa `--row-headroom` (filas que sobresalen por encima del estante, máximo entre las obras mostradas) y la fila se dibuja con ese margen. Lo que la caja agranda es transparente y deja pasar el puntero (`pointer-events: none` en la caja vacía, `auto` en las obras y en la barra de desplazamiento).
- Las flechas son una mejora (en el editor van fuera del contenido `inert`, ver `components.md`): `ShelfCarouselControls` (cliente, chico) mira `scrollWidth > clientWidth` con un `ResizeObserver` y solo entonces las dibuja.

### Sin JavaScript, accesibilidad, movimiento reducido

- **Sin JS (V-01):** la fila se recorre igual (barra visible, trackpad, Shift + rueda, Tab).
- **Accesibilidad:** cuando desborda, el contenedor (el `<ul>` de las obras, que conserva su rol de lista: axe exige que los `<li>` estén en una lista) lleva `aria-roledescription="carrusel"`, `aria-label="Obras de «{serie}», {n} obras"` y `tabindex="0"` (axe pide que un contenedor con scroll se alcance con el teclado). Sin JS esos atributos van siempre (no se sabe si desborda); con JS se sacan si no desborda. Cada obra sigue siendo un `<a href>` real. Las flechas son `<button>` con nombre, `aria-controls` hacia la región, y se deshabilitan en los extremos. No hay avance automático.
- **Movimiento reducido (D-05):** las flechas desplazan con `behavior: 'auto'` (salto) en vez de `smooth`; CSS `scroll-behavior: auto`.
- La rueda vertical del mouse **no** se convierte en desplazamiento horizontal: sigue bajando la página (decisión 1).

### Datos y renderizador

- Sin datos nuevos: `SeriesShelfView.works` ya trae `scale` y `offsetX/Y` de cada obra.
- `ShelfFrame` en modo `series` (escritorio): fila con `overflow-x: auto` y `--row-headroom`. El `sizes` de cada imagen sale del ancho propio de la obra (D-18, `workImageSizes`), no del estante.

### En el modo edición

- El `GridEditor` dibuja el mismo `SeriesShelf` (A-43), así que el carrusel aparece igual. Las flechas siguen andando con el estante seleccionado (están en el `cancel` del arrastre de react-grid-layout).
- El `ItemAdjuster` ajusta las obras de la página visible (las manijas de las demás se recortan a la fila); para ajustar otra, se avanza con las flechas. El área de las obras a lo ancho es la **pista** (ver "Largo automático").
- El panel del estante avisa cuando las obras no entran: "Las obras no entran a lo ancho: se ven con las flechas del carrusel".

### Largo automático (decisión del dueño, 2026-12-09; D-17/D-18 precisadas)

Bug que lo motivó (sala `pruebas`, serie de 8 obras en un estante de 12 columnas): en el modo edición, mover **una** obra del carrusel traía **todas** las obras de la serie a la página visible; al avanzar a la página siguiente y mover una obra ahí, pasaba otra vez. Causa: el área de las obras (D-18) era la **caja visible** del estante; las obras desplazadas fuera de la vista quedaban "afuera" y, después de cualquier cambio, el reacomodo (`FIT_ITEMS`, AC-edit-39) las corría a todas al borde visible.

- **Área a lo ancho = la pista del carrusel** cuando las obras no entran (con su lugar natural, sin contar corrimientos). Arranca en el borde izquierdo de la fila (el corrimiento no la hace empezar antes) y no tiene un final fijo: mide lo que ocupan las obras una al lado de la otra, más lo que alguna se haya corrido más allá. Arriba y abajo, la de siempre (borde de arriba del estante → línea de apoyo). Si las obras entran, nada cambia (la caja del estante).
- **Mover una obra no toca a las otras** (ni su corrimiento guardado) y el desplazamiento de la fila se conserva al editar.
- **Más allá del final:** mientras se arrastra, la obra no sale de la fila visible; con el puntero cerca de un borde (48 px) la fila avanza sola (hasta 20 px por cuadro) y lo desplazado se suma al corrimiento. Al final de la pista, eso la **alarga**; traer la obra de vuelta la **acorta**. Con las flechas del teclado (¼ de fila, Shift: 1) vale lo mismo y la fila sigue a la obra.
- **Público igual (sin JS):** el `translate` de una obra estira el desbordamiento desplazable de la fila, así que la pista pública mide lo mismo que la del editor sin medir nada en el servidor ni en el cliente (verificado en Chromium; es lo que dice la especificación de CSS Overflow para cajas transformadas).
- **Sin encaje:** se saca el `scroll-snap` de la fila en escritorio. Las obras ya no están en lugares fijos y el encaje volvía a "enganchar" el desplazamiento cuando cambiaba una obra. Las flechas siguen avanzando una página visible.
- **Avisos:** una obra fuera de la página visible no cuenta como "Obra encimada" (solo cuenta lo que se ve de ella, recortado a la fila); su badge "no publicado" tampoco se dibuja afuera.

### Flechas sobre la tabla (pedido del dueño, 2026-12-09)

Las flechas tapaban las obras. Ahora van **a la altura de la tabla del estante**, en sus puntas: en la franja que queda **debajo de la línea de apoyo** (`--plank-zone` = 30 % × (100 − `supportLineY`) % del alto del estante; con la tabla por código, `supportLineY = 0`, es toda la tabla), centradas en esa franja. Miden lo que la franja, entre **24 px** (blanco mínimo) y 2,25rem; si la franja es más baja que 24 px, la flecha arranca en la línea de apoyo y sobresale por abajo del estante, nunca hacia las obras. Con "ver toda la serie (N)" (abajo a la derecha, D-14) las dos flechas van a la izquierda para no taparlo. Igual en público y en el editor (`ShelfCarouselLayer`), con teclado (son `<button>`).

### Paridad visual (e2e)

La comparación de `edit-parity.e2e.spec.ts` (AC-edit-24) incluye un estante en carrusel **en su posición inicial** (desplazamiento 0, flecha "anteriores" deshabilitada en los dos). Además se avanza una página en los dos lados y se comparan las cajas de las obras visibles (±1 px).

## Reglas aplicadas

- D-17 (reescrita): carrusel solo si las obras no entran a lo ancho; flechas de a una página visible.
- D-18: cada obra con su tamaño propio; las altas sobresalen hacia arriba también dentro del carrusel.
- D-14: `maxVisible` y el orden del estante deciden **qué** obras; el carrusel solo cómo se recorren. "Ver toda la serie (N)" no cambia.
- D-03: en celular, desplazamiento lateral como hoy.
- D-05: sin animación de desplazamiento con movimiento reducido; sin avance automático.
- V-01: se recorre sin JS (scroll nativo); las flechas son mejora.
- A-43: mismo renderizador en público y en edición.

## Criterios de aceptación

| ID        | Criterio (verificable)                                                                                                                                                                                                                                                                                            | Test                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| AC-car-01 | D-17/D-18: en escritorio la fila de un estante de serie es desplazable (`overflow-x: auto`) con márgenes automáticos; cada obra mide `scale × 2,8` filas de alto (marco incluido), sin importar el ancho del estante                                                                                              | `src/components/museum/ShelfFrame/ShelfFrame.test.tsx`                                                         |
| AC-car-02 | D-14 + D-17: el carrusel recorre solo las obras que deja `maxVisible` (en el orden del estante); "ver toda la serie (N)" sigue con N = total visible; un estante de obra nunca es carrusel                                                                                                                        | `src/components/museum/SeriesShelf/SeriesShelf.test.tsx`                                                       |
| AC-car-03 | D-18: `--row-headroom` = lo que la obra más alta (con su corrimiento) sobresale por encima del estante, en filas; 0 si ninguna sobresale                                                                                                                                                                          | `src/domain/work-size.test.ts`, `SeriesShelf.test.tsx`                                                         |
| AC-car-04 | Sin JS, la fila de un estante que desborda se desplaza de costado y todas sus obras se alcanzan con Tab; si no desborda, no hay barra                                                                                                                                                                             | `tests/e2e/carousel.e2e.spec.ts`                                                                               |
| AC-car-05 | Con JS: las flechas aparecen solo si `scrollWidth > clientWidth`, avanzan y retroceden una página visible, se deshabilitan en los extremos y tienen nombre accesible; la fila tiene `aria-roledescription`, `aria-label` y `tabindex="0"`; axe sin violaciones serias                                             | `src/components/museum/ShelfCarouselControls/ShelfCarouselControls.test.tsx`, `tests/e2e/carousel.e2e.spec.ts` |
| AC-car-06 | D-05: con `prefers-reduced-motion: reduce`, las flechas desplazan sin animación                                                                                                                                                                                                                                   | `ShelfCarouselControls.test.tsx`, `carousel.e2e.spec.ts`                                                       |
| AC-car-07 | D-03: a 390×844 el estante de serie se desplaza con el dedo como hoy, sin flechas, y la página no tiene scroll horizontal (AC-area-15 sigue valiendo)                                                                                                                                                             | `tests/e2e/mobile.e2e.spec.ts`                                                                                 |
| AC-car-08 | Paridad: un estante en carrusel coincide entre edición y público en la posición inicial y después de avanzar una página (±1 px por obra)                                                                                                                                                                          | `tests/e2e/edit-parity.e2e.spec.ts`                                                                            |
| AC-car-09 | Presupuesto: el componente de las flechas no rompe AC-area-11 (< 1,5 MB) y las obras fuera de la página visible cargan en diferido (`lazy`)                                                                                                                                                                       | `tests/e2e/carousel.e2e.spec.ts`, `tests/e2e/budget.e2e.spec.ts`                                               |
| AC-car-10 | Largo automático: en un carrusel, mover una obra (arrastre o teclado) en la primera página o después de avanzar no cambia el corrimiento de ninguna otra obra, deja la obra donde se soltó (±2 px) y conserva el desplazamiento de la fila; una obra fuera de la vista está dentro del área (no se reacomoda)     | `src/domain/work-placement.test.ts`, `tests/e2e/edit-carousel.e2e.spec.ts`                                     |
| AC-car-11 | Largo automático: la pista arranca en su borde izquierdo (tope) y no tiene final; arrastrar contra el borde desplaza la fila sola y llevar una obra más allá del final alarga la pista (traerla la acorta); guardado, la sala pública dibuja la misma pista (largo y lugar de cada obra ±1 px); sin `scroll-snap` | `work-placement.test.ts`, `ShelfFrame.test.tsx`, `edit-carousel.e2e.spec.ts`                                   |
| AC-car-12 | Las flechas van a la altura de la tabla (debajo de la línea de apoyo), miden ≥ 24 px y no pisan ninguna obra, al principio y al final, en público y en edición; con "ver toda la serie" no lo tapan; la barra es fina y con colores del tema                                                                      | `ShelfCarouselControls.test.tsx`, `ShelfFrame.test.tsx`, `edit-carousel.e2e.spec.ts`                           |
| AC-car-13 | En un carrusel, una obra fuera de la página visible no da el aviso "Obra encimada" por el estante de al lado (solo cuenta lo que se ve)                                                                                                                                                                           | `src/components/editor/lib/useRoomWarnings.test.tsx`, `edit-carousel.e2e.spec.ts`                              |

## Fuera de alcance

- Avance automático, bucle infinito, indicadores de página (puntos).
- Carrusel en la página de la serie (`/serie/[slug]`) o en el depósito.
- Un tope de obras a la vez por sitio (era `shelfMaxWorks`, eliminado por D-18). El tope por estante es `maxVisible`.

## Decisiones tomadas (2026-12-08)

1. **La rueda vertical del mouse no mueve el carrusel.** Se usan las flechas y el desplazamiento lateral nativo (trackpad, Shift + rueda, barra). La rueda sigue bajando la página, para que el visitante no quede "atrapado" en cada estante.
2. **Cada flecha avanza una página visible** (el ancho visible de la fila). El desplazamiento nativo permite moverse de a poco.
3. **Carrusel por desborde, no por cantidad (D-18).** Se elimina `site.limits.shelfMaxWorks`; el desborde lo resuelve el CSS (sin medir en el servidor).
