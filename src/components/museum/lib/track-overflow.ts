/**
 * AC-car-16 (2026-12-10): la pista de un carrusel mide lo que ocupan las obras, y una obra corrida
 * más allá del final la alarga porque su `transform` suma al desborde desplazable de la fila.
 *
 * Trampa de Chromium: cuando cambia SOLO el `transform` de una obra (las flechas del teclado,
 * deshacer, el reacomodo), no se hace layout y el desborde de la fila queda viejo: `scrollWidth`
 * no crece, no aparece el carrusel y la obra queda fuera de la vista sin forma de llegar. Cualquier
 * layout de la fila lo recalcula bien y queda bien después. En el público no pasa (la página se
 * dibuja de cero), solo en el editor, donde los corrimientos cambian en vivo.
 *
 * Por eso, antes de medir la pista después de un cambio de corrimiento: el atributo `data-reflow`
 * le suma 1 px de padding a la fila (`ShelfFrame.module.css`), se fuerza el layout leyendo
 * `scrollWidth` y se saca. Es un atributo y no el `style`: el `MutationObserver` de las flechas mira
 * el `style` de la fila y sus obras, y se despertaría a sí mismo.
 */
export const REFLOW_ATTR = 'data-reflow'

/** Fuerza un layout de la fila para que su desborde (`scrollWidth`) incluya los `transform`. */
export function refreshTrackOverflow(row: HTMLElement): void {
  row.setAttribute(REFLOW_ATTR, '')
  void row.scrollWidth
  row.removeAttribute(REFLOW_ATTR)
}
