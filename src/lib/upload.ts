/**
 * Subida de fotos desde el modo edición (spec `content-flows.md`, "Subidas"; A-21', A-22', A-23',
 * A-50, ADR-0002; AC-flow-21…23). Cliente, sin React: los formularios rápidos (P4.T4) la usan.
 *
 * Cada foto se sube **antes** de la acción como un documento de `media`, con el mismo protocolo que el
 * admin de Payload 3.94 (verificado en `@payloadcms/storage-s3/dist/client/S3ClientUploadHandler.js`,
 * `@payloadcms/ui/dist/forms/Form/index.js` y `payload/dist/utilities/addDataAndFileToRequest.js`):
 *
 * - `mode: 'client'` (con R2): `POST /api/storage-s3-generate-signed-url` → `PUT` del archivo a la
 *   URL firmada (XHR, para el progreso) → `POST /api/media` multipart con `_payload` = `{}` y
 *   `file` = JSON `{ clientUploadContext, collectionSlug, filename, mimeType, size }`. `filename` es
 *   el **saneado** que devuelve el servidor (el recibo firmado lo compara). El servidor baja el
 *   original y genera los tamaños con sharp: esa espera es la fase `processing`.
 * - `mode: 'server'` (sin R2: local, CI, e2e): un `POST /api/media` multipart con el archivo (XHR).
 * - En los dos modos el archivo viaja con un **nombre único** (`storageFilename`: slug ASCII + sufijo
 *   al azar). Así dos "IMG_0001.jpg" subidas en paralelo no chocan: Payload deduplica el nombre al
 *   firmar y otra vez al crear (`getSafeFileName`), y si las dos ven la base distinta el documento
 *   apunta a otro archivo que el subido (original 404 + objeto huérfano).
 * - **Abortar** (`signal`) corta todo hasta mandar el `POST /api/media`; desde ahí no (el servidor
 *   crearía el documento igual): devuelve el `media` creado y quien llamó decide (lo borra).
 *
 * El modo lo decide el servidor (`usesR2(env)`) y llega como prop; el cliente no adivina.
 * Nunca lanza: devuelve `{ ok: false, code, message }` con el mensaje en español.
 */

import {
  ACCEPTED_IMAGE_TYPES,
  ANIMATED_WARN_BYTES,
  formatMB as mb,
  MAX_UPLOAD_BYTES,
  PHOTO_WARN_BYTES,
} from './upload-limits'

// ------------------------------------------------------------------ chequeo

export type CheckResult =
  { ok: true; warning?: string } | { ok: false; code: 'TYPE' | 'TOO_LARGE'; message: string }

export interface FileInfo {
  name: string
  type: string
  size: number
}

/** El tipo MIME sin parámetros y en minúsculas (`IMAGE/PNG; x=y` → `image/png`). */
const essence = (type: string) => (type.split(';', 1)[0] ?? '').trim().toLowerCase()

const ACCEPTED: ReadonlySet<string> = new Set(ACCEPTED_IMAGE_TYPES)

/**
 * AC-flow-21: tipo (los de `Media`; sin SVG) y peso. Por encima de `MAX_UPLOAD_BYTES` bloquea; por
 * encima de 25 MB (foto) o 3 MB (animación, A-23) avisa sin bloquear. Un GIF cuenta como animado
 * siempre; un WebP, si `opts.animated` (ver `inspectFile`).
 */
export function checkFile(file: FileInfo, opts: { animated?: boolean } = {}): CheckResult {
  const type = essence(file.type)
  if (!ACCEPTED.has(type)) {
    return {
      ok: false,
      code: 'TYPE',
      message: `«${file.name}» no es una imagen que el museo acepte. Usá JPEG, PNG, WebP, GIF o AVIF.`,
    }
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      message: `«${file.name}» pesa ${mb(file.size)} y el máximo es ${mb(MAX_UPLOAD_BYTES)}. Achicala antes de subirla.`,
    }
  }
  const animated = type === 'image/gif' || (type === 'image/webp' && opts.animated === true)
  if (animated && file.size > ANIMATED_WARN_BYTES) {
    return {
      ok: true,
      warning: `«${file.name}» pesa ${mb(file.size)}: las animaciones de más de ${mb(ANIMATED_WARN_BYTES)} tardan en cargar.`,
    }
  }
  if (!animated && file.size > PHOTO_WARN_BYTES) {
    return {
      ok: true,
      warning: `«${file.name}» pesa ${mb(file.size)}: se guarda el original, pero conviene que pese menos de ${mb(PHOTO_WARN_BYTES)}.`,
    }
  }
  return { ok: true }
}

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length))

/**
 * ¿Es una animación? Por la cabecera (los primeros bytes): un GIF cuenta siempre como animado; un
 * WebP, si es `VP8X` con la marca de animación (bit 0x02 del byte 20) o trae un bloque `ANIM`.
 */
