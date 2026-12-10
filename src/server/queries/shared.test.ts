import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { Media } from '@/collections/Media'
import { MEDIA_URL_FIELDS } from '@/lib/media-url'

import { fetchMedia, MEDIA_SELECT } from './shared'

describe('fetchMedia', () => {
  // Regresión (2026-12-10): las fotos subidas desde el navegador (clientUploads) viven en
  // `prefix/_objectKey/archivo` en R2. El afterRead de storage-s3 rearma la URL con esos campos:
  // si el `select` no los pide, la URL sale sin la carpeta y la imagen da 404.
  it('AC-pub-05: reads media with the single MEDIA_SELECT (url, sizes, alt…)', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    await fetchMedia({ find } as unknown as Payload, [1])
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'media', select: MEDIA_SELECT }),
    )
    expect(MEDIA_SELECT).toMatchObject({ url: true, sizes: true, width: true, height: true })
  })

  // Revisión de subidas (I3): en vez de acordarse en cada `select`, la colección fuerza los campos
  // que arman la URL (`filename` también: sin él la URL principal sale de la columna guardada, vieja
  // si cambia el dominio de medios).
  it('AC-flow-44: Media forces prefix, _objectKey and filename into every select', () => {
    expect(MEDIA_URL_FIELDS).toEqual({ prefix: true, _objectKey: true, filename: true })
    expect(Media.forceSelect).toEqual(MEDIA_URL_FIELDS)
  })
})
