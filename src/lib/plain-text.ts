/**
 * Texto plano para metadatos (descripción de una página, `docs/specs/page-*.md`, "Metadata").
 * PURO: sin Next ni Payload. Recorre un árbol de Lexical y junta el texto de sus hojas.
 */

interface LexicalNode {
  text?: unknown
  children?: unknown
}

/** Texto de un richText de Lexical (párrafos separados por un espacio). Cualquier otra cosa → `''`. */
export function richTextToPlain(value: unknown): string {
  const root = (value as { root?: LexicalNode } | null | undefined)?.root
  const parts: string[] = []
  const walk = (node: LexicalNode, isBlock: boolean) => {
    if (typeof node.text === 'string') parts.push(node.text)
    const children = Array.isArray(node.children) ? (node.children as LexicalNode[]) : []
    for (const child of children) walk(child, false)
    if (isBlock) parts.push(' ')
  }
  if (root && Array.isArray(root.children)) {
    for (const block of root.children as LexicalNode[]) walk(block, true)
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

/** Recorta a `max` caracteres (con "…" si hubo corte), sin partir una palabra cuando se puede. */
export function truncate(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/** Primera cadena no vacía (descripción de la página: la propia o la del sitio); `undefined` si no hay. */
export function firstText(...candidates: Array<string | null | undefined>): string | undefined {
  for (const c of candidates) {
    const t = c?.trim()
    if (t) return t
  }
  return undefined
}
