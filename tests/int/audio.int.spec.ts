/** Colección `audio`: los sonidos del bichito (mascot.md, AC-mas-13, D-11). */
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { MAX_AUDIO_BYTES } from '@/lib/upload-limits'

import { resetContent } from '../helpers/reset'

let payload: Payload

/** Encabezado mínimo de un MP3 (frame sync) relleno hasta `size` bytes. */
const mp3 = (size = 1024) => {
  const b = Buffer.alloc(size)
  b.set([0xff, 0xfb, 0x90, 0x64])
  return b
}

const upload = (name: string, mimetype: string, data: Buffer) =>
  payload.create({
    collection: 'audio',
    data: {},
    file: { name, mimetype, size: data.length, data },
  })

describe('audio collection', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })
  beforeEach(async () => {
    await payload.delete({ collection: 'audio', where: { id: { exists: true } } })
    await resetContent(payload)
  })
  afterAll(async () => {
    await payload?.delete({ collection: 'audio', where: { id: { exists: true } } })
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-mas-13: accepts an MP3 and a WAV up to 2 MB', async () => {
    const a = await upload('chirrido.mp3', 'audio/mpeg', mp3())
    expect(a.mimeType).toBe('audio/mpeg')
    const wav = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVEfmt '), Buffer.alloc(512)])
    const b = await upload('risa.wav', 'audio/wav', wav)
    expect(b.filename).toBe('risa.wav')
  })

  it('AC-mas-13: rejects other types and files over 2 MB', async () => {
    await expect(upload('foto.png', 'image/png', mp3())).rejects.toMatchObject({
      data: { code: 'AUDIO_INVALID' },
    })
    await expect(upload('largo.mp3', 'audio/mpeg', mp3(MAX_AUDIO_BYTES + 1))).rejects.toMatchObject(
      { status: 413, data: { code: 'AUDIO_INVALID' } },
    )
  })

  it('AC-mas-13: the mascot global takes up to 5 sounds; VisualObjects.audio no longer exists', async () => {
    const a = await upload('chirrido.mp3', 'audio/mpeg', mp3())
    const m = await payload.updateGlobal({
      slug: 'mascot',
      data: { sounds: [{ file: a.id }], size: 10 },
      depth: 0,
    })
    expect(m.sounds?.map((s) => s.file)).toEqual([a.id])
    expect(m.size).toBe(10)
    const fields = payload.collections['visual-objects'].config.fields
    expect(fields.some((f) => 'name' in f && f.name === 'audio')).toBe(false)
    await payload.updateGlobal({ slug: 'mascot', data: { sounds: [] } })
  })
})
