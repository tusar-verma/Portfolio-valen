/**
 * `tsx tests/helpers/seed-world-cli.ts`: carga el mundo de los e2e en la base de pruebas. Lo corre el
 * `webServer` de Playwright antes del build (las páginas prerenderizadas ya traen el contenido).
 */

import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { seedWorld } from './world'

async function main() {
  const payload = await getPayload({ config })
  try {
    await seedWorld(payload)
    console.log('[e2e-world] listo')
  } finally {
    await payload.destroy()
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err)
    process.exit(1)
  },
)
