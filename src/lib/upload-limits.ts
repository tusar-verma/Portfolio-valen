/**
 * Tipos y pesos de las subidas (A-23, A-23', A-50; decisión 15 de `docs/specs/content-flows.md`).
 *
 * Módulo sin imports: lo usan la colección `media` (tipos aceptados), `payload.config.ts`
 * (`upload.limits.fileSize`: la URL firmada de R2 y el multipart lo exigen) y el cliente
 * (`lib/upload.ts`: avisa y bloquea antes de subir).
 */

const MB = 1024 * 1024

/** Solo raster (sin SVG: puede llevar `<script>`). Es `Media.upload.mimeTypes`. */
export const ACCEPTED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const

/** §13: se guardan los originales, con aviso por encima de 25 MB (no bloquea). */
export const PHOTO_WARN_BYTES = 25 * MB

/** A-23: las animaciones no se redimensionan; aviso por encima de 3 MB (no bloquea). */
export const ANIMATED_WARN_BYTES = 3 * MB

/** Decisión 15: tope duro por archivo (margen de memoria de sharp en Vercel; S-1 probó 28 MB). */
export const MAX_UPLOAD_BYTES = 60 * MB

/** `62914560` → `"60 MB"` (es-AR, un decimal como mucho): para los mensajes de peso. */
export const formatMB = (bytes: number): string =>
  `${(bytes / MB).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`

/** Sonidos del bichito (`audio`, mascot.md, D-11): MP3 y WAV. */
export const ACCEPTED_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
] as const

/** mascot.md: un sonido corto pesa poco; tope duro de 2 MB. */
export const MAX_AUDIO_BYTES = 2 * MB
