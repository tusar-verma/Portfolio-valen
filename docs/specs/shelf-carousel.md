# Spec: carrusel de estante de serie

> Tarea(s): P3.T7 · Estado: **aprobada**
> IDs cubiertos: D-03, D-05, D-14, D-17, A-43, A-45, V-01
> Relacionadas: `page-area.md` (estante de serie), `public-shared.md` (`SeriesShelf`, `ShelfFrame`), `edit-mode.md` (editor y paridad), `layout-save.md` (dónde vive el límite)

## Comportamiento

Un estante de serie muestra **como mucho K obras a la vez** (D-17, decisión del dueño 2026-12-08). K es `site.limits.shelfMaxWorks` (por defecto 6, rango 3–12, se cambia en el admin: "Sitio" → "Límites del editor y las salas"). Si el estante tiene que mostrar más de K obras, pasa a **carrusel**: se ven K, del mismo tamaño, y el resto se alcanza desplazando el estante de costado.

- **Escritorio (≥ 768 px):** las obras corren de costado dentro del estante, con encaje (`scroll-snap`). A los costados del estante, dos flechas ("Obras anteriores" / "Obras siguientes") avanzan una página (K obras). Una flecha se deshabilita en su extremo. El estante dibujado (V-07) no se mueve: solo corre la fila de obras.
- **Celular (< 768 px, D-03):** sigue como hoy: las obras de un estante de serie se desplazan de costado con el dedo (`page-area.md`); el carrusel no agrega nada. Sin flechas.
- **Con K o menos obras:** igual que hoy (repartidas a lo ancho del estante, `space-evenly`).

Los estantes de obra (una sola obra) nunca son carrusel.

### Relación con D-14 (`maxVisible`, obras elegidas, "ver toda la serie")

Dos límites distintos, que se aplican en este orden:

1. **Qué obras van en el estante (D-14):** las visibles de la serie en el **orden del estante** (decisión 1 de `edit-mode.md`), recortadas a `maxVisible` si la artista lo puso (`applyMaxVisible`). Si quedan obras afuera, "ver toda la serie (N)" con N = total visible, como hoy.
2. **Cuántas se ven a la vez (D-17):** de esas, K. Si son más de K, carrusel.

Ejemplos con K = 6: serie de 12 obras visibles y `maxVisible` vacío → carrusel de 12, sin "ver toda la serie". Con `maxVisible = 4` → 4 obras repartidas, sin carrusel, con "ver toda la serie (12)". Con `maxVisible = 9` → carrusel de 9 y "ver toda la serie (12)".

### Sin JavaScript, accesibilidad, movimiento reducido

- **Sin JS (V-01):** la fila es un contenedor con `overflow-x: auto` y barra de desplazamiento visible; se recorre igual. Las flechas son una mejora: las agrega un componente cliente chico (`ShelfCarouselControls`) después de hidratar.
- **Accesibilidad:** el contenedor es `role="region"`, `aria-roledescription="carrusel"`, `aria-label="Obras de «{serie}», {n} obras"` y `tabindex="0"` (axe pide que una región con scroll se alcance con el teclado). Cada obra sigue siendo un `<a href>` real; al recibir foco con Tab, el navegador la trae a la vista. Las flechas son `<button>` con nombre, `aria-controls` hacia la región, y se deshabilitan en los extremos. No hay avance automático.
- **Movimiento reducido (D-05):** las flechas desplazan con `behavior: 'auto'` (salto) en vez de `smooth`; CSS `scroll-behavior: auto`.
- La rueda vertical del mouse **no** se convierte en desplazamiento horizontal: sigue bajando la página (ver decisión abierta 1). El trackpad, Shift + rueda y el arrastre de la barra desplazan el carrusel de forma nativa.

### Datos y renderizador

- `getLimits` (`layout-save.md`) da K. `loadArea` lo lee (global `site`) y lo agrega a `AreaData` como `shelfMaxWorks`; la página de la sala suma la etiqueta `site` (al cambiar K se regeneran las salas). `projectShelf` recibe K, así el editor dibuja igual.
- `SeriesShelf` pasa a `ShelfFrame` `perView = K`. Si `works.length > K`, `ShelfFrame` entra en modo `carousel`: cada obra ocupa `1/K` del ancho útil (menos los espacios) y la fila hace `overflow-x: auto` con `scroll-snap-type: x mandatory`. El `sizes` de cada imagen se calcula con `min(n, K)` obras por estante (no con `n`), para no pedir imágenes chicas de más.
- Los ajustes de `items` (escala y offset, A-11) se aplican dentro de cada celda del carrusel igual que ahora.

### En el modo edición

