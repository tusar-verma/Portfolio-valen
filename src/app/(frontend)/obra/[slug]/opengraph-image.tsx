/**
 * Imagen para redes de una obra (AC-pub-16): JPEG de 1200×630 con la obra ENTERA (contenida, sin
 * recortar) sobre el color de pared del tema. Si es animada, sharp toma el primer cuadro. Sin imagen:
 * tarjeta con el título. Cacheada con las etiquetas de la obra (cambiar la obra la regenera).
 */

import config from '@payload-config'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

import { OG_SIZE, composeOgJpeg } from '@/server/og'
import { loadWork } from '@/server/queries/work'
import { getTheme } from '@/server/theme'
import { visibleWorkSlugs } from '@/server/work-slugs'

export const size = OG_SIZE
export const contentType = 'image/jpeg'
export const alt = 'Obra del museo'

export async function generateStaticParams() {
  const slugs = await visibleWorkSlugs()
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: '__vacio__' }]
}

/** Lee el archivo de un medio: del disco si la URL es la de Payload local, si no por HTTP (R2). */
async function readMedia(url: string): Promise<Buffer> {
  const local = /^\/api\/media\/file\/(.+)$/.exec(url)
  if (local) {
    const dir = process.env.MEDIA_DIR || 'media'
    return readFile(path.resolve(dir, path.basename(decodeURIComponent(local[1]))))
  }
  const absolute = new URL(url, process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000')
  const res = await fetch(absolute)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

async function renderOg(slug: string, wall: string): Promise<Uint8Array | null> {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadWork(payload, { slug })
  cacheTag(...tags, 'theme')
  if (!data) return null
  const media = data.images[0]?.media
  const source = media?.sizes.detail?.url ?? media?.sizes.shelf?.url ?? media?.url ?? null
  let art: Buffer | null = null
  if (source) {
    try {
      art = await readMedia(source)
    } catch (error) {
      console.error(
        `[og] read failed work=${slug} error=${error instanceof Error ? error.message : error}`,
      )
    }
  }
  try {
    return await composeOgJpeg(sharp, { wall, art, title: data.title })
  } catch (error) {
    console.error(
      `[og] compose failed work=${slug} error=${error instanceof Error ? error.message : error}`,
    )
    return null
  }
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const theme = await getTheme()
  const jpeg = await renderOg(slug, theme.colors.wall)
  if (!jpeg) return new Response('Not found', { status: 404 })
  return new Response(Buffer.from(jpeg), {
    headers: { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=3600' },
  })
}
