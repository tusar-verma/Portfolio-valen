/**
 * pnpm seed [--env <archivo>] [--sin-demo] [--remoto]
 *
 * Un solo comando para cargar todo: los dibujos provisorios y el contenido de ejemplo
 * (`seedPlaceholders`, V-09), después la sala de demostración "Pruebas" (`seedDemo`, Fase 3) y al
 * final el museo 3D provisorio con todas las áreas (`seedMuseumGraph`, P5.T3).
 * Idempotente: se puede correr las veces que haga falta.
 *
 * - `--env <archivo>`: variables a usar en lugar de `.env` (p. ej. `.env.preview`).
 * - `--sin-demo`: solo los provisorios, sin la sala "Pruebas" (para producción).
 * - `--remoto`: obligatorio si `DATABASE_URL` no es local. Contra una base remota el script corre
 *   con `NODE_ENV=production`, así Payload **no** hace schema push sobre Neon (solo migraciones,
 *   CLAUDE.md): la base tiene que estar migrada antes (cada deploy de Vercel corre `migrate:prod`).
 */
import dotenv from 'dotenv'
import { getPayload } from 'payload'

import { seedDemo } from './seed-demo-lib'
import { seedMuseumGraph } from './seed-museum-lib'
import { databaseHost, formatReport, isLocalDatabase } from './seed-lib'
import { seedPlaceholders } from './seed-placeholders-lib'

const USAGE = 'Uso: pnpm seed [--env <archivo>] [--sin-demo] [--remoto]'

async function main(): Promise<number> {
  const args = process.argv.slice(2)
  const envIndex = args.indexOf('--env')
  const envFile = envIndex >= 0 ? args[envIndex + 1] : undefined
  const known = new Set(['--env', '--sin-demo', '--remoto'])
  const unknown = args.filter((a, i) => !known.has(a) && !(envIndex >= 0 && i === envIndex + 1))
  if (unknown.length > 0 || (envIndex >= 0 && !envFile)) {
    console.error(USAGE)
    return 1
  }

  const loaded = dotenv.config(envFile ? { path: envFile } : undefined)
  if (envFile && loaded.error) {
    console.error(`[seed] no se pudo leer ${envFile}`)
    return 1
  }

  const url = process.env.DATABASE_URL
  const local = isLocalDatabase(url)
  console.log(`[seed] base: ${databaseHost(url)} (${local ? 'local' : 'remota'})`)
  if (!local) {
    if (!args.includes('--remoto')) {
      console.error('[seed] la base no es local: repetir con --remoto si es la que querés cargar')
      return 1
    }
    // Sin esto Payload haría schema push sobre Neon (db-postgres solo lo saltea en producción).
    ;(process.env as Record<string, string>).NODE_ENV = 'production'
  }

  const { default: config } = await import('../../src/payload.config')
  const payload = await getPayload({ config })
  try {
    const report = await seedPlaceholders(payload)
    if (!args.includes('--sin-demo')) await seedDemo(payload, report)
    // al final: el museo 3D necesita todas las áreas ya creadas
    await seedMuseumGraph(payload, report)
    console.log(formatReport('seed', report))
    if (report.repaired.length > 0) console.log(`[seed] repaired: ${report.repaired.join(', ')}`)
    if (report.created.length > 0) console.log(`[seed] created: ${report.created.join(', ')}`)
    return 0
  } finally {
    await payload.destroy()
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err)
    process.exit(1)
  },
)