export function isAnimatedHeader(bytes: Uint8Array, mimeType: string): boolean {
  const type = essence(mimeType)
  if (type === 'image/gif') return true
  if (type !== 'image/webp' || bytes.length < 21) return false
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return false
  if (ascii(bytes, 12, 4) !== 'VP8X') return false
  return (bytes[20] & 0x02) !== 0 || ascii(bytes, 0, bytes.length).includes('ANIM')
}

/** `checkFile` leyendo antes la cabecera (64 bytes) para saber si un WebP es animado. */
export async function inspectFile(file: File): Promise<CheckResult> {
  const basic = checkFile(file)
  if (!basic.ok || essence(file.type) !== 'image/webp') return basic
  const header = new Uint8Array(await file.slice(0, 64).arrayBuffer())
  return checkFile(file, { animated: isAnimatedHeader(header, file.type) })
}

// ------------------------------------------------------------------ nombre en el almacenamiento

/**
 * Extensiones válidas por tipo; la primera es la que se usa si el nombre no trae una de estas. Para
 * GIF/WebP animados Payload toma la extensión de los bytes (`gif`/`webp`) y para el resto la del
 * nombre: con estas, el nombre firmado y el que guarda Payload coinciden siempre.
 */
const EXTENSIONS: Record<string, readonly string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/gif': ['gif'],
  'image/avif': ['avif'],
}

const SLUG_MAX = 40

/** Sufijo al azar de 6 caracteres `[a-z0-9]` (Web Crypto: navegador y Node). */
function randomSuffix(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('')
}

/**
 * I4 (revisión de subidas): el nombre con el que se guarda una foto: slug ASCII del nombre (sin
 * tildes, minúsculas, `-` entre palabras, ≤ 40), sufijo al azar y la extensión del tipo
 * (`Mi Foto Ñandú.JPG` → `mi-foto-nandu-k3x9a1.jpg`). El nombre original solo se muestra en el editor.
 */
export function storageFilename(
  name: string,
  mimeType: string,
  suffix: string = randomSuffix(),
): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const own = dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
  const allowed = EXTENSIONS[essence(mimeType)] ?? []
  const ext = allowed.includes(own) ? own : (allowed[0] ?? own.replace(/[^a-z0-9]/g, ''))
  const slug =
    base
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, SLUG_MAX)
      .replace(/-+$/, '') || 'foto'
  return `${slug}-${suffix}${ext ? `.${ext}` : ''}`
}

// ------------------------------------------------------------------ subida

export type UploadErrorCode = 'TYPE' | 'TOO_LARGE' | 'NETWORK' | 'REJECTED' | 'ABORTED'

export interface UploadedMedia {
  id: number
  thumbUrl: string | null
  width: number
  height: number
}

export type UploadResult =
  { ok: true; media: UploadedMedia } | { ok: false; code: UploadErrorCode; message: string }

export interface UploadProgress {
  phase: 'uploading' | 'processing'
  loaded: number
  total: number
}

export interface UploadOptions {
  mode: 'client' | 'server'
  signal?: AbortSignal
  onProgress?: (p: UploadProgress) => void
}

/** Lo que se usa de `XMLHttpRequest` (los tests pasan un doble). */
export interface XhrLike {
  open(method: string, url: string): void
  setRequestHeader(key: string, value: string): void
  send(body: Document | XMLHttpRequestBodyInit | null): void
  abort(): void
  status: number
  responseText: string
  withCredentials: boolean
  upload: { onprogress: ((ev: { loaded: number; total: number }) => void) | null }
  onload: (() => void) | null
  onerror: (() => void) | null
  onabort: (() => void) | null
}

export interface UploadDeps {
  fetch: typeof fetch
  createXhr: () => XhrLike
  /** Ruta de la API de Payload (por defecto `/api`). */
  apiBase?: string
}

const browserDeps = (): UploadDeps => ({
  fetch: (...args) => fetch(...args),
  // `XhrLike` es un subconjunto: el navegador manda `ProgressEvent` (tiene `loaded` y `total`)
  createXhr: () => new XMLHttpRequest() as unknown as XhrLike,
})

/** Cabeceras que el navegador no deja poner (las calcula él). */
const FORBIDDEN_HEADERS = new Set(['content-length', 'host', 'connection'])

/** Un fallo con su código, para cortar el flujo (se convierte en el resultado). */
class UploadFailure extends Error {
  constructor(
    readonly code: UploadErrorCode,
    message: string,
  ) {
    super(message)
  }
}

const isAbort = (error: unknown) =>
  (error instanceof DOMException && error.name === 'AbortError') ||
  (error instanceof Error && error.name === 'AbortError')

