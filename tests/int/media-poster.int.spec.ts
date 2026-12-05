/**
 * AC-pub-18: al subir un medio animado, el hook `generatePoster` guarda su primer cuadro como
 * tamaño `poster` (lo usa `ArtImage` con "reducir movimiento"). Los estáticos no generan nada.
 */

import fs from 'node:fs'
import path from 'node:path'

import sharp from 'sharp'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { resetContent } from '../helpers/reset'

let payload: Payload

/** WebP animado de dos cuadros: rojo y después azul, con un píxel transparente. */
async function animatedWebp() {
  const frame = (r: number, b: number) =>
    sharp({ create: { width: 32, height: 24, channels: 4, background: { r, g: 0, b, alpha: 1 } } })
      .png()
      .toBuffer()
  const frames = await Promise.all([frame(255, 0), frame(0, 255)])
  return sharp(frames, { join: { animated: true } })
    .webp({ delay: [100, 100], loop: 0 })
    .toBuffer()
}

async function staticWebp() {
  return sharp({
    create: { width: 32, height: 24, channels: 4, background: { r: 0, g: 128, b: 0, alpha: 1 } },
  })
    .webp()
    .toBuffer()
}

const upload = (data: Buffer, name: string, mimetype: string) =>
  payload.create({
    collection: 'media',
    data: { alt: name },
    file: { data, mimetype, name, size: data.length },
  })

describe('media poster hook (AC-pub-18)', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })
  afterAll(async () => {
    await payload?.delete({ collection: 'media', where: { id: { exists: true } } })
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-pub-18: an animated WebP gets a first-frame poster file (static, first color)', async () => {
    const source = await animatedWebp()
    expect((await sharp(source, { animated: true }).metadata()).pages).toBe(2)

    const doc = await upload(source, 'anim.webp', 'image/webp')
    const poster = doc.sizes?.poster
    expect(poster?.filename).toMatch(/-poster\.webp$/)
    expect(poster?.mimeType).toBe('image/webp')
    expect(poster?.width).toBe(32)
    expect(poster?.height).toBe(24)

    const dir = process.env.MEDIA_DIR as string
    const bytes = fs.readFileSync(path.join(dir, poster!.filename as string))
    const meta = await sharp(bytes, { animated: true }).metadata()
    expect(meta.pages ?? 1).toBe(1)
    const { data } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true })
    expect(data[0]).toBeGreaterThan(200) // primer cuadro: rojo (WebP con pérdida)
    expect(data[2]).toBeLessThan(40)
    expect(poster?.filesize).toBe(bytes.length)

    // se lee de vuelta por la API con su url
    const read = await payload.findByID({ collection: 'media', id: doc.id })
    expect(read.sizes?.poster?.url).toContain(poster!.filename as string)
  })

  it('AC-pub-18: a static image has no poster and no extra file', async () => {
    const doc = await upload(await staticWebp(), 'still.webp', 'image/webp')
    expect(doc.sizes?.poster?.filename ?? null).toBeNull()
    const dir = process.env.MEDIA_DIR as string
    expect(
      fs.readdirSync(dir).filter((f) => f.startsWith('still') && f.includes('poster')),
    ).toEqual([])
  })

  it('AC-pub-18: an animated GIF also gets a poster', async () => {
    const source = await sharp(await animatedWebp(), { animated: true })
      .gif()
      .toBuffer()
    const doc = await upload(source, 'anim.gif', 'image/gif')
    expect(doc.sizes?.poster?.filename).toMatch(/-poster\.webp$/)
  })

  it('AC-pub-18: deleting the medium deletes its poster file', async () => {
    const doc = await upload(await animatedWebp(), 'gone.webp', 'image/webp')
    const file = path.join(process.env.MEDIA_DIR as string, doc.sizes!.poster!.filename as string)
    expect(fs.existsSync(file)).toBe(true)
    await payload.delete({ collection: 'media', id: doc.id })
    expect(fs.existsSync(file)).toBe(false)
  })

  it('AC-pub-18: replacing an animated file with a static one drops the poster', async () => {
    const doc = await upload(await animatedWebp(), 'swap.webp', 'image/webp')
    expect(doc.sizes?.poster?.filename).toBeTruthy()
    const data = await staticWebp()
    const updated = await payload.update({
      collection: 'media',
      id: doc.id,
      data: {},
      file: { data, mimetype: 'image/webp', name: 'swap2.webp', size: data.length },
    })
    expect(updated.sizes?.poster?.filename ?? null).toBeNull()
  })
})
