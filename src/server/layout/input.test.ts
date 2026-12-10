import { describe, expect, it } from 'vitest'

import { OFFSET_LIMIT } from '@/domain/work-size'
import { DEFAULT_LIMITS } from '@/lib/limits'
import { isActionError } from '@/server/errors'

import type { EditShelf } from '@/server/queries/project-shelf'

import {
  parseLayoutInput,
  toLayoutInput,
  type LayoutShelfInput,
  type SaveAreaLayoutInput,
} from './input'

const shelf = (over: Partial<LayoutShelfInput> = {}): LayoutShelfInput => ({
  id: 1,
  grid: { x: 0, y: 0, w: 6, h: 4 },
  text: { anchor: 'below', span: null, freeGrid: null },
  items: [{ work: 10, scale: 1, offsetX: 0, offsetY: 0 }],
  maxVisible: null,
  shelfType: null,
  ...over,
})

const input = (over: Partial<SaveAreaLayoutInput> = {}): SaveAreaLayoutInput => ({
  areaId: 7,
  expectedVersion: 3,
  shelves: [shelf()],
  ...over,
})

/** Corre el parser y devuelve el `ActionError` con el que rechaza. */
function rejection(value: unknown, limits = DEFAULT_LIMITS) {
  try {
    parseLayoutInput(value, limits)
  } catch (error) {
    if (isActionError(error)) return error
    throw error
  }
  throw new Error('se esperaba INVALID_INPUT')
}

const expectInvalid = (value: unknown) => expect(rejection(value).code).toBe('INVALID_INPUT')

