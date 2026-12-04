import { describe, expect, it } from 'vitest'
import { buildTrace, definedIds, referencedIds, strictGaps } from './trace-lib'

const design = `
- **D-01 (usuario).** Escenas…
| **R-03** | Un estante de obra… | usuario |
| A-01' | Next 16 |
Texto que menciona R-99 sin definirla.
`

describe('trace', () => {
  it('collects only defined IDs, normalizing primes', () => {
    expect(definedIds(design)).toEqual(['A-01', 'D-01', 'R-03'])
  })

  it('collects referenced IDs from code and test names', () => {
    expect([...referencedIds("it('R-03: rejects…') // A-01' and F-12")]).toEqual([
      'R-03',
      'A-01',
      'F-12',
    ])
  })

  it('maps IDs to specs/tests and reports strict gaps', () => {
    const rows = buildTrace(
      ['R-03', 'R-04', 'F-01'],
      { 'docs/specs/a.md': 'AC-1 (R-03, F-01)' },
      { 'src/domain/shelves.test.ts': "it('R-03: …')" },
    )
    expect(rows[0]).toEqual({
      id: 'R-03',
      specs: ['docs/specs/a.md'],
      tests: ['src/domain/shelves.test.ts'],
    })
    expect(strictGaps(rows)).toEqual(['R-04: no test'])
  })
})
