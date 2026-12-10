/**
 * Subida de fotos desde el modo edición (spec `content-flows.md`, "Subidas"; AC-flow-21…23).
 * Sin navegador: `fetch` y `XMLHttpRequest` son dobles (los mismos que usaría el cliente).
 */

import { afterEach, describe, expect, it, vi } from 'vitest'

import { Media } from '@/collections/Media'

import {
  ACCEPTED_IMAGE_TYPES,
  ANIMATED_WARN_BYTES,
  MAX_UPLOAD_BYTES,
  PHOTO_WARN_BYTES,
} from './upload-limits'
import {
  checkFile,
  createUploadQueue,
  deleteMedia,
  inspectFile,
  isAnimatedHeader,
  storageFilename,
  uploadMedia,
  type UploadDeps,
  type XhrLike,
} from './upload'

const MB = 1024 * 1024
const fileLike = (name: string, type: string, size: number) => ({ name, type, size })

// ------------------------------------------------------------------ dobles

type Listener = ((ev: { loaded: number; total: number }) => void) | null

class FakeXhr implements XhrLike {
  static all: FakeXhr[] = []
  method = ''
  url = ''
  headers: Record<string, string> = {}
  body: unknown = null
  status = 0
  responseText = ''
  withCredentials = false
  aborted = false
  upload: { onprogress: Listener } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  constructor() {
    FakeXhr.all.push(this)
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value
  }
  send(body: unknown) {
    this.body = body
  }
  abort() {
    this.aborted = true
    this.onabort?.()
  }
  /** Simula el progreso y el final de la subida. */
  finish(status: number, json: unknown, total = 100) {
    this.upload.onprogress?.({ loaded: total / 2, total })
    this.upload.onprogress?.({ loaded: total, total })
    this.status = status
    this.responseText = typeof json === 'string' ? json : JSON.stringify(json)
    this.onload?.()
  }
}

const mediaDoc = {
  doc: {
    id: 41,
    url: '/api/media/file/foto.jpg',
    width: 3000,
    height: 2000,
    sizes: { thumb: { url: '/api/media/file/foto-400x267.webp' } },
  },
}

/** Espera a que el código bajo prueba cree el XHR número `n`. */
async function xhrNumber(n: number): Promise<FakeXhr> {
  for (let i = 0; i < 50 && FakeXhr.all.length < n; i++) await new Promise((r) => setTimeout(r, 0))
  const xhr = FakeXhr.all[n - 1]
  if (!xhr) throw new Error(`no se creó el XHR ${n}`)
  return xhr
}

