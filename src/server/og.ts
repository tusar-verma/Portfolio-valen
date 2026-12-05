/**
 * Composición de la imagen para redes (AC-pub-16): JPEG 1200×630, obra contenida (sin recortar) sobre
 * el color de pared. Recibe `sharp` por parámetro para poder probarse sin Next.
 */

import type { default as Sharp } from 'sharp'

import { colorSchemeFor } from '@/domain/theme'

export const OG_SIZE = { width: 1200, height: 630 } as const

/** Margen alrededor de la obra, en px. */
const MARGIN = 40

function escapeXml(text: string): string {
  return text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

export async function composeOgJpeg(
  sharp: typeof Sharp,
  input: { wall: string; art: Buffer | null; title: string },
): Promise<Uint8Array> {
  const { width, height } = OG_SIZE
  const base = sharp({ create: { width, height, channels: 3, background: input.wall } })
  if (input.art) {
    // `fit: 'inside'` = contenida: la obra entera, sin recortar; sharp lee solo el primer cuadro
    const art = await sharp(input.art)
      .rotate()
      .resize(width - MARGIN * 2, height - MARGIN * 2, { fit: 'inside' })
      .toBuffer()
    return base
      .composite([{ input: art, gravity: 'center' }])
      .jpeg({ quality: 88 })
      .toBuffer()
  }
  // Sin imagen: tarjeta con el título, con tinta clara u oscura según la pared
  const ink = colorSchemeFor(input.wall) === 'dark' ? '#ffffff' : '#000000'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle" font-family="serif" font-size="64" fill="${ink}">${escapeXml(input.title)}</text></svg>`
  return base
    .composite([{ input: Buffer.from(svg) }])
    .jpeg({ quality: 88 })
    .toBuffer()
}
