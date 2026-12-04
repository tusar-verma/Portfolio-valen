import { describe, expect, it } from 'vitest'

import { PRESETS } from '@/domain/theme'
import {
  hasCustomColors,
  inheritedColor,
  resolveFromFields,
  themeDocFromFields,
} from './theme-form'

describe('theme-form', () => {
  it('builds the theme document from form state', () => {
    const doc = themeDocFromFields({
      preset: { value: 'personalizado' },
      'custom.basePreset': { value: 'bordo' },
      'custom.colors.wall': { value: '#111111' },
      'custom.fontText': { value: 'lora' },
    })
    expect(doc.custom.colors.wall).toBe('#111111')
    expect(doc.custom.basePreset).toBe('bordo')
    expect(doc.custom.fontText).toBe('lora')
  })

  it('resolves live from the form, inheriting empty fields from the base preset', () => {
    const t = resolveFromFields({
      'custom.basePreset': { value: 'nocturno' },
      'custom.colors.wall': { value: '#000000' },
    })
    expect(t.colors.wall).toBe('#000000')
    expect(t.colors.wallInk).toBe(PRESETS.nocturno.colors.wallInk)
  })

  it('inheritedColor falls back to Clásico', () => {
    expect(inheritedColor({}, 'wall')).toBe(PRESETS.clasico.colors.wall)
    expect(inheritedColor({ 'custom.basePreset': { value: 'bordo' } }, 'wall')).toBe(
      PRESETS.bordo.colors.wall,
    )
  })

  it('hasCustomColors detects loaded values', () => {
    expect(hasCustomColors({})).toBe(false)
    expect(hasCustomColors({ 'custom.colors.wall': { value: '' } })).toBe(false)
    expect(hasCustomColors({ 'custom.colors.wall': { value: '#111111' } })).toBe(true)
  })
})