function deps(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>): UploadDeps {
  return {
    fetch: vi.fn(fetchImpl) as unknown as typeof fetch,
    createXhr: () => new FakeXhr(),
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

afterEach(() => {
  FakeXhr.all = []
  vi.restoreAllMocks()
})

// ------------------------------------------------------------------ AC-flow-21

describe('checkFile (AC-flow-21, A-23, decisión 15)', () => {
  it('AC-flow-21: the accepted types are exactly Media.upload.mimeTypes (one source of truth)', () => {
    const upload = Media.upload as { mimeTypes: string[] }
    expect([...upload.mimeTypes]).toEqual([...ACCEPTED_IMAGE_TYPES])
    expect(MAX_UPLOAD_BYTES).toBe(60 * MB)
    expect(PHOTO_WARN_BYTES).toBe(25 * MB)
    expect(ANIMATED_WARN_BYTES).toBe(3 * MB)
  })

  it('AC-flow-21: SVG and other types are TYPE, without uploading anything', () => {
    for (const [name, type] of [
      ['a.svg', 'image/svg+xml'],
      ['a.pdf', 'application/pdf'],
      ['a.heic', 'image/heic'],
      ['sin-tipo', ''],
    ]) {
      const result = checkFile(fileLike(name, type, 1000))
      expect(result).toMatchObject({ ok: false, code: 'TYPE' })
      if (!result.ok) expect(result.message).toContain(`«${name}»`)
    }
  })

  it('AC-flow-21: a photo over 25 MB warns without blocking; over 60 MB is TOO_LARGE', () => {
    expect(checkFile(fileLike('a.jpg', 'image/jpeg', 25 * MB))).toEqual({ ok: true })
    const big = checkFile(fileLike('a.jpg', 'image/jpeg', 30 * MB))
    expect(big.ok).toBe(true)
    if (big.ok) expect(big.warning).toMatch(/30 MB.*25 MB/)
    expect(checkFile(fileLike('a.jpg', 'image/jpeg', 60 * MB)).ok).toBe(true)
    const huge = checkFile(fileLike('a.jpg', 'image/jpeg', 60 * MB + 1))
    expect(huge).toMatchObject({ ok: false, code: 'TOO_LARGE' })
    if (!huge.ok) expect(huge.message).toMatch(/60 MB/)
  })

  it('AC-flow-21 A-23: an animation over 3 MB warns (GIF always counts as animated; WebP only if animated)', () => {
    const gif = checkFile(fileLike('a.gif', 'image/gif', 4 * MB))
    expect(gif.ok && gif.warning).toMatch(/animaci/)
    expect(checkFile(fileLike('a.webp', 'image/webp', 4 * MB))).toEqual({ ok: true })
    const anim = checkFile(fileLike('a.webp', 'image/webp', 4 * MB), { animated: true })
    expect(anim.ok && anim.warning).toMatch(/3 MB/)
    expect(checkFile(fileLike('a.gif', 'image/gif', 2 * MB))).toEqual({ ok: true })
  })

  it('AC-flow-21: the MIME type is compared without parameters and case', () => {
    expect(checkFile(fileLike('a.png', 'IMAGE/PNG; charset=x', 10)).ok).toBe(true)
  })
})

describe('isAnimatedHeader / inspectFile (AC-flow-21)', () => {
  const webpHeader = (chunk: string, flags = 0, extra = '') => {
    const bytes = new Uint8Array(64)
    const put = (at: number, text: string) =>
      [...text].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)))
    put(0, 'RIFF')
    put(8, 'WEBP')
    put(12, chunk)
    bytes[20] = flags
    if (extra) put(30, extra)
    return bytes
  }

  it('AC-flow-21: WebP VP8X with the animation flag, or with an ANIM chunk, is animated', () => {
    expect(isAnimatedHeader(webpHeader('VP8X', 0x02), 'image/webp')).toBe(true)
    expect(isAnimatedHeader(webpHeader('VP8X', 0x10, 'ANIM'), 'image/webp')).toBe(true)
    expect(isAnimatedHeader(webpHeader('VP8X', 0x10), 'image/webp')).toBe(false)
    expect(isAnimatedHeader(webpHeader('VP8 '), 'image/webp')).toBe(false)
    expect(isAnimatedHeader(new Uint8Array(4), 'image/webp')).toBe(false)
  })

  it('AC-flow-21: GIF counts as animated; JPEG/PNG never', () => {
    expect(isAnimatedHeader(new Uint8Array(0), 'image/gif')).toBe(true)
    expect(isAnimatedHeader(webpHeader('VP8X', 0x02), 'image/png')).toBe(false)
  })

  it('AC-flow-21: inspectFile reads the header and warns for a heavy animated WebP', async () => {
    const header = webpHeader('VP8X', 0x02)
    const file = new File([header, new Uint8Array(4 * MB)], 'a.webp', { type: 'image/webp' })
    const result = await inspectFile(file)
    expect(result.ok && result.warning).toMatch(/3 MB/)
    const still = new File([webpHeader('VP8 '), new Uint8Array(4 * MB)], 'b.webp', {
      type: 'image/webp',
    })
    expect(await inspectFile(still)).toEqual({ ok: true })
    // un tipo rechazado no se lee
    expect(
      await inspectFile(new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' })),
    ).toMatchObject({ ok: false, code: 'TYPE' })
  })
})

// ------------------------------------------------------------------ AC-flow-22

