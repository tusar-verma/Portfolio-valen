/**
 * Entradas de las acciones de contenido (spec `content-flows.md`, "Contrato común"; AC-flow-02).
 * Forma estricta con zod, antes de tocar la base.
 */

import { describe, expect, it } from 'vitest'

import { ActionError } from '@/server/errors'

import {
  parseArchiveWorkInput,
  parseCreateSeriesAtInput,
  parseCreateWorkAtInput,
  parseListUnplacedInput,
  parseLoadPlacementTargetInput,
  parseLoadRoomEditStateInput,
  parsePlaceSeriesInput,
  parsePlaceWorkInput,
  parseRestoreWorkInput,
  parseSearchWorksInput,
  parseUpdateSeriesWorksInput,
} from './input'

const room = { areaId: 7, expectedVersion: 3 }
const grid = { x: 0, y: 0, w: 6, h: 4 }
const work = { title: 'Obra', images: [1, 2] }

function codeOf(fn: () => unknown) {
  try {
    fn()
  } catch (error) {
    return error instanceof ActionError ? error.code : 'other'
  }
  return null
}

const invalid = (fn: () => unknown) => expect(codeOf(fn)).toBe('INVALID_INPUT')

describe('content inputs (AC-flow-02)', () => {
  it('AC-flow-02: a valid createWorkAt input is returned typed and trimmed', () => {
    expect(
      parseCreateWorkAtInput({
        room,
        grid,
        work: {
          ...work,
          title: '  Obra  ',
          date: { year: 1990, circa: false },
          technique: ' Óleo ',
          shortDescription: 'Corta',
          draft: true,
        },
      }),
    ).toEqual({
      room,
      grid,
      work: {
        title: 'Obra',
        images: [1, 2],
        date: { year: 1990, circa: false },
        technique: 'Óleo',
        shortDescription: 'Corta',
        draft: true,
      },
    })
  })

  it('AC-flow-02: extra keys anywhere are INVALID_INPUT (strict)', () => {
    invalid(() => parseCreateWorkAtInput({ room, grid, work, kind: 'work' }))
    invalid(() => parseCreateWorkAtInput({ room: { ...room, slug: 'x' }, grid, work }))
    invalid(() => parseCreateWorkAtInput({ room, grid: { ...grid, z: 1 }, work }))
    invalid(() => parseCreateWorkAtInput({ room, grid, work: { ...work, status: 'archived' } }))
    invalid(() => parseCreateWorkAtInput({ room, grid, work: { ...work, area: 3 } }))
  })

  it('AC-flow-02: non-integer ids, negative grid and missing parts are INVALID_INPUT', () => {
    invalid(() => parseCreateWorkAtInput({ room: { areaId: 1.5, expectedVersion: 0 }, grid, work }))
    invalid(() => parseCreateWorkAtInput({ room: { areaId: 0, expectedVersion: 0 }, grid, work }))
    invalid(() => parseCreateWorkAtInput({ room: { areaId: 1, expectedVersion: -1 }, grid, work }))
    invalid(() => parseCreateWorkAtInput({ room, grid: { ...grid, x: -1 }, work }))
    invalid(() => parseCreateWorkAtInput({ room, grid: { ...grid, w: 0 }, work }))
    invalid(() => parseCreateWorkAtInput({ room, work }))
    invalid(() => parseCreateWorkAtInput(null))
    invalid(() => parsePlaceWorkInput({ room, grid, workId: '3' }))
  })

  it('AC-flow-02: empty or > 200 title, empty or > 20 images, repeated images and year out of range are INVALID_INPUT', () => {
    invalid(() => parseCreateWorkAtInput({ room, grid, work: { ...work, title: '   ' } }))
    invalid(() => parseCreateWorkAtInput({ room, grid, work: { ...work, title: 'x'.repeat(201) } }))
    invalid(() => parseCreateWorkAtInput({ room, grid, work: { ...work, images: [] } }))
    invalid(() =>
      parseCreateWorkAtInput({
        room,
        grid,
        work: { ...work, images: Array.from({ length: 21 }, (_, i) => i + 1) },
      }),
    )
    invalid(() => parseCreateWorkAtInput({ room, grid, work: { ...work, images: [1, 1] } }))
    invalid(() =>
      parseCreateWorkAtInput({
        room,
        grid,
        work: { ...work, date: { year: 10000, circa: false } },
      }),
    )
    invalid(() =>
      parseCreateWorkAtInput({ room, grid, work: { ...work, shortDescription: 'x'.repeat(1001) } }),
    )
    expect(
      parseCreateWorkAtInput({ room, grid, work: { ...work, date: { year: null, circa: true } } })
        .work.date,
    ).toEqual({ year: null, circa: true })
  })

  it('AC-flow-02: the error carries details.issues with the path and a Spanish message', () => {
    try {
      parseCreateWorkAtInput({ room, grid, work: { ...work, title: '' } })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(ActionError)
      const e = error as ActionError
      expect(e.message).toMatch(/no son válidos.*work\.title/)
      expect(e.details.issues).toEqual([expect.objectContaining({ path: 'work.title' })])
    }
  })

  it('AC-flow-02: a series needs at least one work; works are { id } or { new } (with areaId); no repeated ids', () => {
    const series = (works: unknown[]) => ({ room, grid, series: { title: 'S', works } })
    invalid(() => parseCreateSeriesAtInput(series([])))
    invalid(() => parseCreateSeriesAtInput(series([{ id: 1 }, { id: 1 }])))
    invalid(() => parseCreateSeriesAtInput(series([{ id: 1, new: work }])))
    invalid(() => parseCreateSeriesAtInput(series([{ new: work }]))) // sin areaId
    expect(
      parseCreateSeriesAtInput(series([{ id: 1 }, { new: { ...work, areaId: 2 } }])).series.works,
    ).toEqual([{ id: 1 }, { new: { ...work, areaId: 2 } }])
  })

  it('AC-flow-02: updateSeriesWorks allows an empty list (the hook decides) and an optional room', () => {
    expect(parseUpdateSeriesWorksInput({ seriesId: 1, works: [] })).toEqual({
      seriesId: 1,
      works: [],
    })
    expect(parseUpdateSeriesWorksInput({ seriesId: 1, works: [{ id: 2 }], room }).room).toEqual(
      room,
    )
    invalid(() => parseUpdateSeriesWorksInput({ seriesId: 1 }))
  })

  it('AC-flow-02: place, archive and restore shapes', () => {
    expect(parsePlaceSeriesInput({ room, grid, seriesId: 4 })).toEqual({ room, grid, seriesId: 4 })
    expect(parseArchiveWorkInput({ workId: 1, showInStorage: false })).toEqual({
      workId: 1,
      showInStorage: false,
    })
    // decisión 10: la elección del depósito es obligatoria
    invalid(() => parseArchiveWorkInput({ workId: 1 }))
    expect(parseRestoreWorkInput({ workId: 1, place: null })).toEqual({ workId: 1, place: null })
    expect(parseRestoreWorkInput({ workId: 1, place: { room, grid } }).place).toEqual({
      room,
      grid,
    })
    invalid(() => parseRestoreWorkInput({ workId: 1 }))
  })

  it('AC-flow-02: read inputs (search ≤ 20, unplaced, placement target)', () => {
    expect(parseSearchWorksInput({ q: ' árbol ' })).toEqual({ q: 'árbol' })
    invalid(() => parseSearchWorksInput({ q: 'x', limit: 21 }))
    invalid(() => parseSearchWorksInput({ q: 'x'.repeat(101) }))
    expect(parseListUnplacedInput({ areaId: 2 })).toEqual({ areaId: 2 })
    expect(parseLoadPlacementTargetInput({ workId: 2 })).toEqual({ workId: 2 })
    invalid(() => parseLoadPlacementTargetInput({}))
    expect(parseLoadRoomEditStateInput({ areaId: 2 })).toEqual({ areaId: 2 })
    invalid(() => parseLoadRoomEditStateInput({ areaId: 2, slug: 'x' }))
  })
})
