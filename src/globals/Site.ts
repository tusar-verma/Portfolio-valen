/** Global `site` (Sitio): título, "sobre mí", contacto, redes y SEO. */

import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'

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
  ],
}
