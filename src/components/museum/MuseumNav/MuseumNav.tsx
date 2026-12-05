/** Navegación mínima (A-15): "Museo", "← volver" contextual y link "Saltar al contenido". */

import Link from 'next/link'
import type { ReactNode } from 'react'

import { cx } from '../lib/helpers'
import styles from './MuseumNav.module.css'

/** Id del `<main>` de cada página: destino del link "Saltar al contenido". */
export const MAIN_ID = 'contenido'

export function SkipLink() {
  return (
    <a href={`#${MAIN_ID}`} className={styles.skip}>
      Saltar al contenido
    </a>
  )
}

export interface MuseumNavProps {
  /** "← volver" contextual: a la sala, a la serie o al museo. `null` = sin link de vuelta. */
  back?: { href: string; label: string } | null
  /**
   * Ranura para lo que depende del pedido (`?serie=`, `?desde=`): un `<li data-override-back>` dentro
   * de un `<Suspense>`. Si llega, el CSS oculta el `back` por defecto (el cascarón cacheado no lee
   * `searchParams`).
   */
  slot?: ReactNode
  className?: string
}

/**
 * `<nav aria-label="Recorrido">` fijo y discreto (cartela chica arriba). "Museo" (`/museo`) va
 * siempre. En la entrada no se usa `MuseumNav`: solo `SkipLink`. La pista "deslizá →" vive en
 * `Scene` (la entrada no tiene nav).
 */
export function MuseumNav({ back = null, slot, className }: MuseumNavProps) {
  return (
    <>
      <SkipLink />
      <nav aria-label="Recorrido" className={cx('ctx-plaque', styles.nav, className)}>
        <ul className={styles.list}>
          <li>
            <Link href="/museo">Museo</Link>
          </li>
          {back ? (
            <li data-default-back>
              <Link href={back.href}>{back.label}</Link>
            </li>
          ) : null}
          {slot}
        </ul>
      </nav>
    </>
  )
}
