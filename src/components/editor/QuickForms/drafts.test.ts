import { describe, expect, it } from 'vitest'

import {
  BAD_YEAR,
  emptyWorkDraft,
  firstAspect,
  parseYear,
  toNewWork,
  toSeriesWorks,
  workBlockers,
  worksBlockers,
  type PhotoItem,
} from './drafts'

const done = (id: number, width = 1200, height = 900): PhotoItem => ({
  key: `p${id}`,
  name: `${id}.jpg`,
  status: 'done',
  loaded: 1,
  total: 1,
  media: { id, thumbUrl: null, width, height },
})

describe('quick form drafts (F-01, F-02, A-25)', () => {
  it('AC-flow-28: blockers for title, uploaded photo, uploads in progress and year', () => {
    expect(workBlockers(emptyWorkDraft())).toEqual(['Falta el título.', 'Falta al menos una foto.'])
    const uploading = { ...done(1), status: 'uploading' as const, media: undefined }
    expect(workBlockers({ ...emptyWorkDraft(), title: 'A', photos: [done(2), uploading] })).toEqual(
      ['Esperá a que terminen de subir las fotos.'],
    )
    expect(
      workBlockers({ ...emptyWorkDraft(), title: 'A', photos: [done(2)], year: '19x' }),
    ).toEqual([BAD_YEAR])
    expect(parseYear(' ')).toBeNull()
    expect(parseYear('1990')).toBe(1990)
    expect(parseYear('12345')).toBeUndefined()
  })

  it('toNewWork leaves out what is empty (decision 4 / 5)', () => {
    expect(toNewWork({ ...emptyWorkDraft(), title: ' A ', photos: [done(3), done(4)] })).toEqual({
      title: 'A',
      images: [3, 4],
    })
    expect(toNewWork({ ...emptyWorkDraft(), title: 'A', circa: true }).date).toEqual({
      year: null,
      circa: true,
    })
  })

  it('D-18: firstAspect is the ratio of the first uploaded photo', () => {
    expect(firstAspect([done(1, 3000, 1000)])).toBe(3)
    expect(firstAspect([])).toBeNull()
  })

  it('R-07 / R-08: series works keep the list order; new works need title and photo', () => {
    const works = [
      { key: 'a', kind: 'existing' as const, id: 7, title: 'X', status: 'draft' as const },
      { key: 'b', kind: 'new' as const, title: ' Nueva ', areaId: 2, photos: [done(9)] },
    ]
    expect(toSeriesWorks(works)).toEqual([
      { id: 7 },
      { new: { title: 'Nueva', images: [9], areaId: 2 } },
    ])
    expect(worksBlockers(works, true)).toEqual([])
    expect(worksBlockers([], true)).toEqual(['Falta al menos una obra.'])
    expect(worksBlockers([], false)).toEqual([])
    expect(
      worksBlockers([{ key: 'c', kind: 'new', title: '', areaId: 1, photos: [] }], true),
    ).toEqual(['Falta el título de una obra nueva.', 'Falta al menos una foto en una obra nueva.'])
  })
})
