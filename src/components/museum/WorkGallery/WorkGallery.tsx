'use client'

/**
 * Galería de la obra (D-13, AC-work-12/13). La imagen grande va en el HTML del servidor; con JS,
 * una miniatura la cambia sin recargar y un clic en la grande abre un `<dialog>` (Esc lo cierra y
 * el navegador devuelve el foco). Sin JS: las miniaturas son links `#imagen-n` a las demás
 * imágenes (dibujadas dentro de `<noscript>`) y la grande es un link al archivo `detail`.
 */

import { useRef, useState, type MouseEvent, type ReactNode } from 'react'

import styles from './WorkGallery.module.css'

export interface GalleryItem {
  /** `<figure id="imagen-n">` ya resuelta en el servidor (imagen + epígrafe + crédito). */
  figure: ReactNode
  /** Miniatura clickeable (`ArtImage` thumb). */
  thumb: ReactNode
  /** Imagen `detail` para la pantalla completa; `null` = no hay versión liviana. */
  full: { src: string; alt: string } | null
  /** Nombre de la miniatura para lectores de pantalla ("Imagen 2"). */
  label: string
}

export function WorkGallery({ items }: { items: GalleryItem[] }) {
  const [active, setActive] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const current = items[active] ?? items[0]
  if (!current) return null

  // Clic en la imagen grande (link al archivo sin JS): con JS abre la pantalla completa.
  const onFigureClick = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest('a[data-full]')
    if (!link || !current.full) return
    event.preventDefault()
    dialog.current?.showModal()
  }

  return (
    <div className={styles.gallery}>
      <div className={styles.main} onClick={onFigureClick} data-active-image={active + 1}>
        {current.figure}
      </div>

      {items.length > 1 ? (
        <ul className={styles.thumbs} aria-label="Imágenes de la obra">
          {items.map((item, i) => (
            <li key={i}>
              <a
                href={`#imagen-${i + 1}`}
                className={styles.thumb}
                data-tilt
                aria-label={item.label}
                aria-current={i === active ? 'true' : undefined}
                onClick={(event) => {
                  event.preventDefault()
                  setActive(i)
                }}
              >
                {item.thumb}
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Imagen a pantalla completa"
        onClick={(event) => {
          // clic en el fondo (fuera de la imagen) cierra
          if (event.target === dialog.current) dialog.current?.close()
        }}
      >
        <form method="dialog" className={styles.dialogBar}>
          <button type="submit" className={styles.close}>
            Cerrar
          </button>
        </form>
        {/* eslint-disable-next-line @next/next/no-img-element -- ya es el tamaño `detail` de Payload */}
        {current.full ? <img src={current.full.src} alt={current.full.alt} /> : null}
      </dialog>
    </div>
  )
}
