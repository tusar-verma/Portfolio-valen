/**
 * AC-pub-18 / D-05: cuadro fijo (`poster`) de los medios animados, para `prefers-reduced-motion`.
 *
 * Mecanismo: Payload 3.x no puede dar el primer cuadro por tamaño (`animated` es global al archivo,
 * no por `imageSizes`). Por eso `Media.upload.imageSizes` declara un tamaño `poster` que Payload nunca
 * genera (ver `POSTER_PLACEHOLDER_SIZE`) solo para crear sus columnas y heredar el ciclo de vida del
 * archivo (url, borrado, subida a R2). Este hook de `beforeChange` lo llena a mano con sharp.
 */

import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import type { CollectionBeforeChangeHook } from 'payload'

export const POSTER_SIZE_NAME = 'poster'
/** El poster nunca es más ancho que `detail`. */
export const POSTER_MAX_WIDTH = 1600

/**
 * Tamaño "de relleno": más grande que cualquier original práctico y sin `withoutEnlargement`, así
 * que Payload lo omite (`getImageResizeAction` → 'omit') y deja `sizes.poster` vacío. Solo existe
 * para que el campo exista en el esquema.
 */
export const POSTER_PLACEHOLDER_SIZE = { width: 100_000, height: 100_000 }

/** APNG: un PNG con un chunk `acTL` antes de los datos de imagen (`IDAT`). */
export function isApng(buffer: Buffer): boolean {
  const PNG_SIGNATURE = '89504e470d0a1a0a'
  if (buffer.length < 8 || buffer.subarray(0, 8).toString('hex') !== PNG_SIGNATURE) return false
  let offset = 8
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    if (type === 'acTL') return true
    if (type === 'IDAT') return false
    offset += 12 + length
  }
  return false
}

export interface PosterFile {
  data: Buffer
  width: number
  height: number
  size: number
}

/** Primer cuadro en WebP (con transparencia) si la imagen es animada; `null` si es estática. */
export async function firstFramePoster(source: Buffer): Promise<PosterFile | null> {
  const meta = await sharp(source, { animated: true }).metadata()
  const animated = (meta.pages ?? 1) > 1 || isApng(source)
  if (!animated) return null
  // Sin `animated`, sharp lee solo el primer cuadro (en APNG, la imagen por defecto).
  const { data, info } = await sharp(source)
    .rotate()
    .resize({ width: POSTER_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, size: info.size }
}

const CANDIDATES = new Set(['image/gif', 'image/webp', 'image/png'])

/**
 * AC-pub-18: al subir (o reemplazar) un animado, escribe `sizes.poster`. Sin archivo nuevo no hace
 * nada. Con disco local escribe el archivo; con R2 lo deja en `req.payloadUploadSizes` y el plugin de
 * almacenamiento lo sube junto a los demás tamaños. Un fallo no impide la subida (solo no hay poster).
 */
export const generatePoster: CollectionBeforeChangeHook = async ({ collection, data, req }) => {
  const file = req.file
  if (!file || !data?.filename || !CANDIDATES.has(String(data.mimeType))) return data

  try {
    const source = file.tempFilePath ? await fs.readFile(file.tempFilePath) : file.data
    if (!source?.length) return data
    const poster = await firstFramePoster(source)
    if (!poster) return data

    const filename = `${path.parse(String(data.filename)).name}-${POSTER_SIZE_NAME}.webp`
    if (!collection.upload.disableLocalStorage) {
      await fs.mkdir(collection.upload.staticDir as string, { recursive: true })
      await fs.writeFile(path.join(collection.upload.staticDir as string, filename), poster.data)
    }
    req.payloadUploadSizes = { ...req.payloadUploadSizes, [POSTER_SIZE_NAME]: poster.data }
    data.sizes = {
      ...data.sizes,
      [POSTER_SIZE_NAME]: {
        filename,
        mimeType: 'image/webp',
        filesize: poster.size,
        width: poster.width,
        height: poster.height,
      },
    }
    console.info(`[generatePoster] media=${data.filename} poster=${filename}`)
  } catch (err) {
    console.error(`[generatePoster] failed media=${data.filename} reason=${(err as Error).message}`)
  }
  return data
}
