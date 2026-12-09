/** Ids y textos compartidos del carrusel de un estante de serie (D-17, `shelf-carousel.md`). */

/** Id de la fila de obras del estante `shelfId` (lo usan `aria-controls` y las flechas). */
export const carouselRowId = (shelfId: number | string) => `shelf-row-${shelfId}`

/** Nombre accesible del carrusel: "Obras de «serie», N obras". */
export const carouselLabel = (title: string, count: number) =>
  `Obras de «${title}», ${count} ${count === 1 ? 'obra' : 'obras'}`
