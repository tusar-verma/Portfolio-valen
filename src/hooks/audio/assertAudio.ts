/**
 * Hook `beforeOperation` de `audio` (mascot.md, AC-mas-13, A-50 "restringidas a tipo y tamaño"):
 * solo MP3 y WAV, hasta 2 MB. `upload.mimeTypes` filtra el selector del admin, pero ni la Local API
 * ni el `POST` de `clientUploads` pasan por ahí: se valida también en el servidor.
 */

import { APIError, type CollectionBeforeOperationHook } from 'payload'

import { ACCEPTED_AUDIO_TYPES, formatMB, MAX_AUDIO_BYTES } from '@/lib/upload-limits'

export const AUDIO_INVALID = 'AUDIO_INVALID'

interface IncomingFile {
  name?: string
  mimetype?: string
  size?: number
  data?: { length: number }
}

export const assertAudio: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== 'create' && operation !== 'update') return args
  const file = req.file as IncomingFile | undefined
  if (!file) return args
  const name = file.name ?? 'el sonido'
  const type = (file.mimetype ?? '').toLowerCase()
  if (!(ACCEPTED_AUDIO_TYPES as readonly string[]).includes(type)) {
    console.warn(`[audio] bad-type name=${name} type=${type}`)
    throw new APIError(`«${name}» no es MP3 ni WAV.`, 400, { code: AUDIO_INVALID, type }, true)
  }
  const size = Math.max(file.size ?? 0, file.data?.length ?? 0)
  if (size > MAX_AUDIO_BYTES) {
    console.warn(`[audio] too-large name=${name} size=${size}`)
    throw new APIError(
      `«${name}» pesa ${formatMB(size)} y el máximo es ${formatMB(MAX_AUDIO_BYTES)}.`,
      413,
      { code: AUDIO_INVALID, size, max: MAX_AUDIO_BYTES },
      true,
    )
  }
  return args
}
