'use client'

/**
 * Ficha de la Sala principal en el admin (spec `plan-editor.md`, "Admin"; AC-pe-16): el museo no se
 * edita como JSON. Muestra un resumen ("3 pisos, 8 cruces…") y el botón "Editar en el museo", que
 * abre `/museo` en modo edición (de ahí, "Editar el museo" abre el editor de plano).
 * Es un campo `ui`: lee el valor de `museum` del formulario con `useFormFields`.
 */

import { useFormFields } from '@payloadcms/ui'

import { museumSummary } from '@/domain/museum/names'
import type { MuseumGraph } from '@/domain/museum/types'
import { editEnterHref } from '@/lib/edit-path'

function isGraph(value: unknown): value is MuseumGraph {
  const g = value as Partial<MuseumGraph> | null
  return (
    !!g &&
    Array.isArray(g.floors) &&
    Array.isArray(g.nodes) &&
    Array.isArray(g.edges) &&
    Array.isArray(g.fixtures)
  )
}

export function MuseumSummary() {
  const museum = useFormFields(([fields]) => fields.museum?.value)
  return (
    <div className="field-type" data-museum-summary style={{ marginBottom: 'var(--base)' }}>
      <p className="field-label">Museo 3D</p>
      <p>
        {isGraph(museum)
          ? museumSummary(museum)
          : 'Todavía no se guardó: el museo se arma solo con las salas activas.'}
      </p>
      <a
        className="btn btn--style-secondary btn--size-medium btn--withoutPopup btn--no-margin"
        href={`${editEnterHref('/museo')}`}
      >
        <span className="btn__content">
          <span className="btn__label">Editar en el museo</span>
        </span>
      </a>
    </div>
  )
}
