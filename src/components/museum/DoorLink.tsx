/** Puerta (V-03, D-04): `<Link>` real con el dibujo (o una puerta por código) y su nombre siempre visible. */

import Link from 'next/link'

import { AnimatedObject } from './AnimatedObject'
import { cx } from './helpers'
import type { VisualView } from '@/server/queries/shared'
import styles from './DoorLink.module.css'

export interface DoorLinkProps {
  /** Nombre del área ("Depósito" en la puerta del depósito): es el nombre accesible del link. */
  name: string
  href: string
  /** Dibujo de la puerta; `null` = puerta genérica por código con el nombre. */
  visual: VisualView | null
  /** Puertas visibles en el primer viewport de escritorio: `eager` (y < 70 %, page-hall). */
  priority?: boolean
  className?: string
}

/**
 * El link contiene el dibujo (decorativo, `aria-hidden`) y la cartela con el nombre, siempre visible
 * (sin hover ni foco). Al activarla, `transitionTypes={['door-open']}` deja que el CSS global gire
 * la puerta sobre su bisagra (V-03) cuando hay View Transitions y no hay movimiento reducido.
 */
export function DoorLink({ name, href, visual, priority = false, className }: DoorLinkProps) {
  const drawn = visual && visual.states.length > 0 ? visual : null
  return (
    <Link
      href={href}
      className={cx(styles.door, className)}
      transitionTypes={['door-open']}
      data-door={drawn ? 'drawn' : 'code'}
    >
      {drawn ? (
        <AnimatedObject
          visual={drawn}
          decorative
          priority={priority}
          sizes="20vw"
          className={styles.art}
        />
      ) : (
        <span className={styles.generic} aria-hidden="true" data-generic-door>
          <span className={styles.knob} />
        </span>
      )}
      <span className={cx('ctx-plaque', styles.plaque)} data-door-name>
        {name}
      </span>
    </Link>
  )
}