describe("uploadMedia (AC-flow-22, A-21', ADR-0002)", () => {
  const photo = () => new File([new Uint8Array(100)], 'mi foto.jpg', { type: 'image/jpeg' })

  it('AC-flow-22: client mode asks for the signed URL, PUTs with its headers and progress, then creates the media with the reference', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []
    const d = deps(async (url, init) => {
      calls.push({ url, init })
      if (url.endsWith('/storage-s3-generate-signed-url')) {
        return json(200, {
          url: 'https://r2.example/bucket/mi-foto.jpg?sig=1',
          filename: 'mi-foto.jpg',
          clientUploadContext: { prefix: '', signedReceipt: 'rcpt' },
          headers: { 'Content-Length': '100', 'Content-Type': 'image/jpeg', 'If-None-Match': '*' },
        })
      }
      return json(201, mediaDoc)
    })
    const progress: unknown[] = []
    const pending = uploadMedia(photo(), { mode: 'client', onProgress: (p) => progress.push(p) }, d)

    const put = await xhrNumber(1)
    expect(put.method).toBe('PUT')
    expect(put.url).toBe('https://r2.example/bucket/mi-foto.jpg?sig=1')
    // Content-Length lo pone el navegador (cabecera prohibida); las demás se mandan tal cual
    expect(put.headers).toEqual({ 'Content-Type': 'image/jpeg', 'If-None-Match': '*' })
    expect(put.body).toBeInstanceOf(File)
    put.finish(200, '')

    const result = await pending
    expect(result).toEqual({
      ok: true,
      media: { id: 41, thumbUrl: '/api/media/file/foto-400x267.webp', width: 3000, height: 2000 },
    })

    const [signed, create] = calls
    expect(signed.url).toBe('/api/storage-s3-generate-signed-url')
    expect(signed.init).toMatchObject({ method: 'POST', credentials: 'include' })
    // I4: nombre único (slug ASCII + sufijo al azar) ANTES de pedir la URL firmada
    expect(JSON.parse(signed.init!.body as string)).toEqual({
      collectionSlug: 'media',
      filename: expect.stringMatching(/^mi-foto-[a-z0-9]{6}\.jpg$/),
      filesize: 100,
      mimeType: 'image/jpeg',
    })
    expect(create.url).toBe('/api/media')
    expect(create.init).toMatchObject({ method: 'POST', credentials: 'include' })
    // una vez mandado, el POST que crea el `media` no se corta con la señal (ver AC-flow-23)
    expect(create.init!.signal).toBeUndefined()
    const form = create.init!.body as FormData
    expect(form.get('_payload')).toBe('{}')
    // el nombre saneado del servidor: el recibo firmado lo exige
    expect(JSON.parse(form.get('file') as string)).toEqual({
      clientUploadContext: { prefix: '', signedReceipt: 'rcpt' },
      collectionSlug: 'media',
      filename: 'mi-foto.jpg',
      mimeType: 'image/jpeg',
      size: 100,
    })
    expect(progress).toEqual([
      { phase: 'uploading', loaded: 0, total: 100 },
      { phase: 'uploading', loaded: 50, total: 100 },
      { phase: 'uploading', loaded: 100, total: 100 },
      { phase: 'processing', loaded: 100, total: 100 },
    ])
  })

  it('AC-flow-22: server mode is one multipart POST with progress (XHR) and then "processing"', async () => {
    const d = deps(async () => json(500, {}))
    const progress: Array<{ phase: string }> = []
    const pending = uploadMedia(photo(), { mode: 'server', onProgress: (p) => progress.push(p) }, d)
    const xhr = await xhrNumber(1)
    expect(xhr.method).toBe('POST')
    expect(xhr.url).toBe('/api/media')
    expect(xhr.withCredentials).toBe(true)
    const form = xhr.body as FormData
    expect(form.get('_payload')).toBe('{}')
    expect(form.get('file')).toBeInstanceOf(File)
    // I4: también en modo server el archivo viaja con el nombre único
    expect((form.get('file') as File).name).toMatch(/^mi-foto-[a-z0-9]{6}\.jpg$/)
    xhr.finish(201, { doc: { id: 7, url: '/x.png', width: 1, height: 1 } })
    expect(await pending).toEqual({
      ok: true,
      media: { id: 7, thumbUrl: '/x.png', width: 1, height: 1 },
    })
    expect(progress.map((p) => p.phase)).toEqual([
      'uploading',
      'uploading',
      'uploading',
      'processing',
    ])
    expect(d.fetch).not.toHaveBeenCalled()
  })

  it('AC-flow-22: a file that fails the check is not uploaded', async () => {
    const d = deps(async () => json(200, {}))
    const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' })
    expect(await uploadMedia(svg, { mode: 'server' }, d)).toMatchObject({ ok: false, code: 'TYPE' })
    expect(FakeXhr.all).toHaveLength(0)
    expect(d.fetch).not.toHaveBeenCalled()
  })

  it('AC-flow-22: the server rejecting the signed URL is REJECTED (or TOO_LARGE for the size limit), in Spanish', async () => {
    const rejected = deps(async () => json(403, { errors: [{ message: 'Forbidden' }] }))
    const r1 = await uploadMedia(photo(), { mode: 'client' }, rejected)
    expect(r1).toMatchObject({ ok: false, code: 'REJECTED' })
    if (!r1.ok) expect(r1.message).toMatch(/sesión/)

    const tooBig = deps(async () =>
      json(400, { errors: [{ message: 'Exceeded file size limit. Limit: 60.00MB, got: 61MB' }] }),
    )
    expect(await uploadMedia(photo(), { mode: 'client' }, tooBig)).toMatchObject({
      ok: false,
      code: 'TOO_LARGE',
    })

    const other = deps(async () => json(400, { errors: [{ message: 'Invalid' }] }))
    const r3 = await uploadMedia(photo(), { mode: 'client' }, other)
    expect(r3).toMatchObject({ ok: false, code: 'REJECTED' })
    if (!r3.ok) expect(r3.message).toMatch(/No se pudo subir «mi foto.jpg»: Invalid/)

    const garbage = deps(async () => new Response('<html>', { status: 502 }))
    expect(await uploadMedia(photo(), { mode: 'client' }, garbage)).toMatchObject({
      ok: false,
      code: 'REJECTED',
    })
  })

  it('AC-flow-22: a network error is NETWORK; R2 refusing the PUT is REJECTED', async () => {
    const offline = deps(async () => {
      throw new TypeError('Failed to fetch')
    })
    const r1 = await uploadMedia(photo(), { mode: 'client' }, offline)
    expect(r1).toMatchObject({ ok: false, code: 'NETWORK' })
    if (!r1.ok) expect(r1.message).toMatch(/conexión/)

    const signed = () =>
      deps(async () =>
        json(200, { url: 'https://r2/x', filename: 'x.jpg', clientUploadContext: {}, headers: {} }),
      )
    const p2 = uploadMedia(photo(), { mode: 'client' }, signed())
    const put = await xhrNumber(1)
    put.onerror?.()
    expect(await p2).toMatchObject({ ok: false, code: 'NETWORK' })

    const p3 = uploadMedia(photo(), { mode: 'client' }, signed())
    const put3 = await xhrNumber(2)
    put3.finish(403, '<Error/>')
    expect(await p3).toMatchObject({ ok: false, code: 'REJECTED' })
  })

  it('AC-flow-22: the media POST failing after the PUT is REJECTED (server mode too)', async () => {
    const d = deps(async (url) =>
      url.endsWith('generate-signed-url')
        ? json(200, {
            url: 'https://r2/x',
            filename: 'x.jpg',
            clientUploadContext: {},
            headers: {},
          })
        : json(400, { errors: [{ message: 'A verified client upload reference is required.' }] }),
    )
    const p = uploadMedia(photo(), { mode: 'client' }, d)
    ;(await xhrNumber(1)).finish(200, '')
    expect(await p).toMatchObject({ ok: false, code: 'REJECTED' })

    const s = uploadMedia(
      photo(),
      { mode: 'server' },
      deps(async () => json(200, {})),
    )
    ;(await xhrNumber(2)).finish(413, 'Payload Too Large')
    expect(await s).toMatchObject({ ok: false, code: 'TOO_LARGE' })

    const t = uploadMedia(
      photo(),
      { mode: 'server' },
      deps(async () => json(200, {})),
    )
    ;(await xhrNumber(3)).finish(201, { message: 'sin doc' })
    expect(await t).toMatchObject({ ok: false, code: 'REJECTED' })
  })

  it('AC-flow-22: aborting (signal) is ABORTED at any step and aborts the XHR', async () => {
    const before = new AbortController()
    before.abort()
    expect(
      await uploadMedia(
        photo(),
        { mode: 'server', signal: before.signal },
        deps(async () => json(200, {})),
      ),
    ).toMatchObject({ ok: false, code: 'ABORTED' })

    const during = new AbortController()
    const p = uploadMedia(
      photo(),
      { mode: 'server', signal: during.signal },
      deps(async () => json(200, {})),
    )
    const xhr = await xhrNumber(1)
    during.abort()
    expect(xhr.aborted).toBe(true)
    expect(await p).toMatchObject({ ok: false, code: 'ABORTED' })

    const atFetch = new AbortController()
    const d = deps(async (_url, init) => {
      atFetch.abort()
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      return json(200, {})
    })
    expect(await uploadMedia(photo(), { mode: 'client', signal: atFetch.signal }, d)).toMatchObject(
      {
        ok: false,
        code: 'ABORTED',
      },
    )
  })

  const signedOk = () =>
    json(200, { url: 'https://r2/x', filename: 'x.jpg', clientUploadContext: {}, headers: {} })

  it('AC-flow-23: aborted after the PUT but before creating the media → ABORTED without the POST', async () => {
    const c = new AbortController()
    const d = deps(async () => signedOk())
    const p = uploadMedia(photo(), { mode: 'client', signal: c.signal }, d)
    const put = await xhrNumber(1)
    put.upload.onprogress?.({ loaded: 100, total: 100 })
    c.abort()
    expect(put.aborted).toBe(true)
    expect(await p).toMatchObject({ ok: false, code: 'ABORTED' })
    expect(d.fetch).toHaveBeenCalledTimes(1) // solo la URL firmada
  })

  it('AC-flow-23: once POST /api/media was sent, aborting does not cut it: the created media comes back (the caller deletes it)', async () => {
    // modo client: el abort llega mientras el servidor procesa
    const c = new AbortController()
    let created: (r: Response) => void = () => {}
    const d = deps(async (url) =>
      url.endsWith('generate-signed-url')
        ? signedOk()
        : new Promise<Response>((r) => (created = r)),
    )
    const p = uploadMedia(photo(), { mode: 'client', signal: c.signal }, d)
    ;(await xhrNumber(1)).finish(200, '')
    await vi.waitFor(() => expect(d.fetch).toHaveBeenCalledTimes(2))
    c.abort()
    created(json(201, mediaDoc))
    expect(await p).toMatchObject({ ok: true, media: { id: 41 } })

    // modo server: con todo el cuerpo enviado ("Procesando…") el XHR ya no se aborta
    const s = new AbortController()
    const ps = uploadMedia(
      photo(),
      { mode: 'server', signal: s.signal },
      deps(async () => json(200, {})),
    )
    const xhr = await xhrNumber(2)
    xhr.upload.onprogress?.({ loaded: 100, total: 100 })
    s.abort()
    expect(xhr.aborted).toBe(false)
    xhr.status = 201
    xhr.responseText = JSON.stringify({ doc: { id: 8, url: '/y.png', width: 1, height: 1 } })
    xhr.onload?.()
    expect(await ps).toMatchObject({ ok: true, media: { id: 8 } })
  })
})

