/**
 * pnpm trace [--strict] [--id R-03]
 * Prints which spec and test files reference each ID from docs/design.md.
 * --strict exits 1 if an R-xx has no test or an F-xx has no spec
 * (turned on in CI at the end of Phase 1, P1.T9).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { buildTrace, definedIds, strictGaps } from './trace-lib'

const root = process.cwd()
const args = process.argv.slice(2)
const strict = args.includes('--strict')
const only = args.includes('--id') ? args[args.indexOf('--id') + 1] : undefined

function walk(dir: string, accept: (f: string) => boolean, out: Record<string, string> = {}) {
  let entries: string[] = []
  try {
    entries = readdirSync(dir)
  } catch {
    return out
  }
  for (const name of entries) {
    if (name === 'node_modules' || name.startsWith('.')) continue
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full, accept, out)
    else if (accept(full)) {
      out[path.relative(root, full).split(path.sep).join('/')] = readFileSync(full, 'utf8')
    }
  }
  return out
}

const design = readFileSync(path.join(root, 'docs/design.md'), 'utf8')
const specs = walk(
  path.join(root, 'docs/specs'),
  (f) => f.endsWith('.md') && !f.includes('_TEMPLATE'),
)
const tests = {
  ...walk(path.join(root, 'src'), (f) => /\.test\.tsx?$/.test(f)),
  ...walk(path.join(root, 'tests'), (f) => /\.spec\.ts$/.test(f)),
}

const rows = buildTrace(definedIds(design), specs, tests).filter((r) => !only || r.id === only)
for (const r of rows) {
  const s = r.specs.length ? r.specs.join(', ') : '—'
  const t = r.tests.length ? r.tests.join(', ') : '—'
  console.log(`${r.id.padEnd(5)} specs: ${s}\n      tests: ${t}`)
}

const gaps = strictGaps(rows)
console.log(`\n[trace] ids=${rows.length} gaps=${gaps.length}`)
if (strict && gaps.length) {
  console.error(gaps.map((g) => `  - ${g}`).join('\n'))
  process.exit(1)
}