describe('parseLayoutInput (layout-save.md, AC-save-03)', () => {
  it('AC-save-03: a well-formed input passes unchanged', () => {
    const ok = input({
      shelves: [
        shelf({
          text: { anchor: 'free', span: 3, freeGrid: { x: 1, y: 5, w: 4, h: 2 } },
          maxVisible: 2,
          shelfType: 9,
          items: [
            { work: 10, scale: 0.2, offsetX: -40.5, offsetY: 12.25 },
            { work: 11, scale: 3, offsetX: OFFSET_LIMIT, offsetY: -OFFSET_LIMIT },
          ],
        }),
        shelf({ id: 2, grid: { x: 6, y: 0, w: 1, h: 1 }, items: [] }),
      ],
    })
    expect(parseLayoutInput(ok, DEFAULT_LIMITS)).toEqual(ok)
  })

  it('AC-save-03: an empty room (every shelf removed) is a valid input', () => {
    expect(parseLayoutInput(input({ shelves: [] }), DEFAULT_LIMITS).shelves).toEqual([])
  })

  it('AC-save-03: wrong types and non-integers are INVALID_INPUT', () => {
    expectInvalid(null)
    expectInvalid('x')
    expectInvalid(input({ areaId: '7' as never }))
    expectInvalid(input({ areaId: 7.5 }))
    expectInvalid(input({ expectedVersion: -1 }))
    expectInvalid(input({ expectedVersion: 1.5 }))
    expectInvalid(input({ shelves: 'x' as never }))
    expectInvalid(input({ shelves: [shelf({ id: 0 })] }))
    expectInvalid(input({ shelves: [shelf({ grid: { x: -1, y: 0, w: 6, h: 4 } })] }))
    expectInvalid(input({ shelves: [shelf({ grid: { x: 0, y: 0.5, w: 6, h: 4 } })] }))
    expectInvalid(input({ shelves: [shelf({ grid: { x: 0, y: 0, w: 0, h: 4 } })] }))
    expectInvalid(input({ shelves: [shelf({ grid: { x: 0, y: 0, w: 6, h: 0 } })] }))
    expectInvalid(
      input({ shelves: [shelf({ text: { anchor: 'below', span: 0, freeGrid: null } })] }),
    )
    expectInvalid(
      input({ shelves: [shelf({ text: { anchor: 'top' as never, span: null, freeGrid: null } })] }),
    )
    expectInvalid(input({ shelves: [shelf({ maxVisible: 0 })] }))
    expectInvalid(input({ shelves: [shelf({ shelfType: 1.5 })] }))
    expectInvalid(
      input({
        shelves: [shelf({ items: [{ work: 'a' as never, scale: 1, offsetX: 0, offsetY: 0 }] })],
      }),
    )
  })

  it('AC-save-03: a missing id is INVALID_INPUT (creating shelves is Phase 4)', () => {
    const { id: _id, ...noId } = shelf()
    expectInvalid(input({ shelves: [noId as LayoutShelfInput] }))
  })

  it('AC-save-03: scale outside [0.2, 3] and offsets outside the safety net are INVALID_INPUT', () => {
    const item = (over: Record<string, number>) => ({
      work: 10,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      ...over,
    })
    expectInvalid(input({ shelves: [shelf({ items: [item({ scale: 0.19 })] })] }))
    expectInvalid(input({ shelves: [shelf({ items: [item({ scale: 3.01 })] })] }))
    expectInvalid(input({ shelves: [shelf({ items: [item({ offsetX: OFFSET_LIMIT + 1 })] })] }))
    expectInvalid(input({ shelves: [shelf({ items: [item({ offsetY: -OFFSET_LIMIT - 1 })] })] }))
    expectInvalid(input({ shelves: [shelf({ items: [item({ offsetX: Number.NaN })] })] }))
    expectInvalid(
      input({ shelves: [shelf({ items: [item({ offsetY: Number.POSITIVE_INFINITY })] })] }),
    )
  })

  it("AC-save-03: anchor 'free' without freeGrid is INVALID_INPUT; other anchors may omit it", () => {
    expectInvalid(
      input({ shelves: [shelf({ text: { anchor: 'free', span: null, freeGrid: null } })] }),
    )
    expectInvalid(
      input({
        shelves: [
          shelf({ text: { anchor: 'free', span: null, freeGrid: { x: 0, y: 0, w: 0, h: 2 } } }),
        ],
      }),
    )
    expect(() =>
      parseLayoutInput(
        input({ shelves: [shelf({ text: { anchor: 'left', span: 2, freeGrid: null } })] }),
        DEFAULT_LIMITS,
      ),
    ).not.toThrow()
  })

  it('AC-save-03: repeated shelf ids or a repeated work inside a shelf are INVALID_INPUT', () => {
    const error = rejection(
      input({ shelves: [shelf(), shelf({ grid: { x: 8, y: 0, w: 6, h: 4 } })] }),
    )
    expect(error.code).toBe('INVALID_INPUT')
    expect(error.details.shelfIds).toEqual([1])
    expectInvalid(
      input({
        shelves: [
          shelf({
            items: [
              { work: 10, scale: 1, offsetX: 0, offsetY: 0 },
              { work: 10, scale: 2, offsetX: 0, offsetY: 0 },
            ],
          }),
        ],
      }),
    )
  })

  it('AC-save-03: extra keys (kind, work, area, text.mode…) are INVALID_INPUT: the schema is strict', () => {
    expectInvalid({ ...input(), area: 1 })
    expectInvalid(input({ shelves: [{ ...shelf(), kind: 'work' } as LayoutShelfInput] }))
    expectInvalid(input({ shelves: [{ ...shelf(), work: 10 } as LayoutShelfInput] }))
    expectInvalid(input({ shelves: [{ ...shelf(), series: 3 } as LayoutShelfInput] }))
    expectInvalid(input({ shelves: [{ ...shelf(), area: 2 } as LayoutShelfInput] }))
    expectInvalid(
      input({
        shelves: [
          shelf({ text: { anchor: 'below', span: null, freeGrid: null, mode: 'custom' } as never }),
        ],
      }),
    )
    expectInvalid(
      input({
        shelves: [shelf({ grid: { x: 0, y: 0, w: 6, h: 4, z: 1 } as never })],
      }),
    )
    expectInvalid(
      input({
        shelves: [
          shelf({ items: [{ work: 10, scale: 1, offsetX: 0, offsetY: 0, id: 'x' } as never] }),
        ],
      }),
    )
  })

  it('AC-save-03: the message is in Spanish and the details name the first bad path', () => {
    const error = rejection(input({ shelves: [shelf({ grid: { x: 0, y: 0, w: 0, h: 4 } })] }))
    expect(error.message).toMatch(/no son válidos/)
    expect(error.details.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'shelves.0.grid.w' })]),
    )
  })

  it('AC-save-03: AC-save-19: more shelves than site.limits allows is INVALID_INPUT with details.limit', () => {
    const limits = { maxShelvesPerArea: 2, maxItemsPerShelf: 500 }
    const three = [1, 2, 3].map((id) =>
      shelf({ id, grid: { x: 0, y: id * 4, w: 6, h: 4 }, items: [] }),
    )
    const error = rejection(input({ shelves: three }), limits)
    expect(error.code).toBe('INVALID_INPUT')
    expect(error.details.limit).toEqual({ name: 'maxShelvesPerArea', value: 2 })
    expect(error.message).toMatch(/3 estantes/)
    expect(() => parseLayoutInput(input({ shelves: three.slice(0, 2) }), limits)).not.toThrow()
  })

  it('AC-save-03: AC-save-19: more items in a shelf than site.limits allows is INVALID_INPUT with details.limit', () => {
    const limits = { maxShelvesPerArea: 300, maxItemsPerShelf: 1 }
    const items = [10, 11].map((work) => ({ work, scale: 1, offsetX: 0, offsetY: 0 }))
    const error = rejection(input({ shelves: [shelf({ items })] }), limits)
    expect(error.details.limit).toEqual({ name: 'maxItemsPerShelf', value: 1 })
    expect(error.details.shelfId).toBe(1)
  })
})

