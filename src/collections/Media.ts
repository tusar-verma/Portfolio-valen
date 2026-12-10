import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { guardMediaDelete } from '@/hooks/media/assertRemovable'
import { rejectOversizedUpload } from '@/hooks/media/assertUploadSize'
import {
  generatePoster,
  POSTER_PLACEHOLDER_SIZE,
  POSTER_SIZE_NAME,
} from '@/hooks/media/generatePoster'
import { revalidateAfterChange, revalidateAfterDelete } from '@/hooks/revalidate/revalidate'
import { MEDIA_URL_FIELDS } from '@/lib/media-url'
import { ACCEPTED_IMAGE_TYPES } from '@/lib/upload-limits'

/**
 * Media: fotos de obra y arte del museo (A-20..A-23).
 *
 * - Con R2 activo, el navegador sube directo al bucket (`clientUploads`, A-21) y el servidor
 *   descarga el original para generar los tamaños con sharp (A-22'; verificado en S-1).
 * - Todos los tamaños salen en WebP. `withoutEnlargement`: nunca se agranda un original chico.
 * - GIF/WebP animados: Payload los procesa con `animated: true` y conserva cuadros, delay y loop (S-1).
 * - Sin tamaño `og`: un JPEG de un animado apila todos los cuadros. La imagen para redes se
 *   genera en la Fase 2 con `opengraph-image` de Next a partir de `detail`.
 *   APNG se trata como PNG estático → las animaciones van en WebP animado (A-23, V-05).
 * - `sizes.poster` (AC-pub-18): primer cuadro fijo de los animados (GIF / WebP animado / APNG) para
 *   `prefers-reduced-motion`. Lo escribe el hook `generatePoster`; Payload nunca lo genera solo
 *   (el tamaño de abajo es un relleno que se omite siempre). Vacío en los medios estáticos.
 */
const webp = { format: 'webp' as const, options: { quality: 82 } }

export const Media: CollectionConfig = {
  slug: 'media',
  labels: { singular: 'Medio', plural: 'Medios' },
  admin: { group: 'Biblioteca', defaultColumns: ['filename', 'alt', 'updatedAt'] },
  // I3: todo `select` trae lo que arma las URLs de R2 (ver MEDIA_URL_FIELDS en lib/media-url.ts)
  forceSelect: MEDIA_URL_FIELDS,
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    // Tope de 60 MB también para la Local API y el POST de clientUploads (decisión 15, M3)
    beforeOperation: [rejectOversizedUpload],
    beforeChange: [generatePoster],
    beforeDelete: [guardMediaDelete],
    afterChange: [revalidateAfterChange('media')],
    afterDelete: [revalidateAfterDelete('media')],
  },
  fields: [
    {
      // A-25: opcional. Si falta, <ArtImage> usa el título de la obra como texto alternativo.
      name: 'alt',
      type: 'text',
      label: 'Texto alternativo',
      admin: {
        description:
          'Describe la imagen para lectores de pantalla y buscadores. Si lo dejás vacío se usa el título de la obra.',
      },
    },
    { name: 'credit', type: 'text', label: 'Crédito' },
  ],
  upload: {
    // Disco local solo sin R2. Los tests de integración lo mandan a una carpeta temporal (vitest.setup.ts).
    staticDir: process.env.MEDIA_DIR || 'media',
    // Solo raster. Sin SVG: puede llevar <script> (XSS almacenado). Placeholders SVG → convertir a WebP/PNG.
    // El tope de peso es global: `upload.limits.fileSize` en payload.config.ts (decisión 15, P4.T2).
    mimeTypes: [...ACCEPTED_IMAGE_TYPES],
    imageSizes: [
      { name: 'thumb', width: 400, withoutEnlargement: true, formatOptions: webp },
      { name: 'shelf', width: 800, withoutEnlargement: true, formatOptions: webp },
      { name: 'detail', width: 1600, withoutEnlargement: true, formatOptions: webp },
      // AC-pub-18: relleno (se omite siempre); lo llena generatePoster. Ver el comentario del hook.
      { name: POSTER_SIZE_NAME, ...POSTER_PLACEHOLDER_SIZE, formatOptions: webp },
    ],
    // Con R2 la miniatura se sirve desde el bucket; sin R2 cae al archivo local.
    adminThumbnail: ({ doc }) => {
      const sizes = doc.sizes as { thumb?: { url?: string | null } } | undefined
      return sizes?.thumb?.url ?? (doc.url as string | undefined) ?? null
    },
    focalPoint: true,
  },
}
