import { describe, expect, it } from 'vitest'

import { hideArchivedByDefault, whereMentions } from './admin-filters'

const run = (query?: Record<string, unknown>) =>
  hideArchivedByDefault({
    req: { query } as never,
    limit: 10,
    page: 1,
    sort: '',
  })

describe('hideArchivedByDefault', () => {
  it('AC-cm-12: R-14 without filters it hides archived areas', async () => {
    expect(await run({})).toEqual({ status: { not_equals: 'archived' } })
    expect(await run(undefined)).toEqual({ status: { not_equals: 'archived' } })
  })

  it('AC-cm-12: R-14 a search or a filter on another field still hides archived areas', async () => {
    expect(await run({ search: 'sala', where: { name: { equals: 'x' } } })).toEqual({
      status: { not_equals: 'archived' },
    })
  })

  it('AC-cm-12: R-14 filtering by status (flat or nested in and/or) lifts the base filter', async () => {
    expect(await run({ where: { status: { equals: 'archived' } } })).toBeNull()
    expect(await run({ where: { or: [{ and: [{ status: { equals: 'archived' } }] }] } })).toBeNull()
  })

  it('AC-cm-12: R-14 whereMentions ignores primitives and null', () => {
    expect(whereMentions(null, 'status')).toBe(false)
    expect(whereMentions('status', 'status')).toBe(false)
    expect(whereMentions([null, { a: 1 }], 'status')).toBe(false)
  })
})