describe('toLayoutInput', () => {
  const edit = (over: Partial<EditShelf> = {}): EditShelf => ({
    id: 4,
    kind: 'work',
    work: 10,
    series: null,
    grid: { x: 2, y: 3, w: 6, h: 4 },
    text: {
      mode: 'custom',
      hasContent: true,
      custom: { root: { children: [] } },
      anchor: 'below',
      span: null,
      freeGrid: { x: 1 },
    },
    items: [{ work: 10, scale: 1.5, offsetX: 3, offsetY: -2 }],
    maxVisible: null,
    shelfType: 8,
    ...over,
  })

  it('AC-save-03: sends only what can change, and the result passes the strict schema', () => {
    const input = toLayoutInput(7, 2, [
      edit(),
      edit({
        id: 5,
        kind: 'series',
        work: null,
        series: 3,
        maxVisible: 2,
        text: {
          mode: 'auto',
          hasContent: false,
          custom: null,
          anchor: 'free',
          span: null,
          freeGrid: { x: 1, y: 20 },
        },
      }),
    ])
    expect(input).toEqual({
      areaId: 7,
      expectedVersion: 2,
      shelves: [
        {
          id: 4,
          grid: { x: 2, y: 3, w: 6, h: 4 },
          // fuera de `free` la caja no viaja
          text: { anchor: 'below', span: null, freeGrid: null },
          items: [{ work: 10, scale: 1.5, offsetX: 3, offsetY: -2 }],
          maxVisible: null,
          shelfType: 8,
        },
        {
          id: 5,
          grid: { x: 2, y: 3, w: 6, h: 4 },
          // en `free`, completa (lo que falta sale de textRect: 6 × 2)
          text: { anchor: 'free', span: null, freeGrid: { x: 1, y: 20, w: 6, h: 2 } },
          items: [{ work: 10, scale: 1.5, offsetX: 3, offsetY: -2 }],
          maxVisible: 2,
          shelfType: 8,
        },
      ],
    })
    expect(parseLayoutInput(input, DEFAULT_LIMITS)).toEqual(input)
  })

  it('AC-save-11: maxVisible never travels for a work shelf', () => {
    expect(toLayoutInput(1, 0, [edit({ maxVisible: 3 })]).shelves[0].maxVisible).toBeNull()
  })
})
