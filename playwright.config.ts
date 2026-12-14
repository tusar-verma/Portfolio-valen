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
// no invalidan nada. Lo que CAMBIA datos compartidos (tema, vacíos, flujos en vivo, contenido)
// corre en proyectos "serie" que esperan a los demás y entre sí, para no pisar a los tests en
// paralelo. `flow` (P4.T6): las acciones de contenido crean salas ACTIVAS e invalidan el hall
// (sus puertas, que `hall`/`visibility` cuentan) y archivar con depósito cambia `/deposito` (que
// cuenta `storage`). Todos los `flow-*`: también uno en una sala deshabilitada invalida el hall.
// `plan` (P5.T6): el editor de plano guarda el museo entero (lo que leen hall/museum-3d/visitor).
const SERIAL = ['a11y', 'theme', 'empty', 'live', 'flow', 'plan', 'entrance'] as const
const SERIAL_FILES: Record<(typeof SERIAL)[number], string> = {
  a11y: 'a11y',
  theme: 'theme',
  empty: 'empty',
  live: 'live',
  flow: 'flow-[a-z0-9-]+',
  plan: 'plan-editor',
  entrance: 'entrance-editor',
}
const serialFile = (name: (typeof SERIAL)[number]) =>
  new RegExp(`/${SERIAL_FILES[name]}[.]e2e[.]spec[.]ts$`)
const serialAny = new RegExp(`/(?:${Object.values(SERIAL_FILES).join('|')})[.]e2e[.]spec[.]ts$`)

const desktop = { ...devices['Desktop Chrome'], channel: 'chromium' }

// Q-01: un proyecto de escritorio y uno de celular (el celular verifica el paneo D-02 y la columna D-03).
export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // CI: 2 workers (el runner tiene 4 núcleos). Los proyectos `serial-*` siguen en serie por sus
  // dependencias; `desktop` y `mobile` se reparten, igual que en local.
  workers: process.env.CI ? 2 : undefined,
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
        /(edit-[a-z-]+|flow-[a-z0-9-]+|draft|carousel)[.]e2e/,
      ],
    },
    // En serie: a11y (cambia el tema), tema, vacíos (apaga contenido), flujos en vivo y los flujos
    // de contenido del editor (P4.T6).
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
          // museum-view.md: `?prueba` (window.__museum, animaciones instantáneas) en el build de prueba
          MUSEUM_TEST_MODE: '1',
          NEXT_PUBLIC_SERVER_URL: baseURL,
        },
      },
})
