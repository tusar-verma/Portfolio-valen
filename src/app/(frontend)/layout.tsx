/**
 * Layout de todas las páginas públicas (pages.md, theme.md).
 * - Tema: `getTheme()` (cacheado, etiqueta `theme`) → `data-theme` del preset o variables CSS en línea.
 * - Fuentes de la lista cerrada con `next/font` (se sirven desde el propio sitio).
 * - `MotionProvider` respeta "reducir movimiento" (D-05); `ViewTransitionBoundary`, el giro de puertas (D-06).
 * - Metadata base: título `%s · {site.title}` y descripción del sitio.
 * - Modo edición: `EditModeSlot` en su propio `<Suspense>` dibuja la barra "solo navegación" de las
 *   páginas que no se editan (edit-mode.md, decisión 7). Sin Draft Mode no dibuja nada.
 */

import type { Metadata, Viewport } from 'next'
import {
  Cormorant_Garamond,
  Fraunces,
  Inter,
  Lora,
  Playfair_Display,
  Source_Sans_3,
} from 'next/font/google'
import React, { Suspense } from 'react'

import { EditModeSlot } from '@/components/editor/EditModeSlot'
import { MotionProvider } from '@/components/museum/MotionProvider'
import { TiltController } from '@/components/museum/TiltController'
import { ViewTransitionBoundary } from '@/components/museum/ViewTransitionBoundary'
import { getSiteMeta } from '@/server/site-meta'
import { getTheme } from '@/server/theme'
import './styles.css'

const FALLBACK_TITLE = 'Museo'

// Plantilla de título `%s · {site.title}` y descripción desde `site.seo` (public-shared.md, Metadata).
export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteMeta()
  const title = site.title || FALLBACK_TITLE
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'),
    title: { default: title, template: `%s · ${title}` },
    description: site.description ?? undefined,
    // Imagen para redes del sitio; las obras la reemplazan con su `opengraph-image`.
    openGraph: {
      siteName: title,
      locale: 'es_AR',
      type: 'website',
      ...(site.image ? { images: [{ url: site.image.url }] } : {}),
    },
  }
}

// Lista cerrada de fuentes (theme.md). Se descargan en el build y se sirven desde el propio sitio.
// Solo se precargan las del preset por defecto; el navegador baja únicamente las que el tema usa.
const cormorant = Cormorant_Garamond({
  variable: '--font-cormorant',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  preload: true,
})
const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
  preload: true,
})
const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
})
const playfair = Playfair_Display({
  variable: '--font-playfair',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
})
const sourceSans = Source_Sans_3({
  variable: '--font-source-sans',
  subsets: ['latin'],
  display: 'swap',
  preload: false,
})
const lora = Lora({ variable: '--font-lora', subsets: ['latin'], display: 'swap', preload: false })

const fontClasses = [cormorant, inter, fraunces, playfair, sourceSans, lora]
  .map((f) => f.variable)
  .join(' ')

// La barra del navegador en el celular toma el color de la pared del tema.
export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme()
  return { themeColor: theme.themeColor }
}

export default async function RootLayout(props: { children: React.ReactNode }) {
  const theme = await getTheme()
  // Personalizado: las variables viajan inline (solo hex válidos y fuentes de la lista cerrada).
  const style = theme.vars
    ? ({ ...theme.vars, colorScheme: theme.colorScheme } as React.CSSProperties)
    : undefined
  return (
    <html lang="es" data-theme={theme.preset} className={fontClasses} style={style}>
      <body className="ctx-wall">
        <Suspense fallback={null}>
          <EditModeSlot />
        </Suspense>
        <MotionProvider>
          <ViewTransitionBoundary>{props.children}</ViewTransitionBoundary>
          <TiltController />
        </MotionProvider>
      </body>
    </html>
  )
}
