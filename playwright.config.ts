import { defineConfig, devices } from '@playwright/test'
import dotenv from 'dotenv'
import { readFileSync } from 'node:fs'

// Los e2e usan SIEMPRE la base de pruebas (`test.env`), nunca la del `.env`.
// - Local: `test.env` pisa lo que haya en el entorno (incluido el `.env` que carga Next).
// - CI: las variables del workflow (DATABASE_URL en :5432) ya están definidas y mandan;
//   `test.env` solo completa las que faltan (PAYLOAD_SECRET, S3_* vacías…).
// NODE_OPTIONS se excluye: `pnpm test:e2e` lo usa para cargar tsx en los workers.
const { NODE_OPTIONS: _nodeOptions, ...testEnv } = dotenv.parse(readFileSync('test.env'))
for (const [key, value] of Object.entries(testEnv)) {
  if (!process.env.CI || process.env[key] === undefined) process.env[key] = value
}

// E2E_PORT permite correr los e2e con otro `pnpm dev` ocupando el :3000.
const PORT = Number(process.env.E2E_PORT ?? 3000)
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`

// Q-01: one desktop and one mobile project (mobile checks D-02 pan / D-03 one column).
export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chromium' } },
    // Admin/edit mode is desktop-only (D-15); also avoids parallel seeding races.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testIgnore: /(admin|cache-spike)\.e2e/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        // Build de producción en CI y en local (mismo camino que Vercel). El `distDir` aparte
        // evita pisar el `.next` de un `pnpm dev` abierto. Sin reutilizar servidores: uno ya
        // corriendo usaría la base del `.env`, no la de pruebas.
        command: `pnpm build && pnpm start --port ${PORT}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 600_000,
        env: {
          NEXT_DIST_DIR: '.next-e2e',
          NEXT_PUBLIC_SERVER_URL: baseURL,
        },
      },
})
