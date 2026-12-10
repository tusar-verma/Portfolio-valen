/**
 * Acciones de la página de la obra en modo edición (spec `content-flows.md`, "Entradas desde fuera
 * de la sala"; AC-flow-35): `Ubicar en su sala` (sin estante propio) / `Ver en su sala` (con
 * estante) / `Restaurar y ubicar` (archivada), y `Archivar…` (F-07) cuando tiene estante propio: lleva
 * a su sala con `?archivar=obra:{id}`, que abre el `ArchiveDialog` con ese estante elegido.
 *
 * Componente de servidor sin JS de cliente: son `<a>` comunes (sin prefetch: la ruta toca
 * cookies). Solo se dibuja desde la ranura de `/obra/[slug]` con Draft Mode y sesión; el visitante
 * no recibe ni el marcado ni código.
 */

import { archiveHref, placeActions, type WorkStatus } from '@/lib/place-path'

import styles from './WorkEditActions.module.css'

export function WorkEditActions({
  work,
}: {
  work: { id: number; status: WorkStatus; hasShelf: boolean; areaSlug: string }
}) {
  // F-07: archivar se hace en la sala (diálogo con su estante); sin estante propio no se ofrece
  const archive =
    work.hasShelf && work.status !== 'archived' ? archiveHref(work.areaSlug, work.id) : null
  return (
    <div
      className={`ctx-plaque ${styles.root}`}
      role="toolbar"
      aria-label="Acciones de la obra"
      data-work-edit
    >
      {placeActions(work).map((action) => (
        <a key={action.href} className={styles.action} href={action.href}>
          {action.label}
        </a>
      ))}
      {archive ? (
        <a className={styles.action} href={archive}>
          Archivar…
        </a>
      ) : null}
    </div>
  )
}
