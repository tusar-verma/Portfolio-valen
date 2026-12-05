/** Global `theme` (Tema): preset o tema personalizado (spec `theme.md`). */

import type { Field, GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import {
  DISPLAY_FONTS,
  FONTS,
  PRESETS,
  PRESET_KEYS,
  TEXT_FONTS,
  THEME_TOKENS,
  isHexColor,
  type ThemeToken,
} from '@/domain/theme'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'
import { validateTheme } from '@/hooks/theme/validateTheme'

const TOKEN_LABELS: Record<ThemeToken, string> = {
  wall: 'Pared',
  wallInk: 'Texto sobre pared',
  wallInkMuted: 'Texto secundario sobre pared',
  wallAccent: 'Acento de pared (títulos grandes, filetes)',
  wallLink: 'Links y foco sobre pared',
  floor: 'Piso / zócalo',
  frame: 'Marco por código',
  plaque: 'Fondo de cartela',
  plaqueInk: 'Texto sobre cartela',
  plaqueInkMuted: 'Texto secundario sobre cartela',
  plaqueAccent: 'Links, foco y acento sobre cartela',
  spot: 'Luz de spot',
}

const colorField = (token: ThemeToken): Field => ({
  name: token,
  type: 'text',
  label: TOKEN_LABELS[token],
  admin: { components: { Field: '/components/admin/ColorField/ColorField#ColorField' } },
  // Vacío = hereda del preset base. Sin alfa ni nombres CSS.
  validate: (value: string | null | undefined) =>
    !value || isHexColor(value) ? true : 'Usá un color como #1f3340',
})

const presetOptions = PRESET_KEYS.map((value) => ({ label: PRESETS[value].label, value }))
const fontOptions = (keys: readonly (keyof typeof FONTS)[]) =>
  keys.map((value) => ({ label: FONTS[value].label, value }))

export const Theme: GlobalConfig = {
  slug: 'theme',
  label: 'Tema',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  hooks: { beforeChange: [validateTheme], afterChange: [revalidateGlobal('theme')] },
  fields: [
    {
      name: 'preset',
      type: 'select',
      label: 'Tema del sitio',
      defaultValue: 'clasico',
      required: true,
      options: [...presetOptions, { label: 'Personalizado', value: 'personalizado' }],
      admin: { description: 'Al guardar, todo el sitio cambia en la visita siguiente.' },
    },
    {
      name: 'custom',
      type: 'group',
      label: 'Tema personalizado',
      admin: { condition: (data) => data?.preset === 'personalizado' },
      fields: [
        {
          name: 'basePreset',
          type: 'select',
          label: 'Preset base',
          defaultValue: 'clasico',
          options: presetOptions,
          admin: { description: 'Todo color o fuente vacío hereda de este preset.' },
        },
        {
          name: 'colors',
          type: 'group',
          label: 'Colores',
          fields: THEME_TOKENS.map(colorField),
        },
        {
          name: 'fontDisplay',
          type: 'select',
          label: 'Fuente de títulos',
          options: fontOptions(DISPLAY_FONTS),
          admin: { description: 'Vacío = la del preset base.' },
        },
        {
          name: 'fontText',
          type: 'select',
          label: 'Fuente de textos',
          options: fontOptions(TEXT_FONTS),
          admin: { description: 'Vacío = la del preset base.' },
        },
        {
          name: 'contrastReport',
          type: 'ui',
          admin: {
            components: { Field: '/components/admin/ContrastReport/ContrastReport#ContrastReport' },
          },
        },
      ],
    },
  ],
}
