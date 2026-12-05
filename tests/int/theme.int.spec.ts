import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { PRESETS } from '@/domain/theme'
import { resolveTheme } from '@/domain/theme'
import { seedAdmin } from '../helpers/factory'

let payload: Payload
let admin: Awaited<ReturnType<typeof seedAdmin>>

const save = (data: Record<string, unknown>) =>
  payload.updateGlobal({
    slug: 'theme',
    data: data as never,
    overrideAccess: false,
    user: admin as never,
  })

const custom = (colors: Record<string, string>) => ({
  preset: 'personalizado',
  custom: { basePreset: 'clasico', colors },
})

describe('global theme', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = await seedAdmin(payload)
  })
  afterAll(async () => {
    await payload.updateGlobal({ slug: 'theme', data: { preset: 'clasico' } })
    await payload?.destroy()
  })

  it('AC-theme-08: custom with an unreadable text pair fails with THEME_CONTRAST (400, Spanish)', async () => {
    // Texto de cartela casi igual a la cartela: 1,0x:1.
    const attempt = save(custom({ plaque: '#faf6ee', plaqueInk: '#f5f0e8' }))
    await expect(attempt).rejects.toMatchObject({
      status: 400,
      data: { code: 'THEME_CONTRAST' },
      message: expect.stringContaining('Contraste insuficiente: texto de cartela sobre cartela'),
    })
  })

  it('AC-theme-08: a legible custom theme saves, and only a warning (frame/wall) does not block', async () => {
    // Marco casi igual a la pared: aviso, pero deja guardar.
    // Pared clara (sobre base Clásico, cuyos textos son oscuros) + marco casi igual a la pared.
    const saved = await save(custom({ wall: '#fbf7ef', wallInk: '#2b2119', frame: '#f3ede3' }))
    expect(saved.preset).toBe('personalizado')
    const t = resolveTheme(saved)
    expect(t.vars?.['--color-wall']).toBe('#fbf7ef')
    expect(t.colors.plaqueInk).toBe(PRESETS.clasico.colors.plaqueInk)
  })

  it('a preset choice is never checked and resolves with no inline vars', async () => {
    const saved = await save({ preset: 'nocturno' })
    expect(resolveTheme(saved)).toMatchObject({ preset: 'nocturno', vars: null })
  })

  it('an invalid hex is rejected by the field validation', async () => {
    await expect(save(custom({ wall: 'red;}body{' }))).rejects.toThrow()
  })

  it('visitors can read the global but not update it', async () => {
    const read = await payload.findGlobal({ slug: 'theme', overrideAccess: false })
    expect(read.preset).toBeDefined()
    await expect(
      payload.updateGlobal({ slug: 'theme', data: { preset: 'bordo' }, overrideAccess: false }),
    ).rejects.toThrow()
  })
})
