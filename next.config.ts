import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Los e2e compilan en otra carpeta para no pisar el `.next` de `pnpm dev` (playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Solo en `pnpm dev`: hosts extra que pueden pedir los recursos de desarrollo (HMR, chunks), p. ej.
  // la IP de la PC para probar desde el celular en la red local. Lista separada por comas, sin
  // esquema ni puerto (docs/setup/environment.md).
  allowedDevOrigins: (process.env.DEV_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean),
  // P2.T0: Cache Components + ISR de rutas din�micas (docs/adr/0003-cache-components.md).
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
