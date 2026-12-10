/**
 * Hook `beforeOperation` de `media`: el tope por archivo (decisión 15, A-50 "restringidas a tipo y
 * tamaño") también en el servidor, antes de que sharp procese nada.
 *
 * El multipart ya corta (`upload.limits.fileSize`, `abortOnLimit`) y la URL firmada de R2 lleva el
 * `Content-Length`, pero ni la Local API ni el `POST /api/media` de `clientUploads` pasan por ahí: en
 * ese último el tamaño lo declara el cliente y el original ya se bajó de R2 a un archivo temporal.
 * Por eso cuenta el mayor entre el declarado, los bytes en memoria y el archivo temporal (M3).
 */

import fs from 'node:fs/promises'

import { APIError, type CollectionBeforeOperationHook } from 'payload'

import { formatMB, MAX_UPLOAD_BYTES } from '@/lib/upload-limits'

export const MEDIA_TOO_LARGE = 'MEDIA_TOO_LARGE'

interface IncomingFile {
  name?: string
  size?: number
  data?: { length: number }
  tempFilePath?: string
}

async function fileBytes(file: IncomingFile): Promise<number> {
  let onDisk = 0
  if (file.tempFilePath) {
    try {
      onDisk = (await fs.stat(file.tempFilePath)).size
    } catch {
      onDisk = 0 // si no está, Payload falla después con su propio error
    }
  }
  return Math.max(file.size ?? 0, file.data?.length ?? 0, onDisk)
}

/** AC-flow-45: crear o reemplazar con un archivo de más de `MAX_UPLOAD_BYTES` → 413 en español. */
export const rejectOversizedUpload: CollectionBeforeOperationHook = async ({
  args,
  operation,
  req,
}) => {
  if (operation !== 'create' && operation !== 'update') return args
  const file = req.file as IncomingFile | undefined
  if (!file) return args
  const size = await fileBytes(file)
  if (size <= MAX_UPLOAD_BYTES) return args
  console.warn(`[media] too-large name=${file.name ?? ''} size=${size} max=${MAX_UPLOAD_BYTES}`)
  throw new APIError(
    `«${file.name ?? 'la foto'}» pesa ${formatMB(size)} y el máximo es ${formatMB(MAX_UPLOAD_BYTES)}. Achicala antes de subirla.`,
    413,
    { code: MEDIA_TOO_LARGE, size, max: MAX_UPLOAD_BYTES },
    true,
  )
}