- El `GridEditor` dibuja el mismo `SeriesShelf` (A-43), así que el carrusel aparece igual. Las flechas siguen andando con el estante seleccionado (no inician un arrastre de react-grid-layout: están en su `cancel`).
- El `ItemAdjuster` ajusta las obras de la página visible; para ajustar otra, se avanza con las flechas.
- El panel del estante avisa cuando hay carrusel: "Se ven K a la vez; el resto, con las flechas" (`edit-mode.md`).

### Paridad visual (e2e)

La comparación de `edit-parity.e2e.spec.ts` (AC-edit-24) incluye un estante en carrusel **en su posición inicial** (desplazamiento 0, flecha "anteriores" deshabilitada en los dos). Además se avanza una página en los dos lados y se comparan las cajas de las obras visibles (±1 px).

## Reglas aplicadas

- D-17: como mucho K obras a la vez; más, carrusel. K configurable en `site.limits.shelfMaxWorks`.
- D-14: `maxVisible` y el orden del estante deciden **qué** obras; el carrusel solo decide **cuántas a la vez**. "Ver toda la serie (N)" no cambia.
- D-03: en celular, desplazamiento lateral como hoy.
- D-05: sin animación de desplazamiento con movimiento reducido; sin avance automático.
- V-01: se recorre sin JS (scroll nativo); las flechas son mejora.
- A-43: mismo renderizador en público y en edición.

## Criterios de aceptación

| ID        | Criterio (verificable)                                                                                                                                                                                               | Test                                                                                                       |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| AC-car-01 | D-17: con K = 6 y 6 obras, sin carrusel; con 7, `ShelfFrame` en modo `carousel` y cada obra ocupa 1/6 del ancho útil                                                                                                 | `src/components/museum/ShelfFrame/ShelfFrame.test.tsx`                                                     |
| AC-car-02 | D-14 + D-17: el carrusel recorre solo las obras que deja `maxVisible` (en el orden del estante); "ver toda la serie (N)" sigue con N = total visible; un estante de obra nunca es carrusel                           | `src/components/museum/SeriesShelf/SeriesShelf.test.tsx`                                                   |
| AC-car-03 | K sale de `site.limits.shelfMaxWorks` (por defecto 6, recortado a 3–12); cambiarlo en el admin cambia la sala en la visita siguiente (etiqueta `site`)                                                               | `src/lib/limits.test.ts`, `tests/int/queries-area.int.spec.ts`, `src/lib/page-tags.test.ts`                |
| AC-car-04 | Sin JS, la fila del carrusel se desplaza de costado y todas sus obras se alcanzan con Tab                                                                                                                            | `tests/e2e/area.e2e.spec.ts`                                                                               |
| AC-car-05 | Con JS: las flechas avanzan y retroceden una página, se deshabilitan en los extremos y tienen nombre accesible; la región tiene `role="region"`, `aria-roledescription` y `tabindex="0"`; axe sin violaciones serias | `src/components/museum/ShelfCarouselControls/ShelfCarouselControls.test.tsx`, `tests/e2e/a11y.e2e.spec.ts` |
| AC-car-06 | D-05: con `prefers-reduced-motion: reduce`, las flechas desplazan sin animación                                                                                                                                      | `ShelfCarouselControls.test.tsx`                                                                           |
| AC-car-07 | D-03: a 390×844 el estante de serie se desplaza con el dedo como hoy, sin flechas, y la página no tiene scroll horizontal (AC-area-15 sigue valiendo)                                                                | `tests/e2e/mobile.e2e.spec.ts`                                                                             |
| AC-car-08 | Paridad: un estante en carrusel coincide entre edición y público en la posición inicial y después de avanzar una página (±1 px por obra)                                                                             | `tests/e2e/edit-parity.e2e.spec.ts`                                                                        |
| AC-car-09 | Presupuesto: el componente de las flechas no rompe AC-area-11 (< 1,5 MB) y las obras fuera de la página visible cargan en diferido (`lazy`)                                                                          | `tests/e2e/budget.e2e.spec.ts`                                                                             |

## Fuera de alcance

- Avance automático, bucle infinito, indicadores de página (puntos).
- Carrusel en la página de la serie (`/serie/[slug]`) o en el depósito.
- Un K distinto por estante o por área (hoy es uno para todo el sitio; si hace falta, se agrega un `Shelf.perView` opcional después).

## Decisiones tomadas (2026-12-08)

1. **La rueda vertical del mouse no mueve el carrusel.** Se usan las flechas y el desplazamiento lateral nativo (trackpad, Shift + rueda, barra). La rueda sigue bajando la página, para que el visitante no quede "atrapado" en cada estante.
2. **Cada flecha avanza una página (K obras).** El desplazamiento nativo permite moverse de a poco.
3. **K por defecto = 6** (`site.limits.shelfMaxWorks`), dentro del rango de 5 a 8 que pidió el dueño. Se cambia en el admin sin deploy.
