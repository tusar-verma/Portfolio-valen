/**
 * Traceability (Q-03, Q-05): links every ID defined in docs/design.md
 * (D-, A-, V-, R-, F-, Q-) to the specs and tests that reference it.
 * Pure functions here; file IO lives in scripts/trace.ts.
 */
export const ID_PATTERN = /\b([ADFQRV])-(\d{2})'?/g

export type IdKind = 'A' | 'D' | 'F' | 'Q' | 'R' | 'V'

/** IDs *defined* in the design doc: bold (`**R-03**`) or first table cell (`| A-01' |`). */
export function definedIds(design: string): string[] {
  const ids = new Set<string>()
  const defRe = /(?:\*\*|^\|\s*\**)([ADFQRV]-\d{2})'?/gm
  for (const m of design.matchAll(defRe)) ids.add(m[1])
  return [...ids].sort(compareIds)
}

/** IDs *referenced* anywhere in a text (spec, test, code comment). */
export function referencedIds(text: string): Set<string> {
  const ids = new Set<string>()
  for (const m of text.matchAll(ID_PATTERN)) ids.add(`${m[1]}-${m[2]}`)
  return ids
}

export function compareIds(a: string, b: string): number {
  return a[0] === b[0] ? Number(a.slice(2)) - Number(b.slice(2)) : a.localeCompare(b)
}

export interface TraceRow {
  id: string
  specs: string[]
  tests: string[]
}

export function buildTrace(
  ids: string[],
  specs: Record<string, string>,
  tests: Record<string, string>,
): TraceRow[] {
  const index = (files: Record<string, string>) =>
    Object.entries(files).map(([file, text]) => [file, referencedIds(text)] as const)
  const specIdx = index(specs)
  const testIdx = index(tests)
  return ids.map((id) => ({
    id,
    specs: specIdx.filter(([, s]) => s.has(id)).map(([f]) => f),
    tests: testIdx.filter(([, s]) => s.has(id)).map(([f]) => f),
  }))
}

/** Gaps that fail `pnpm trace --strict`: business rules without tests, flows without specs. */
export function strictGaps(rows: TraceRow[]): string[] {
  return rows
    .filter(
      (r) =>
        (r.id.startsWith('R-') && r.tests.length === 0) ||
        (r.id.startsWith('F-') && r.specs.length === 0),
    )
    .map((r) => (r.id.startsWith('R-') ? `${r.id}: no test` : `${r.id}: no spec`))
}