describe('storageFilename (I4: nombres únicos antes de la URL firmada)', () => {
  it('AC-flow-22: ASCII slug of the name + random suffix, keeping a valid extension for the type', () => {
    expect(storageFilename('Mi Foto Ñandú #1.JPG', 'image/jpeg', 'abc123')).toBe(
      'mi-foto-nandu-1-abc123.jpg',
    )
    expect(storageFilename('scan.jpeg', 'image/jpeg', 'x1y2z3')).toBe('scan-x1y2z3.jpeg')
    expect(storageFilename('anim.GIF', 'image/gif', 'aaaaaa')).toBe('anim-aaaaaa.gif')
    // extensión que no corresponde al tipo (o sin extensión) → la del tipo
    expect(storageFilename('foto.png', 'image/webp', 'aaaaaa')).toBe('foto-aaaaaa.webp')
    expect(storageFilename('IMG_0001', 'image/avif', 'aaaaaa')).toBe('img-0001-aaaaaa.avif')
    // sin nada aprovechable → "foto"; un nombre larguísimo se recorta
    expect(storageFilename('日本.png', 'image/png', 'aaaaaa')).toBe('foto-aaaaaa.png')
    expect(storageFilename('.png', 'image/png', 'aaaaaa')).toBe('png-aaaaaa.png')
    // un tipo sin extensión conocida conserva la del nombre (saneada)
    expect(storageFilename('x.TI-FF', 'image/tiff', 'aaaaaa')).toBe('x-aaaaaa.tiff')
    const long = storageFilename(`${'a'.repeat(200)}.png`, 'image/png', 'aaaaaa')
    expect(long).toBe(`${'a'.repeat(40)}-aaaaaa.png`)
  })

  it('AC-flow-22: two files with the same name get different names (parallel uploads do not collide)', () => {
    const a = storageFilename('IMG_0001.jpg', 'image/jpeg')
    const b = storageFilename('IMG_0001.jpg', 'image/jpeg')
    expect(a).toMatch(/^img-0001-[a-z0-9]{6}\.jpg$/)
    expect(b).toMatch(/^img-0001-[a-z0-9]{6}\.jpg$/)
    expect(a).not.toBe(b)
  })
})

