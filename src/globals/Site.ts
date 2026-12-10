/**
 * Global `site` (Sitio): título, "sobre mí", contacto, redes, SEO y los límites del editor
 * (`limits`, spec `layout-save.md`, "Límites"): los valores por defecto y los rangos salen de
 * `src/lib/limits.ts`; acá solo se muestran para cambiarlos sin deploy.
 */

import type { GlobalConfig, NumberField } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'
import { DEFAULT_LIMITS, LIMIT_BOUNDS, type LimitName } from '@/lib/limits'

/** Un campo de `limits` con su valor por defecto y su rango (de `lib/limits`). */
const limitField = (name: LimitName, label: string, description: string): NumberField => ({
  name,
  type: 'number',
  label,
  defaultValue: DEFAULT_LIMITS[name],
  min: LIMIT_BOUNDS[name].min,
  max: LIMIT_BOUNDS[name].max,
  admin: {
    step: 1,
    description: `${description} Entre ${LIMIT_BOUNDS[name].min} y ${LIMIT_BOUNDS[name].max}; vacío = ${DEFAULT_LIMITS[name]}.`,
  },
})

export const Site: GlobalConfig = {
  slug: 'site',
  label: 'Sitio',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  hooks: { afterChange: [revalidateGlobal('site')] },
  fields: [
    { name: 'title', type: 'text', label: 'Título del sitio', required: true },
    { name: 'about', type: 'richText', label: 'Sobre mí' },
    { name: 'contact', type: 'text', label: 'Contacto' },
    {
      name: 'social',
      type: 'array',
      label: 'Redes',
      labels: { singular: 'Red', plural: 'Redes' },
      fields: [
        { name: 'label', type: 'text', label: 'Nombre', required: true },
        { name: 'url', type: 'text', label: 'URL', required: true },
      ],
    },
    {
      name: 'seo',
      type: 'group',
      label: 'SEO',
      fields: [
        { name: 'description', type: 'textarea', label: 'Descripción' },
        { name: 'image', type: 'upload', relationTo: 'media', label: 'Imagen para redes' },
      ],
    },
    {
      name: 'limits',
      type: 'group',
      label: 'Límites del editor y las salas',
      admin: {
        description:
          'Protegen el guardado del modo edición: un pedido que se pasa se rechaza con el motivo.',
      },
      fields: [
        limitField(
          'maxShelvesPerArea',
          'Estantes por sala',
          'Cuántos estantes puede tener una sala en un guardado.',
        ),
        limitField(
          'maxItemsPerShelf',
          'Obras ajustadas por estante',
          'Cuántas obras (items) puede tener un estante en un guardado.',
        ),
      ],
    },
  ],
}