const aborted = (name: string) => new UploadFailure('ABORTED', `Se canceló la subida de «${name}».`)
const network = (name: string) =>
  new UploadFailure('NETWORK', `No se pudo subir «${name}»: revisá la conexión y probá de nuevo.`)

/** El primer mensaje de error de una respuesta de Payload (`{ errors: [{ message }] }`). */
function payloadMessage(text: string): string | null {
  try {
    const body = JSON.parse(text) as { errors?: Array<{ message?: unknown }> }
    const message = body.errors?.[0]?.message
    return typeof message === 'string' && message ? message : null
  } catch {
    return null
  }
}

/** Una respuesta que no es 2xx → el fallo que corresponde, en español. */
function rejection(name: string, status: number, text: string): UploadFailure {
  const detail = payloadMessage(text)
  if (status === 413 || (detail !== null && /size limit/i.test(detail))) {
    return new UploadFailure(
      'TOO_LARGE',
      `«${name}» es más pesada de lo que el servidor acepta (${mb(MAX_UPLOAD_BYTES)}).`,
    )
  }
  if (status === 401 || status === 403) {
    return new UploadFailure(
      'REJECTED',
      `No se pudo subir «${name}»: tu sesión venció. Iniciá sesión en el admin y probá de nuevo.`,
    )
  }
  return new UploadFailure(
    'REJECTED',
    `No se pudo subir «${name}»${detail ? `: ${detail}` : ` (error ${status}).`}`,
  )
}

/** El `media` creado (`{ doc }` de la API REST de Payload) → lo que necesita el formulario. */
function toUploaded(name: string, text: string): UploadedMedia {
  let doc: Record<string, unknown> | undefined
  try {
    doc = (JSON.parse(text) as { doc?: Record<string, unknown> }).doc
  } catch {
    doc = undefined
  }
  if (!doc || typeof doc.id !== 'number') {
    throw new UploadFailure(
      'REJECTED',
      `No se pudo subir «${name}»: el servidor no devolvió la foto.`,
    )
  }
  const sizes = (doc.sizes ?? {}) as { thumb?: { url?: string | null } }
  return {
    id: doc.id,
    thumbUrl: sizes.thumb?.url ?? (typeof doc.url === 'string' ? doc.url : null),
    width: typeof doc.width === 'number' ? doc.width : 0,
    height: typeof doc.height === 'number' ? doc.height : 0,
  }
}

/**
 * Un envío con XHR (fetch no informa el progreso de subida). Resuelve con `{ status, text }`;
 * rechaza con `NETWORK` o `ABORTED`. `processingAtEnd`: al terminar de subir avisa `processing`.
 */
function sendXhr(
  deps: UploadDeps,
  args: {
    method: 'PUT' | 'POST'
    url: string
    body: XMLHttpRequestBodyInit
    headers?: Record<string, string>
    credentials: boolean
    name: string
    total: number
    opts: UploadOptions
    processingAtEnd: boolean
  },
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = deps.createXhr()
    const { opts } = args
    let processing = false
    const onAbort = () => xhr.abort()
    const done = () => opts.signal?.removeEventListener('abort', onAbort)
    xhr.open(args.method, args.url)
    xhr.withCredentials = args.credentials
    for (const [key, value] of Object.entries(args.headers ?? {})) {
      if (!FORBIDDEN_HEADERS.has(key.toLowerCase())) xhr.setRequestHeader(key, value)
    }
    xhr.upload.onprogress = (ev) => {
      opts.onProgress?.({ phase: 'uploading', loaded: ev.loaded, total: ev.total })
      if (args.processingAtEnd && !processing && ev.loaded >= ev.total) {
        processing = true
        // el cuerpo ya llegó: el servidor crea el `media` aunque se corte → no se aborta más
        done()
        opts.onProgress?.({ phase: 'processing', loaded: ev.total, total: ev.total })
      }
    }
    xhr.onload = () => {
      done()
      resolve({ status: xhr.status, text: xhr.responseText })
    }
    xhr.onerror = () => {
      done()
      reject(network(args.name))
    }
    xhr.onabort = () => {
      done()
      reject(aborted(args.name))
    }
    opts.signal?.addEventListener('abort', onAbort)
    opts.onProgress?.({ phase: 'uploading', loaded: 0, total: args.total })
    xhr.send(args.body)
  })
}

/** `fetch` que traduce la red caída y el aborto. */
async function call(deps: UploadDeps, name: string, url: string, init: RequestInit) {
  try {
    const res = await deps.fetch(url, init)
    return { status: res.status, ok: res.ok, text: await res.text() }
  } catch (error) {
    throw isAbort(error) ? aborted(name) : network(name)
  }
}

interface SignedUrl {
  url: string
  filename?: string
  clientUploadContext: unknown
  headers?: Record<string, string>
}