// ------------------------------------------------------------------ AC-flow-23

describe('createUploadQueue / deleteMedia (AC-flow-23)', () => {
  it('AC-flow-23: runs at most 2 at a time and a failure does not stop the others', async () => {
    const queue = createUploadQueue()
    let running = 0
    let peak = 0
    const release: Array<() => void> = []
    const task =
      (fail = false) =>
      () =>
        new Promise<string>((resolve, reject) => {
          running++
          peak = Math.max(peak, running)
          release.push(() => {
            running--
            if (fail) reject(new Error('falló'))
            else resolve('ok')
          })
        })
    const results = [queue.add(task()), queue.add(task(true)), queue.add(task()), queue.add(task())]
    const settled = Promise.allSettled(results)
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 0))
      release.shift()?.()
    }
    const out = await settled
    expect(peak).toBe(2)
    expect(out.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
  })

  it('AC-flow-23: concurrency below 1 is treated as 1', async () => {
    const queue = createUploadQueue(0)
    expect(await queue.add(async () => 3)).toBe(3)
  })

  it('AC-flow-23: deleteMedia sends DELETE /api/media/{id} with the session; failures are false (best-effort)', async () => {
    const fetchOk = vi.fn(async () => new Response('{}', { status: 200 }))
    expect(await deleteMedia(9, fetchOk as unknown as typeof fetch)).toBe(true)
    expect(fetchOk).toHaveBeenCalledWith('/api/media/9', {
      method: 'DELETE',
      credentials: 'include',
    })

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchNo = vi.fn(async () => new Response('{}', { status: 400 }))
    expect(await deleteMedia(9, fetchNo as unknown as typeof fetch)).toBe(false)
    const fetchThrows = vi.fn(async () => {
      throw new Error('offline')
    })
    expect(await deleteMedia(9, fetchThrows as unknown as typeof fetch)).toBe(false)
    expect(warn).toHaveBeenCalledWith('[upload] cleanup-failed media=9 status=400')
    expect(warn).toHaveBeenCalledWith('[upload] cleanup-failed media=9 message=offline')
  })

  it('AC-flow-23: deleteMedia uses the same API base as the upload (apiBase)', async () => {
    const fetchOk = vi.fn(async () => new Response('{}', { status: 200 }))
    await deleteMedia(5, fetchOk as unknown as typeof fetch, '/cms/api')
    expect(fetchOk).toHaveBeenCalledWith('/cms/api/media/5', expect.anything())
  })
})
