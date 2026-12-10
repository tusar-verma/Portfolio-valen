/**
 * "Restaurar" de cada obra del depósito en modo edición (spec `content-flows.md`, "Entradas desde
 * fuera de la sala"; AC-flow-35). Lleva a `/editar/ubicar?obra={id}&restaurar=1`.
 *
 * Componente de servidor sin JS de cliente, `<a>` comunes (sin prefetch). Solo se dibuja desde la
 * ranura de `/deposito` con Draft Mode y sesión. Solo están las obras con `showInStorage`; las
 * demás se restauran desde el admin.
 */

import { restoreHref } from '@/lib/place-path'

import styles from '../WorkPage/WorkEditActions.module.css'

export function StorageEditActions({ works }: { works: Array<{ id: number; title: string }> }) {
  if (works.length === 0) return null
  return (
    <div
      className={`ctx-plaque ${styles.root}`}
      role="toolbar"
      aria-label="Restaurar obras del depósito"
      data-storage-edit
    >
      {works.map((work) => (
        <a
          key={work.id}
          className={styles.action}
          href={restoreHref(work.id)}
          aria-label={`Restaurar «${work.title}»`}
        >
          Restaurar «{work.title}»
        </a>
      ))}
    </div>
  )
}