async function uploadClient(
  file: File,
  filename: string,
  opts: UploadOptions,
  deps: UploadDeps,
  api: string,
) {
  const signedRes = await call(deps, file.name, `${api}/storage-s3-generate-signed-url`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collectionSlug: 'media',
      filename,
      filesize: file.size,
      mimeType: file.type,
    }),
    signal: opts.signal,
  })
  if (!signedRes.ok) throw rejection(file.name, signedRes.status, signedRes.text)
  let signed: SignedUrl
  try {
    signed = JSON.parse(signedRes.text) as SignedUrl
  } catch {
    throw rejection(file.name, signedRes.status, signedRes.text)
  }

  const put = await sendXhr(deps, {
    method: 'PUT',
    url: signed.url,
    body: file,
    headers: signed.headers,
    credentials: false,
    name: file.name,
    total: file.size,
    opts,
    processingAtEnd: false,
  })
  if (put.status < 200 || put.status >= 300) {
    throw new UploadFailure(
      'REJECTED',
      `No se pudo subir «${file.name}»: el almacenamiento la rechazó (error ${put.status}).`,
    )
  }

  // último punto donde abortar sirve: después, el servidor crea el `media` igual
  if (opts.signal?.aborted) throw aborted(file.name)
  opts.onProgress?.({ phase: 'processing', loaded: file.size, total: file.size })
  const form = new FormData()
  form.append('_payload', '{}')
  form.append(
    'file',
    JSON.stringify({
      clientUploadContext: signed.clientUploadContext,
      collectionSlug: 'media',
      filename: signed.filename || filename,
      mimeType: file.type,
      size: file.size,
    }),
  )
  // sin `signal`: cortarlo no evita que el documento se cree (quedaría huérfano); quien llamó lo borra
  const created = await call(deps, file.name, `${api}/media`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  })
  if (!created.ok) throw rejection(file.name, created.status, created.text)
  return toUploaded(file.name, created.text)
}

async function uploadServer(
  file: File,
  filename: string,
  opts: UploadOptions,
  deps: UploadDeps,
  api: string,
) {
  const form = new FormData()
  form.append('_payload', '{}')
  form.append('file', file, filename)
  const res = await sendXhr(deps, {
    method: 'POST',
    url: `${api}/media`,
    body: form,
    credentials: true,
    name: file.name,
    total: file.size,
    opts,
    processingAtEnd: true,
  })
  if (res.status < 200 || res.status >= 300) throw rejection(file.name, res.status, res.text)
  return toUploaded(file.name, res.text)
}

/**
 * AC-flow-22: sube una foto y crea su `media`. Nunca lanza. Si `signal` se aborta después de mandar
 * el `POST /api/media`, igual devuelve `{ ok: true, media }`: quien llamó mira su señal y lo borra.
 */
export async function uploadMedia(
  file: File,
  opts: UploadOptions,
  deps: UploadDeps = browserDeps(),
): Promise<UploadResult> {
  const check = checkFile(file)
  if (!check.ok) return check
  const api = deps.apiBase ?? '/api'
  try {
    if (opts.signal?.aborted) throw aborted(file.name)
    const filename = storageFilename(file.name, file.type)
    const media =
      opts.mode === 'client'
        ? await uploadClient(file, filename, opts, deps, api)
        : await uploadServer(file, filename, opts, deps, api)
    return { ok: true, media }
  } catch (error) {
    /* c8 ignore next -- todo lo de arriba lanza UploadFailure */
    if (!(error instanceof UploadFailure)) return { ok: false, ...network(file.name) }
    return { ok: false, code: error.code, message: error.message }
  }
}

// ------------------------------------------------------------------ varias a la vez

/** AC-flow-23: como mucho `concurrency` tareas a la vez; una que falla no corta las demás. */
export function createUploadQueue(concurrency = 2) {
  const limit = Math.max(1, Math.floor(concurrency))
  let running = 0
  const waiting: Array<() => void> = []
  const next = () => {
    if (running >= limit) return
    const start = waiting.shift()
    if (start) start()
  }
  return {
    add<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        waiting.push(() => {
          running++
          task()
            .then(resolve, reject)
            .finally(() => {
              running--
              next()
            })
        })
        next()
      })
    },
  }
}

/**
 * AC-flow-23: al cancelar un formulario, borra lo que subió (best-effort: `guardMediaDelete` lo deja
 * porque nadie lo usa). Lo que quede huérfano lo limpia `cleanup:orphans` (P6.T5).
 */
export async function deleteMedia(
  id: number,
  fetchImpl: typeof fetch = fetch,
  apiBase = '/api',
): Promise<boolean> {
  try {
    const res = await fetchImpl(`${apiBase}/media/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) console.warn(`[upload] cleanup-failed media=${id} status=${res.status}`)
    return res.ok
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[upload] cleanup-failed media=${id} message=${message}`)
    return false
  }
}
