/** Cartela genérica (`ctx-plaque`): título, datos y links con los tokens de cartela. */

import type { ElementType, ReactNode } from 'react'

import { cx } from '../lib/helpers'
import styles from './Plaque.module.css'

export interface PlaqueProps {
  /** Título de la cartela (se dibuja con `--font-display`). */
  title?: ReactNode
  /** Nivel de encabezado del título (por defecto `h2`). */
  headingLevel?: 1 | 2 | 3 | 4
  /** Datos secundarios (año, técnica…) con `--ctx-muted`. */
  meta?: ReactNode
  /** Elemento raíz (por defecto `div`; `aside` / `section` según el lugar). */
  as?: ElementType
  className?: string
  children?: ReactNode
}

export function Plaque({
  title,
  headingLevel = 2,
  meta,
  as: Root = 'div',
  className,
  children,
}: PlaqueProps) {
  const Heading = `h${headingLevel}` as ElementType
  return (
    <Root className={cx('ctx-plaque', styles.plaque, className)}>
      {title ? <Heading className={styles.title}>{title}</Heading> : null}
      {meta ? <p className={styles.meta}>{meta}</p> : null}
      {children}
    </Root>
  )
}
