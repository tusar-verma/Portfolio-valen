import { beforeEach, describe, expect, it, vi } from 'vitest'

const revalidateTags = vi.fn()
vi.mock('@/server/revalidate', () => ({
  revalidateTags: (...a: unknown[]) => revalidateTags(...a),
}))

import { revalidateAfterChange, revalidateAfterDelete, revalidateGlobal } from './revalidate'

const req = { context: {} }
beforeEach(() => revalidateTags.mockReset())

describe('revalidate hooks', () => {
  it('A-15: afterChange sends the tags for the change and returns doc', () => {
    const doc = { id: 1, area: 2 }
    const out = (revalidateAfterChange('works') as unknown as (a: unknown) => unknown)({
      doc,
      previousDoc: { id: 1, area: 3 },
      req,
    })
    expect(out).toBe(doc)
    expect(revalidateTags).toHaveBeenCalledWith(
      ['work:1', 'works', 'storage', 'area:2', 'area:3'],
      req,
    )
  })
  it('A-15: afterDelete treats the deleted doc as previous', () => {
    const doc = { id: 4 }
    const out = (revalidateAfterDelete('series') as unknown as (a: unknown) => unknown)({
      doc,
      req,
    })
    expect(out).toBe(doc)
    expect(revalidateTags).toHaveBeenCalledWith(['series:4', 'series-list'], req)
  })
  it('A-15: global hook sends the global name', () => {
    const doc = { x: 1 }
    const out = (revalidateGlobal('hall') as unknown as (a: unknown) => unknown)({ doc, req })
    expect(out).toBe(doc)
    expect(revalidateTags).toHaveBeenCalledWith(['hall'], req)
  })
})
