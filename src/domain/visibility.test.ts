import { describe, expect, it } from 'vitest'
import { isAreaVisible, isSeriesVisible, isWorkVisible, worksInPublishedSeries } from './visibility'
import type { AreaRef, ContentStatus, SeriesRef, WorkRef } from './types'

const area = (status: AreaRef['status']): AreaRef => ({ id: 1, status })
const work = (status: ContentStatus): WorkRef => ({ id: 10, area: 1, status })
const series = (id: number, status: ContentStatus, works: number[]): SeriesRef => ({
  id,
  status,
  works,
})

describe('visibility', () => {
  it('AC-dom-43 R-16: only an active area is visible', () => {
    expect(isAreaVisible(area('active'))).toBe(true)
    expect(isAreaVisible(area('disabled'))).toBe(false)
    expect(isAreaVisible(area('archived'))).toBe(false)
  })

  it('AC-dom-43 R-16: only a published series is visible', () => {
    expect(isSeriesVisible(series(1, 'published', []))).toBe(true)
    expect(isSeriesVisible(series(1, 'draft', []))).toBe(false)
    expect(isSeriesVisible(series(1, 'archived', []))).toBe(false)
  })

  it('AC-dom-40 R-16: draft or archived work is not visible', () => {
    const inSeries = [series(1, 'published', [10])]
    for (const status of ['draft', 'archived'] as const) {
      expect(
        isWorkVisible({ work: work(status), area: area('active'), seriesOfWork: inSeries }),
      ).toEqual({ visible: false, linkToArea: false })
    }
  })

  it('R-16: published work of an active area is visible with link to its area', () => {
    expect(
      isWorkVisible({ work: work('published'), area: area('active'), seriesOfWork: [] }),
    ).toEqual({ visible: true, linkToArea: true })
  })

  it('AC-dom-41 R-16: published work of a non-active area outside a published series is hidden', () => {
    const seriesOfWork = [series(1, 'draft', [10]), series(2, 'archived', [10])]
    for (const status of ['disabled', 'archived'] as const) {
      expect(isWorkVisible({ work: work('published'), area: area(status), seriesOfWork })).toEqual({
        visible: false,
        linkToArea: false,
      })
    }
  })

  it('AC-dom-42 R-17: work of disabled area is visible through a published series, without area link', () => {
    const seriesOfWork = [series(1, 'draft', [10]), series(2, 'published', [10])]
    expect(
      isWorkVisible({ work: work('published'), area: area('disabled'), seriesOfWork }),
    ).toEqual({ visible: true, linkToArea: false })
  })

  it('R-17: draft work stays hidden even inside a published series', () => {
    expect(
      isWorkVisible({
        work: work('draft'),
        area: area('disabled'),
        seriesOfWork: [series(2, 'published', [10])],
      }),
    ).toEqual({ visible: false, linkToArea: false })
  })

  it('R-17: worksInPublishedSeries returns unique ids from published series only', () => {
    expect(
      worksInPublishedSeries([
        series(1, 'published', [3, 1, 2]),
        series(2, 'draft', [9]),
        series(3, 'published', [2, 4]),
        series(4, 'archived', [8]),
      ]),
    ).toEqual([3, 1, 2, 4])
  })
})
