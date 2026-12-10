import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { fetchMedia } from './shared'

describe('fetchMedia', () => {
  // Regresión (2026-12-10): las fotos subidas desde el navegador (clientUploads) viven en
  // `prefix/_objectKey/archivo` en R2. El afterRead de storage-s3 rearma la URL con esos campos:
  // si el `select` no los pide, la URL sale sin la carpeta y la imagen da 404.
  it('AC-pub-05: selects prefix and _objectKey so storage URLs keep the object folder', async () => {
    const find = vi.fn().mockResolvedValue({ docs: [] })
    await fetchMedia({ find } as unknown as Payload, [1])
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'media',
        select: expect.objectContaining({ prefix: true, _objectKey: true, url: true, sizes: true }),
      }),
    )
  })
})
