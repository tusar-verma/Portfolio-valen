import React from 'react'
import './styles.css'

export const metadata = {
  title: 'Museo',
  description: 'Portfolio artístico',
}

export default async function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{props.children}</body>
    </html>
  )
}
