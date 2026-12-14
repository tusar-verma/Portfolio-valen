'use client'

/**
 * Botones "Editar en el museo" del admin (A-41', spec `edit-mode.md`, "Entrar y salir").
 *
 * Al modo edición se entra **solo** desde el admin:
 * - `EditAreaInMuseum`: en la ficha de un área (`beforeDocumentControls` de `areas`), lleva a
 *   `/editar/entrar?a=/area/{slug}` con el slug **guardado**, no el que se está tipeando.
 * - `EditMuseumNavLink`: en la navegación (`afterNavLinks`), lleva a la sala principal.
 *
 * Son `<a>` comunes, sin `next/link`: un prefetch de `/editar/entrar` ejecutaría la ruta (que
 * toca cookies) sin querer. Abren en la misma pestaña. Usan las clases propias del admin de
 * Payload (`btn`, `nav__link`) para verse como el resto.
 */

import { useDocumentInfo } from '@payloadcms/ui'

import { editEnterHref } from '@/lib/edit-path'

const LABEL = 'Editar en el museo'

/** Botón de la ficha de un área. No se muestra si el área todavía no se guardó. */
export function EditAreaInMuseum() {
  const { id, data } = useDocumentInfo()
  // `data` es el documento guardado (Payload lo actualiza al guardar), no el formulario en curso.
  const slug = typeof data?.slug === 'string' ? data.slug : ''
  if (id === undefined || id === null || slug === '') return null

  return (
    <a
      className="btn btn--style-secondary btn--size-medium btn--withoutPopup btn--no-margin"
      href={editEnterHref(`/area/${encodeURIComponent(slug)}`)}
    >
      <span className="btn__content">
        <span className="btn__label">{LABEL}</span>
      </span>
    </a>
  )
}

/** Botón de la ficha de la Entrada (entrance-editor.md): abre el editor de la escena en `/`. */
export function EditEntranceInMuseum() {
  return (
    <a
      className="btn btn--style-secondary btn--size-medium btn--withoutPopup btn--no-margin"
      href={editEnterHref('/')}
    >
      <span className="btn__content">
        <span className="btn__label">{LABEL}</span>
      </span>
    </a>
  )
}

/** Link general de la navegación del admin: entra al modo edición en la sala principal. */
export function EditMuseumNavLink() {
  return (
    <a className="nav__link" href={editEnterHref('/museo')}>
      <span className="nav__link-label">{LABEL}</span>
    </a>
  )
}
