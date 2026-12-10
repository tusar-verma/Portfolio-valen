'use client'

/**
 * Botones de la ficha de una obra del admin (`beforeDocumentControls` de `works`; spec
 * `content-flows.md`, "Entradas desde fuera de la sala"; AC-flow-33).
 *
 * - "Ubicar en su sala" (publicada o borrador) / "Restaurar y ubicar" (archivada): llevan a
 *   `/editar/ubicar?obra={id}[&restaurar=1]`, que abre la sala del área de la obra en modo ubicar.
 *   Si la obra ya tiene estante, la sala abre con ese estante seleccionado.
 * - "Ver en el museo": `/obra/{slug}` con el slug **guardado**, no el que se está tipeando. Solo si
 *   está **publicada**: la página de la obra es pública y da 404 a un borrador o una archivada
 *   también en modo edición (R-16); para verla, "Ubicar en su sala" la muestra con su badge.
 *
 * No muestran nada con la obra sin guardar. Son `<a>` comunes, sin `next/link`: un prefetch de
 * `/editar/ubicar` ejecutaría la ruta (que toca cookies) sin querer. Usan las clases del admin de
 * Payload (`btn`) para verse como el resto.
 */

import { useDocumentInfo } from '@payloadcms/ui'

import { placeActions, workMuseumHref, type WorkStatus } from '@/lib/place-path'

const BTN = 'btn btn--style-secondary btn--size-medium btn--withoutPopup btn--no-margin'

function Button({ href, label }: { href: string; label: string }) {
  return (
    <a className={BTN} href={href}>
      <span className="btn__content">
        <span className="btn__label">{label}</span>
      </span>
    </a>
  )
}

const isStatus = (value: unknown): value is WorkStatus =>
  value === 'draft' || value === 'published' || value === 'archived'

export function PlaceInMuseum() {
  const { id, data } = useDocumentInfo()
  // `data` es el documento guardado (Payload lo actualiza al guardar), no el formulario en curso.
  const numericId = typeof id === 'number' ? id : Number(id)
  if (id === undefined || id === null || !Number.isInteger(numericId) || numericId <= 0) return null
  const status: WorkStatus = isStatus(data?.status) ? data.status : 'published'
  const slug = typeof data?.slug === 'string' ? data.slug : ''
  const museum = workMuseumHref({ slug, status })

  return (
    <>
      {placeActions({ id: numericId, status }).map((action) => (
        <Button key={action.href} href={action.href} label={action.label} />
      ))}
      {museum ? <Button href={museum} label="Ver en el museo" /> : null}
    </>
  )
}
