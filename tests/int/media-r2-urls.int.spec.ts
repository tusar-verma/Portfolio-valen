/**
 * URLs con forma de R2 sin R2 (revisión de subidas, I2/I3; AC-flow-44).
 *
 * El resto de los tests corre con las `S3_*` vacías (disco local): el `afterRead` de storage-s3 no
 * existe y los bugs de URLs de R2 no se ven (la foto subida desde el navegador sin la carpeta
 * `_objectKey`, el nombre sin codificar). Acá se arma la config con R2 **activo** y credenciales
 * falsas: nada habla con R2 (las URLs se arman en memoria; el medio se inserta con `payload.db` y se
 * limpia con `TRUNCATE`, sin pasar por el adaptador que borraría en el bucket).
 */

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}))

const MEDIA_URL = 'https://media.test'
const FAKE_R2 = {
  S3_BUCKET: 'museo-test-fake',
  // puerto 9 (discard): si algo intentara hablar con R2, falla enseguida en vez de colgarse
  S3_ENDPOINT: 'http://127.0.0.1:9',
  S3_ACCESS_KEY_ID: 'fake',
  S3_SECRET_ACCESS_KEY: 'fake',
  NEXT_PUBLIC_MEDIA_URL: MEDIA_URL,
}
const saved = Object.fromEntries(Object.keys(FAKE_R2).map((k) => [k, process.env[k]]))

let payload: Payload
let mods: {
  fetchMedia: typeof import('@/server/queries/shared').fetchMedia
  runSearchWorks: typeof import('@/server/content/search').runSearchWorks
  resetContent: typeof import('../helpers/reset').resetContent
  factory: typeof import('../helpers/factory').factory
  seedAdmin: typeof import('../helpers/factory').seedAdmin
}

beforeAll(async () => {
  // antes de importar la config: `payload.config.ts` lee el entorno al cargarse
  Object.assign(process.env, FAKE_R2)
  const [{ default: config }, { getPayload }, shared, search, reset, factory] = await Promise.all([
    import('@/payload.config'),
    import('payload'),
    import('@/server/queries/shared'),
    import('@/server/content/search'),
    import('../helpers/reset'),
    import('../helpers/factory'),
  ])
  payload = await getPayload({ config: await config, key: 'r2-urls' })
  mods = {
    fetchMedia: shared.fetchMedia,
    runSearchWorks: search.runSearchWorks,
    resetContent: reset.resetContent,
    factory: factory.factory,
    seedAdmin: factory.seedAdmin,
  }
  await mods.resetContent(payload)
})

afterAll(async () => {
  if (payload) {
    await mods.resetContent(payload)
    await payload.destroy()
  }
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

/** Un medio subido desde el navegador: archivo y tamaños en la carpeta `_objectKey`. */
async function insertClientUpload(objectKey: string, filename: string) {
  const size = (suffix: string, width: number) => ({
    filename: `${filename.replace(/\.[^.]+$/, '')}-${suffix}.webp`,
    width,
    height: Math.round((width * 2) / 3),
    mimeType: 'image/webp',
    filesize: 1000,
  })
  return payload.db.create({
    collection: 'media',
    data: {
      alt: 'cliente',
      filename,
      mimeType: 'image/jpeg',
      filesize: 5000,
      width: 3000,
      height: 2000,
      _objectKey: objectKey,
      // la columna guardada, vieja a propósito: la URL debe salir de `filename` (forceSelect)
      url: 'https://viejo.r2.dev/vieja.jpg',
      sizes: {
        thumb: size('400x267', 400),
        shelf: size('800x533', 800),
        detail: size('1600x1067', 1600),
      },
    },
  })
}

describe('R2 URLs without R2 (AC-flow-44)', () => {
  it('M7: the R2-enabled config registers the client-upload endpoint (/storage-s3-generate-signed-url)', () => {
    const paths = (payload.config.endpoints || []).map((e) => e.path)
    expect(paths).toContain('/storage-s3-generate-signed-url')
  })

  it("AC-flow-44 A-22': fetchMedia builds encoded URLs inside the object folder, from filename (not the stored url)", async () => {
    const doc = await insertClientUpload('obj-123', 'mi foto #1.jpg')
    const view = (await mods.fetchMedia(payload, [doc.id as number])).get(doc.id as number)
    expect(view?.url).toBe(`${MEDIA_URL}/obj-123/mi%20foto%20%231.jpg`)
    expect(view?.sizes.thumb?.url).toBe(`${MEDIA_URL}/obj-123/mi%20foto%20%231-400x267.webp`)
    expect(view?.sizes.shelf?.url).toBe(`${MEDIA_URL}/obj-123/mi%20foto%20%231-800x533.webp`)
    expect(view?.sizes.detail?.url).toBe(`${MEDIA_URL}/obj-123/mi%20foto%20%231-1600x1067.webp`)
  })

  it('AC-flow-44: a select that does not ask for prefix/_objectKey/filename still gets them (Media.forceSelect)', async () => {
    const doc = await insertClientUpload('obj-456', 'otra.jpg')
    const res = await payload.find({
      collection: 'media',
      where: { id: { equals: doc.id } },
      depth: 0,
      select: { sizes: true },
    })
    expect(res.docs[0]).toMatchObject({ _objectKey: 'obj-456', filename: 'otra.jpg' })
    expect(res.docs[0]?.sizes?.thumb?.url).toBe(`${MEDIA_URL}/obj-456/otra-400x267.webp`)
  })

  it('AC-flow-44 AC-flow-18: searchWorks thumbnails keep the object folder and are encoded', async () => {
    const f = mods.factory(payload)
    const user = { ...(await mods.seedAdmin(payload)) } as Parameters<
      typeof mods.runSearchWorks
    >[0]['user']
    const doc = await insertClientUpload('obj-789', 'árbol 2.jpg')
    const area = await f.area('Sala R2')
    await f.work('Árbol en R2', area.id, { images: [{ media: doc.id, role: 'principal' }] })
    const result = await mods.runSearchWorks({ payload, user, raw: { q: 'arbol en r2' } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.works[0]?.thumbUrl).toBe(
      `${MEDIA_URL}/obj-789/${encodeURIComponent('árbol 2-400x267.webp')}`,
    )
  })
})
