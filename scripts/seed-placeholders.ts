/**
 * pnpm seed:placeholders
 *
 * Carga los dibujos provisorios (V-09) y el contenido de ejemplo. Idempotente (AC-cm-09).
 * Apunta a la base y al bucket que digan .env: con S3_* cargadas sube a R2 (bucket de desarrollo).
 */
import dotenv from 'dotenv'
import { getPayload } from 'payload'

import { formatReport } from './seed-lib'
import { seedPlaceholders } from './seed-placeholders-lib'

dotenv.config()

async function main() {
  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })
  try {
    const report = await seedPlaceholders(payload)
    console.log(formatReport('seed', report))
    if (report.repaired.length > 0) console.log(`[seed] repaired: ${report.repaired.join(', ')}`)
    if (report.created.length > 0) console.log(`[seed] created: ${report.created.join(', ')}`)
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
