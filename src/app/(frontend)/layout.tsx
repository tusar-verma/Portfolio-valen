import type { Viewport } from 'next'
import {
  Cormorant_Garamond,
  Fraunces,
  Inter,
  Lora,
  Playfair_Display,
  Source_Sans_3,
} from 'next/font/google'
import React from 'react'

import { getTheme } from '@/server/theme'
import './styles.css'

export const metadata = {
  title: 'Museo',
  description: 'Portfolio artístico',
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
      <body className="ctx-wall">{props.children}</body>
    </html>
  )
}
