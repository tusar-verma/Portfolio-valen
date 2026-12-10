import { describe, expect, it, vi } from 'vitest'

const action = vi.hoisted(() => ({ saveAreaLayout: vi.fn() }))
vi.mock('@/server/actions/layout', () => action)

import type { AreaEditState } from '@/server/queries/area-edit'

import { editState } from './test-fixtures'
import { saveLayoutWithAction, toSaveResult } from './saveLayout'

describe('saveLayout (puente con la acción, P3.T5)', () => {
  it('AC-save-03: sends the strict input built from the editor layout (no kind/work/series/text)', async () => {
    const state = editState()
    action.saveAreaLayout.mockResolvedValueOnce({
      ok: true,
      layoutVersion: 4,
      alreadySaved: false,
      state,
      unplaced: [],
    })
    await saveLayoutWithAction({ areaId: 1, expectedVersion: 3, shelves: state.shelves })
    const sent = action.saveAreaLayout.mock.calls[0][0]
    expect(sent.areaId).toBe(1)
    expect(sent.expectedVersion).toBe(3)
    expect(Object.keys(sent.shelves[0]).sort()).toEqual(
      ['grid', 'id', 'items', 'maxVisible', 'shelfType', 'text'].sort(),
    )
    expect(Object.keys(sent.shelves[0].text).sort()).toEqual(['anchor', 'freeGrid', 'span'])
  })

  it("A-44': maps ok (with unplaced) and CONFLICT (with currentVersion) to the editor's SaveResult", () => {
    const state = {} as AreaEditState
    expect(
      toSaveResult({
        ok: true,
        layoutVersion: 4,
        alreadySaved: true,
        state,
        unplaced: [{ kind: 'work', id: 2, title: 'X' }],
      }),
    ).toEqual({
      ok: true,
      state,
      alreadySaved: true,
      unplaced: [{ kind: 'work', id: 2, title: 'X' }],
    })
    expect(
      toSaveResult({ ok: false, code: 'CONFLICT', message: 'm', details: { currentVersion: 7 } }),
    ).toEqual({ ok: false, code: 'CONFLICT', message: 'm', currentVersion: 7 })
    expect(toSaveResult({ ok: false, code: 'INTERNAL', message: 'm' })).toEqual({
      ok: false,
      code: 'INTERNAL',
      message: 'm',
    })
  })
})
