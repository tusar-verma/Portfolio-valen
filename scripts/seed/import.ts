/**
 * pnpm seed:import <carpeta> [--dry-run]
 *
 * Carga masiva (A-24): `<carpeta>/<area>/<obra>/*.jpg` + `obra.yml`. Ver scripts/seed/import-lib.ts.
 * Un yml inválido se informa (archivo + campo) y se sigue con el resto; al final sale con código 1.
 * Apunta a la base y al bucket que digan .env.
 */
import dotenv from 'dotenv'
import { getPayload } from 'payload'

import { formatIssue, importDir } from './import-lib'

dotenv.config()

async function main(): Promise<number> {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const dirs = args.filter((a) => !a.startsWith('--'))
  if (dirs.length !== 1 || args.some((a) => a.startsWith('--') && a !== '--dry-run')) {
    console.error('Uso: pnpm seed:import <carpeta> [--dry-run]')
    return 1
  }

  const { default: config } = await import('../../src/payload.config')
  const payload = await getPayload({ config })
  try {
    const r = await importDir(payload, dirs[0]!, { dryRun, log: console.log })
    console.log(
      `[import] ${dryRun ? 'dry-run ' : ''}created=${r.created} skipped=${r.skipped} errors=${r.issues.length}`,
    )
    for (const i of r.issues) console.error(`[import] error ${formatIssue(i)}`)
    return r.issues.length > 0 ? 1 : 0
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
