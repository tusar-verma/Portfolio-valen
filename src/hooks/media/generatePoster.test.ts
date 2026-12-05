import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { firstFramePoster, generatePoster, isApng, POSTER_MAX_WIDTH } from './generatePoster'

const solid = (r: number, b: number, width = 32, height = 24) =>
  sharp({ create: { width, height, channels: 4, background: { r, g: 0, b, alpha: 1 } } })

async function animated(width = 32, height = 24) {
  const frames = await Promise.all([
    solid(255, 0, width, height).png().toBuffer(),
    solid(0, 255, width, height).png().toBuffer(),
  ])
  return sharp(frames, { join: { animated: true } })
    .webp({ delay: [100, 100], loop: 0 })
    .toBuffer()
}

/** PNG estático al que se le inserta un chunk `acTL` antes de `IDAT` (lo que vuelve APNG a un PNG). */
async function fakeApng() {
  const png = await solid(10, 20).png().toBuffer()
  const idat = png.indexOf('IDAT') - 4
  const acTL = Buffer.alloc(20)
  acTL.writeUInt32BE(8, 0)
  acTL.write('acTL', 4, 'ascii')
  acTL.writeUInt32BE(2, 8)
  return Buffer.concat([png.subarray(0, idat), acTL, png.subarray(idat)])
}

afterEach(() => vi.restoreAllMocks())

describe('isApng', () => {
  it('AC-pub-18: detects acTL before IDAT, and rejects plain PNGs and non-PNGs', async () => {
    expect(isApng(await fakeApng())).toBe(true)
    expect(isApng(await solid(1, 2).png().toBuffer())).toBe(false)
    expect(isApng(Buffer.from('not a png at all'))).toBe(false)
    expect(isApng(Buffer.alloc(3))).toBe(false)
  })

  it('AC-pub-18: a truncated PNG with no IDAT is not APNG', async () => {
    const png = await solid(1, 2).png().toBuffer()
    expect(isApng(png.subarray(0, 8 + 25))).toBe(false)
  })
})

describe('firstFramePoster', () => {
  it('AC-pub-18: an animated WebP gives a single-frame WebP of the first frame', async () => {
    const poster = await firstFramePoster(await animated())
    expect(poster).not.toBeNull()
    expect(poster!.width).toBe(32)
    expect(poster!.height).toBe(24)
    expect(poster!.size).toBe(poster!.data.length)
    const meta = await sharp(poster!.data, { animated: true }).metadata()
    expect(meta.format).toBe('webp')
    expect(meta.pages ?? 1).toBe(1)
  })

  it('AC-pub-18: a static image has no poster', async () => {
    expect(await firstFramePoster(await solid(1, 2).webp().toBuffer())).toBeNull()
    expect(await firstFramePoster(await solid(1, 2).png().toBuffer())).toBeNull()
  })

  it('AC-pub-18: an APNG gets a poster (its default image)', async () => {
    const poster = await firstFramePoster(await fakeApng())
    expect(poster?.width).toBe(32)
  })

  it('AC-pub-18: the poster is never wider than detail (1600 px)', async () => {
    const poster = await firstFramePoster(await animated(2000, 40))
    expect(poster!.width).toBe(POSTER_MAX_WIDTH)
  })
})

function fakeArgs(over: {
  file?: unknown
  data?: Record<string, unknown>
  dir?: string
  local?: boolean
}) {
  return {
    collection: { upload: { staticDir: over.dir, disableLocalStorage: !(over.local ?? true) } },
    data: over.data ?? { filename: 'obra.webp', mimeType: 'image/webp' },
    req: { file: over.file } as { file?: unknown; payloadUploadSizes?: Record<string, Buffer> },
  }
}
type HookArgs = Parameters<typeof generatePoster>[0]
const run = (args: ReturnType<typeof fakeArgs>) => generatePoster(args as unknown as HookArgs)

describe('generatePoster hook', () => {
  it('AC-pub-18: with R2 (no local disk) the poster travels in req.payloadUploadSizes for the storage plugin', async () => {
    const source = await animated()
    const args = fakeArgs({ file: { data: source }, local: false, dir: '/nonexistent' })
    const data = (await run(args)) as { sizes: { poster: Record<string, unknown> } }
    expect(data.sizes.poster).toMatchObject({
      filename: 'obra-poster.webp',
      mimeType: 'image/webp',
      width: 32,
      height: 24,
    })
    expect(args.req.payloadUploadSizes!.poster).toBeInstanceOf(Buffer)
    expect(data.sizes.poster.filesize).toBe(args.req.payloadUploadSizes!.poster.length)
  })

  it('AC-pub-18: with local disk it writes the poster file next to the original', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'poster-'))
    try {
      await run(fakeArgs({ file: { data: await animated() }, dir }))
      expect((await fs.stat(path.join(dir, 'obra-poster.webp'))).size).toBeGreaterThan(0)
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })

  it('AC-pub-18: reads the source from the temp file when Payload uses temp files', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'poster-'))
    try {
      const tempFilePath = path.join(dir, 'upload.tmp')
      await fs.writeFile(tempFilePath, await animated())
      const args = fakeArgs({ file: { tempFilePath, data: Buffer.alloc(0) }, local: false })
      const data = (await run(args)) as { sizes?: { poster?: unknown } }
      expect(data.sizes?.poster).toBeDefined()
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })

  it('AC-pub-18: leaves existing sizes alone and adds poster next to them', async () => {
    const args = fakeArgs({
      file: { data: await animated() },
      local: false,
      data: {
        filename: 'x.webp',
        mimeType: 'image/webp',
        sizes: { thumb: { filename: 't.webp' } },
      },
    })
    const data = (await run(args)) as { sizes: Record<string, unknown> }
    expect(Object.keys(data.sizes).sort()).toEqual(['poster', 'thumb'])
  })

  it('AC-pub-18: does nothing without a new file, for other types, or for static images', async () => {
    const noFile = fakeArgs({ file: undefined })
    expect(await run(noFile)).toBe(noFile.data)

    const jpeg = fakeArgs({
      file: { data: await solid(1, 2).jpeg().toBuffer() },
      data: { filename: 'a.jpg', mimeType: 'image/jpeg' },
    })
    expect(await run(jpeg)).toBe(jpeg.data)
    expect((jpeg.data as { sizes?: unknown }).sizes).toBeUndefined()

    const still = fakeArgs({ file: { data: await solid(1, 2).webp().toBuffer() }, local: false })
    await run(still)
    expect((still.data as { sizes?: unknown }).sizes).toBeUndefined()
    expect(still.req.payloadUploadSizes).toBeUndefined()

    const empty = fakeArgs({ file: { data: Buffer.alloc(0) }, local: false })
    await run(empty)
    expect((empty.data as { sizes?: unknown }).sizes).toBeUndefined()
  })

  it('AC-pub-18: a corrupt file never breaks the upload (logs and goes on without poster)', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const args = fakeArgs({ file: { data: Buffer.from('definitely not an image') }, local: false })
    expect(await run(args)).toBe(args.data)
    expect((args.data as { sizes?: unknown }).sizes).toBeUndefined()
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('[generatePoster] failed media=obra.webp'),
    )
  })
})
