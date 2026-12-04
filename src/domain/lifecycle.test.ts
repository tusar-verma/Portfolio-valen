import { describe, expect, it } from 'vitest'
import { isDomainError } from './errors'
import {
  DEFAULT_AREA_STATUS,
  DEFAULT_CONTENT_STATUS,
  assertCanPublishWork,
  assertTitleConfirmation,
  planAreaChange,
  planHardDeleteArea,
  planHardDeleteWork,
  planWorkStatusChange,
  unplacedWorks,
} from './lifecycle'

const images = [{ media: 1, role: 'principal' as const }]

function catchError(fn: () => unknown) {
  try {
    fn()
  } catch (e) {
    if (isDomainError(e)) return e
    throw e
  }
  return null
}

describe('assertCanPublishWork', () => {
  it('AC-dom-20: rejects work without images', () => {
    expect(catchError(() => assertCanPublishWork({ images: [] }))?.code).toBe(
      'WORK_PUBLISH_NO_IMAGES',
    )
  })
  it('AC-dom-20: accepts work with images', () => {
    expect(() => assertCanPublishWork({ images })).not.toThrow()
  })
})

describe('planWorkStatusChange', () => {
  it('R-12: archiving deletes own shelf', () => {
    expect(planWorkStatusChange({ from: 'published', to: 'archived', images })).toEqual({
      deleteOwnShelf: true,
    })
    expect(planWorkStatusChange({ from: 'draft', to: 'archived', images: [] })).toEqual({
      deleteOwnShelf: true,
    })
  })
  it('R-12: restoring keeps work published without creating a shelf', () => {
    expect(planWorkStatusChange({ from: 'archived', to: 'published', images })).toEqual({
      deleteOwnShelf: false,
    })
  })
  it('R-11: publishing requires images', () => {
    expect(
      catchError(() => planWorkStatusChange({ from: 'draft', to: 'published', images: [] }))?.code,
    ).toBe('WORK_PUBLISH_NO_IMAGES')
    expect(planWorkStatusChange({ from: 'draft', to: 'published', images })).toEqual({
      deleteOwnShelf: false,
    })
  })
  it('R-11: same status is a no-op', () => {
    expect(planWorkStatusChange({ from: 'published', to: 'published', images: [] })).toEqual({
      deleteOwnShelf: false,
    })
    expect(planWorkStatusChange({ from: 'archived', to: 'archived', images: [] })).toEqual({
      deleteOwnShelf: false,
    })
  })
  it('R-11: published to draft is allowed', () => {
    expect(planWorkStatusChange({ from: 'published', to: 'draft', images })).toEqual({
      deleteOwnShelf: false,
    })
  })
})

describe('planAreaChange', () => {
  it('A-14: deletes own shelf when area changes', () => {
    expect(planAreaChange({ previousArea: 1, nextArea: 2, hasOwnShelf: true })).toEqual({
      deleteOwnShelf: true,
    })
  })
  it('A-14: keeps shelf when area is the same or there is none', () => {
    expect(planAreaChange({ previousArea: 1, nextArea: 1, hasOwnShelf: true })).toEqual({
      deleteOwnShelf: false,
    })
    expect(planAreaChange({ previousArea: 1, nextArea: 2, hasOwnShelf: false })).toEqual({
      deleteOwnShelf: false,
    })
  })
})

describe('planHardDeleteWork', () => {
  it('AC-dom-26: R-13 removes the work from series and deletes only orphaned media', () => {
    const plan = planHardDeleteWork({
      workId: 7,
      seriesContaining: [
        { id: 1, status: 'published', works: [3, 7, 8] },
        { id: 2, status: 'draft', works: [7] },
      ],
      workMedia: [10, 11],
      mediaUsedElsewhere: [11],
    })
    expect(plan).toEqual({
      seriesToUpdate: [
        { id: 1, works: [3, 8] },
        { id: 2, works: [] },
      ],
      mediaToDelete: [10],
    })
  })
})

describe('assertTitleConfirmation', () => {
  it('R-13: accepts the exact title ignoring surrounding spaces', () => {
    expect(() => assertTitleConfirmation('Mi Obra', '  Mi Obra ')).not.toThrow()
  })
  it('R-13: is case sensitive', () => {
    expect(catchError(() => assertTitleConfirmation('Mi Obra', 'mi obra'))?.code).toBe(
      'R-13_VIOLATION',
    )
  })
})

describe('planHardDeleteArea', () => {
  it('AC-dom-29: R-15 fails listing works of any status', () => {
    const err = catchError(() =>
      planHardDeleteArea({ areaId: 1, worksInArea: [4, 5], shelvesInArea: [9] }),
    )
    expect(err?.code).toBe('R-15_VIOLATION')
    expect(err?.details).toEqual({ areaId: 1, workIds: [4, 5] })
  })
  it('AC-dom-29: R-15 lists shelves to delete when empty of works', () => {
    expect(planHardDeleteArea({ areaId: 1, worksInArea: [], shelvesInArea: [9, 10] })).toEqual({
      shelvesToDelete: [9, 10],
    })
  })
})

describe('defaults', () => {
  it('AC-dom-28: F-10 areas are born disabled, content as draft', () => {
    expect(DEFAULT_AREA_STATUS).toBe('disabled')
    expect(DEFAULT_CONTENT_STATUS).toBe('draft')
  })
})

describe('unplacedWorks', () => {
  it('R-11: returns published works without own shelf', () => {
    expect(
      unplacedWorks({
        works: [
          { id: 1, area: 1, status: 'published' },
          { id: 2, area: 1, status: 'published' },
          { id: 3, area: 1, status: 'draft' },
          { id: 4, area: 1, status: 'archived' },
        ],
        shelvedWorkIds: [2],
      }),
    ).toEqual([1])
  })
})
