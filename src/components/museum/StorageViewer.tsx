'use client'

/**
 * Grilla del depósito y su visor (AC-storage-04/07). Cada obra es un link `#obra-n` (sin JS lleva a
 * la imagen `detail` dibujada en `<noscript>`); con JS abre un `<dialog>` con la imagen grande y su
 * cartela (título, año, técnica; nunca la descripción). Esc lo cierra.
 */

import { useRef, useState, type ReactNode } from 'react'

import styles from './StorageViewer.module.css'

export interface StorageItem {
  id: number
  title: string
  /** "2024 · Óleo sobre tela" (puede ser vacío). */
  meta: string
  thumb: ReactNode
  full: { src: string; alt: string } | null
}

export function StorageViewer({ items }: { items: StorageItem[] }) {
  const [active, setActive] = useState<number | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const current = active === null ? null : items[active]

  return (
    <>
      <ul className={styles.grid}>
        {items.map((item, i) => (
          <li key={item.id} className={styles.cell} data-storage-work>
            <a
              href={`#obra-${i + 1}`}
              className={styles.open}
              onClick={(event) => {
                event.preventDefault()
                setActive(i)
                // el diálogo se monta con el estado nuevo: abrirlo en el siguiente cuadro
                queueMicrotask(() => dialog.current?.showModal())
              }}
            >
              {item.thumb}
              <span className={`ctx-plaque ${styles.label}`}>
                <span className={styles.title}>{item.title}</span>
                {item.meta ? <span className={styles.meta}>{item.meta}</span> : null}
              </span>
            </a>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label={current ? current.title : 'Obra del depósito'}
        onClose={() => setActive(null)}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close()
        }}
      >
        <form method="dialog" className={styles.bar}>
          <button type="submit" className={styles.close}>
            Cerrar
          </button>
        </form>
        {current ? (
          <figure className={styles.figure} data-storage-viewer>
            {current.full ? (
              // eslint-disable-next-line @next/next/no-img-element -- ya es el tamaño `detail` de Payload
              <img src={current.full.src} alt={current.full.alt} />
            ) : null}
            <figcaption className={`ctx-plaque ${styles.caption}`}>
              <strong>{current.title}</strong>
              {current.meta ? <span>{current.meta}</span> : null}
            </figcaption>
          </figure>
        ) : null}
      </dialog>

      {/* Sin JS: cada obra se ve grande con su cartela al seguir su ancla `#obra-n` */}
      <noscript>
        <div className={styles.fallback}>
          {items.map((item, i) => (
            <figure key={item.id} id={`obra-${i + 1}`} className={styles.fallbackItem}>
              {item.full ? (
                // eslint-disable-next-line @next/next/no-img-element -- ya es el tamaño `detail` de Payload
                <img src={item.full.src} alt={item.full.alt} loading="lazy" />
              ) : null}
              <figcaption className={`ctx-plaque ${styles.caption}`}>
                <strong>{item.title}</strong>
                {item.meta ? <span>{item.meta}</span> : null}
              </figcaption>
            </figure>
          ))}
        </div>
      </noscript>
    </>
  )
}
