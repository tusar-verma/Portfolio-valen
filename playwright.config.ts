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

// Los e2e públicos leen un "mundo" fijo (tests/helpers/world.ts) que se carga ANTES del build: las
// páginas prerenderizadas ya lo traen y los datos sembrados con la Local API (sin contexto de Next)
// no invalidan nada. Lo que CAMBIA datos compartidos (tema, vacíos, flujos en vivo) corre en
// proyectos "serie" que esperan a los demás y entre sí, para no pisar a los tests en paralelo.
const SERIAL = ['a11y', 'theme', 'empty', 'live'] as const
const serialFile = (name: string) => new RegExp(`/${name}[.]e2e[.]spec[.]ts$`)
const serialAny = new RegExp(`/(${SERIAL.join('|')})[.]e2e[.]spec[.]ts$`)

const desktop = { ...devices['Desktop Chrome'], channel: 'chromium' }

// Q-01: un proyecto de escritorio y uno de celular (el celular verifica el paneo D-02 y la columna D-03).
export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',
  use: { baseURL, trace: 'on-first-retry' },
  projects: [
    { name: 'desktop', use: desktop, testIgnore: [serialAny, /mobile[.]e2e/] },
    // Admin/edit mode is desktop-only (D-15); also avoids parallel seeding races.
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      testIgnore: [
        serialAny,
        /admin[.]e2e/,
        /desktop[.]e2e/,
        /(edit-[a-z-]+|draft|carousel)[.]e2e/,
      ],
    },
    // En serie: a11y (cambia el tema), tema, vacíos (apaga contenido) y flujos en vivo.
    ...SERIAL.map((name, i) => ({
      name: `serial-${name}`,
      use: desktop,
      testMatch: serialFile(name),
      dependencies: i === 0 ? ['desktop', 'mobile'] : [`serial-${SERIAL[i - 1]}`],
    })),
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        // Mundo de prueba → build de producción → start (mismo camino que Vercel). El `distDir`
        // aparte evita pisar el `.next` de un `pnpm dev` abierto. Sin reutilizar servidores: uno ya
        // corriendo usaría la base del `.env`, no la de pruebas.
        command: `pnpm exec tsx tests/helpers/seed-world-cli.ts && pnpm build && pnpm start --port ${PORT}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 600_000,
        env: {
          NEXT_DIST_DIR: '.next-e2e',
          NEXT_PUBLIC_SERVER_URL: baseURL,
        },
      },
})
