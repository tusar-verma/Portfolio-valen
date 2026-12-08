/**
 * Rutas del modo edición (A-41', spec `edit-mode.md`, "Entrar y salir").
 *
 * Puro: sin Next ni Payload. Lo usan los Route Handlers `/editar/entrar` y `/editar/salir`
 * (para no hacer una redirección abierta) y los botones del admin (para armar el link).
 */

/** Adónde se vuelve cuando el parámetro `a` falta o no es una ruta del museo. */
export const DEFAULT_RETURN_PATH = '/museo'

/** Prefijos que no son páginas del museo: no se vuelve a ellos después de entrar o salir. */
const BLOCKED_PREFIXES = ['/admin', '/api', '/editar', '/_next'] as const

/** Más largo que esto no es una ruta real del museo (y evita armar URLs gigantes). */
const MAX_LENGTH = 2048

/** Base ficticia para que `URL` resuelva rutas relativas y se note si alguien cambió de origen. */
const BASE = 'http://museo.invalid'

/**
 * Devuelve `value` si es una ruta relativa del museo; si no, `/museo` (AC-edit-02).
 *
 * Rechaza: lo que no empieza con `/`, `//x` y `/\x` (los navegadores los tratan como otro
 * dominio), esquemas (`https:`, `javascript:`), espacios y caracteres de control, y las rutas del
 * admin, la API, el propio modo edición y los estáticos de Next (también escritas con mayúsculas,
 * `%61dmin` o `/./admin`, que el enrutador normaliza igual).
 */
export function safeReturnPath(value: string | null | undefined): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LENGTH) {
    return DEFAULT_RETURN_PATH
  }
  if (!value.startsWith('/') || value.startsWith('//')) return DEFAULT_RETURN_PATH
  // Barra invertida, espacios y control: los navegadores "arreglan" `/\x` como `//x`.
  if (/[\\\s\u0000-\u001f\u007f]/.test(value)) return DEFAULT_RETURN_PATH

  let url: URL
  try {
    url = new URL(value, BASE)
  } catch {
    return DEFAULT_RETURN_PATH
  }
  // Si el origen cambió, la entrada no era una ruta relativa.
  if (url.origin !== BASE) return DEFAULT_RETURN_PATH

  let pathname: string
  try {
    pathname = decodeURIComponent(url.pathname).toLowerCase()
  } catch {
    return DEFAULT_RETURN_PATH
  }
  const blocked = BLOCKED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
  if (blocked) return DEFAULT_RETURN_PATH

  // Se devuelve la forma normalizada (sin `/./`, `/../`), que es la que se validó. La
  // normalización puede dejar `//` al principio (`/.//x.com` → `//x.com`, otro dominio para el
  // navegador): por eso se vuelve a chequear lo que realmente se devuelve.
  const out = `${url.pathname}${url.search}${url.hash}`
  if (!out.startsWith('/') || out.startsWith('//') || out.startsWith('/\\')) {
    return DEFAULT_RETURN_PATH
  }
  return out
}

/** Link para entrar al modo edición y volver a `path` (botones del admin, A-41'). */
export function editEnterHref(path: string): string {
  return `/editar/entrar?a=${encodeURIComponent(path)}`
}

/**
 * Login del admin con la vuelta a `/editar/entrar` (sin sesión, A-50). Payload lee `redirect`
 * y, tras iniciar sesión, lleva ahí (pasa por su propio `getSafeRedirect`).
 */
export function loginRedirectHref(path: string): string {
  return `/admin/login?redirect=${encodeURIComponent(editEnterHref(path))}`
}
