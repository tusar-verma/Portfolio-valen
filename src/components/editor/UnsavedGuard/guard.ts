/**
 * Qué clics en un link frena la guarda de cambios sin guardar (spec `edit-mode.md`, "Guarda de
 * cambios sin guardar"; AC-edit-13). Puro: lo usa `UnsavedGuard` con el evento real.
 *
 * Se frena solo lo que haría perder los cambios en ESTA pestaña: un link interno a otra página con
 * un clic común. Pestaña nueva, descargas, otro sitio o un clic con modificadores quedan para el
 * navegador (no se pierde nada; otro sitio dispara `beforeunload`).
 */

export interface ClickInput {
  button: number
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
}

export interface LinkInput {
  /** El atributo `href` tal cual. */
  href: string
  target: string | null
  download: boolean
}

/** La ruta interna a la que iba el link si hay que frenarlo; si no, `null`. */
export function guardedHref(
  click: ClickInput,
  link: LinkInput,
  currentHref: string,
): string | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) {
    return null
  }
  if ((link.target && link.target !== '_self') || link.download || !link.href) return null
  let url: URL
  let current: URL
  try {
    current = new URL(currentHref)
    url = new URL(link.href, current)
  } catch {
    return null
  }
  if (url.origin !== current.origin) return null
  // solo cambia el ancla: no se sale de la página
  if (url.pathname === current.pathname && url.search === current.search) return null
  return `${url.pathname}${url.search}${url.hash}`
}
