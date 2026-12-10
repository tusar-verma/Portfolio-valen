/** Utilidades compartidas por los scripts de carga (seed, seed:import). */
import type { CollectionSlug, Payload } from 'payload'

/**
 * Opciones de toda escritura de los scripts: sin revalidar caché (no hay servidor Next) y sin
 * control de acceso. Es una función a propósito: Payload usa `context` **por referencia** como
 * `req.context`, y los plugins guardan ahí estado del pedido (storage-s3 guarda el archivo en
 * `_payloadCloudStorage` y no lo pisa si ya existe). Un objeto compartido hacía que solo la
 * primera imagen del seed llegara a R2.
 */
export function writeOpts() {
  return {
    overrideAccess: true as const,
    depth: 0,
    context: { disableRevalidate: true },
  }
}

export interface Report {
  created: string[]
  skipped: string[]
  /** Layouts de una versión vieja del seed que se corrigieron (ver seed-placeholders-repair.ts). */
  repaired: string[]
}

export const newReport = (): Report => ({ created: [], skipped: [], repaired: [] })

export const formatReport = (tag: string, r: Report): string =>
  `[${tag}] created=${r.created.length} skipped=${r.skipped.length}`

/** Primer documento de `collection` con `field = value`, o null. */
export async function findOne(
  payload: Payload,
  collection: CollectionSlug,
  field: string,
  value: string,
): Promise<{ id: number } | null> {
  const res = await payload.find({
    collection,
    where: { [field]: { equals: value } },
    limit: 1,
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  return (res.docs[0] as { id: number } | undefined) ?? null
}

/** Texto plano → Lexical mínimo: un párrafo por bloque separado por línea en blanco. */
export function lexicalFromText(text: string) {
  const paragraphs = text
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
  return {
    root: {
      type: 'root',
      format: '' as const,
      indent: 0,
      version: 1,
      direction: 'ltr' as const,
      children: paragraphs.map((p) => ({
        type: 'paragraph',
        format: '' as const,
        indent: 0,
        version: 1,
        direction: 'ltr' as const,
        textFormat: 0,
        children: [
          { type: 'text', text: p, format: 0, detail: 0, mode: 'normal', style: '', version: 1 },
        ],
      })),
    },
  }
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

/** true si `DATABASE_URL` apunta a una base local (Docker), false si es remota (Neon). */
export function isLocalDatabase(url: string | undefined): boolean {
  if (!url) return true
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname)
  } catch {
    return false
  }
}

/** Host de `DATABASE_URL` para mostrar (sin usuario ni contraseña). */
export function databaseHost(url: string | undefined): string {
  if (!url) return '(sin DATABASE_URL)'
  try {
    const u = new URL(url)
    return `${u.hostname}${u.pathname}`
  } catch {
    return '(DATABASE_URL inválida)'
  }
}
