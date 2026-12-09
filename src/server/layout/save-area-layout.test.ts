/**
 * AC-save-17: el CAS corre en la conexión de la transacción; sin sesión de base para el
 * `transactionID`, `INTERNAL` (nunca el pool general). Con dobles de Payload, sin base.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'

const tx = vi.hoisted(() => ({
  req: { transactionID: 'tx-1' as unknown, context: {} as Record<string, unknown> },
  killTransaction: vi.fn(async () => {}),
}))

vi.mock('payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('payload')>()),
  createLocalReq: vi.fn(async ({ context }: { context: Record<string, unknown> }) => {
    tx.req.context = context
    return tx.req
  }),
  initTransaction: vi.fn(async () => true),
  commitTransaction: vi.fn(async () => {}),
  killTransaction: tx.killTransaction,
}))

import type { Payload } from 'payload'

import { isActionError } from '@/server/errors'

import { LAYOUT_SAVE_CONTEXT, saveAreaLayoutCore, type EditorUser } from './save-area-layout'
import { bumpAreaVersion, hookDb, transactionDb } from './session-db'

const user = { id: 1, collection: 'users' } as EditorUser
const input = { areaId: 7, expectedVersion: 3, shelves: [] }

function fakePayload(sessions: Record<string, { db: unknown }>) {
  const pool = { execute: vi.fn() }
  return { payload: { db: { sessions, drizzle: pool } } as unknown as Payload, pool }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('saveAreaLayoutCore · transaction connection (AC-save-17)', () => {
  it('AC-save-17: without a db session for the transactionID it is INTERNAL and the pool is never used', async () => {
    const { payload, pool } = fakePayload({})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const result = await saveAreaLayoutCore({ payload, user, input })
    expect(result).toEqual({ ok: false, code: 'INTERNAL', message: expect.any(String) })
    expect(pool.execute).not.toHaveBeenCalled()
    expect(tx.killTransaction).toHaveBeenCalledTimes(1)
    // el mensaje interno queda en el log, no en la respuesta (AC-save-18)
    expect(error).toHaveBeenCalledWith(
      expect.stringMatching(/^\[saveAreaLayout\] error code=INTERNAL area=7 message=/),
    )
    if (!result.ok) expect(result.message).not.toMatch(/transacción/)
  })

  it('AC-save-17: the save context tells the shelf hooks to skip the bump, the per-shelf overlap and the tags', async () => {
    const { payload } = fakePayload({})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    await saveAreaLayoutCore({ payload, user, input })
    expect(tx.req.context).toEqual(LAYOUT_SAVE_CONTEXT)
    expect(LAYOUT_SAVE_CONTEXT).toEqual({
      layoutSave: true,
      layoutValidated: true,
      disableRevalidate: true,
    })
  })

  it('AC-save-17: the CAS runs on the session of the transaction', async () => {
    const session = { execute: vi.fn(async () => ({ rows: [] })) }
    const { payload, pool } = fakePayload({ 'tx-1': { db: session } })
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // 0 filas: después busca el área fuera de la transacción (acá no hay `find`: termina en INTERNAL)
    await saveAreaLayoutCore({ payload, user, input })
    expect(session.execute).toHaveBeenCalledTimes(1)
    expect(pool.execute).not.toHaveBeenCalled()
  })
})

describe('session-db', () => {
  it('AC-save-17: transactionDb resolves a pending transactionID and returns its session', async () => {
    const session = { execute: vi.fn() }
    const { payload } = fakePayload({ abc: { db: session } })
    await expect(transactionDb(payload, { transactionID: Promise.resolve('abc') })).resolves.toBe(
      session,
    )
  })

  it('AC-save-17: transactionDb without a transaction throws INTERNAL', async () => {
    const { payload } = fakePayload({})
    const error = await transactionDb(payload, { transactionID: undefined }).catch((e) => e)
    expect(isActionError(error) && error.code).toBe('INTERNAL')
  })

  it('AC-save-15: hookDb uses the transaction if there is one and the pool otherwise', async () => {
    const session = { execute: vi.fn() }
    const { payload, pool } = fakePayload({ t: { db: session } })
    await expect(hookDb(payload, { transactionID: 't' } as never)).resolves.toBe(session)
    await expect(hookDb(payload, {} as never)).resolves.toBe(pool)
    await bumpAreaVersion(session, 4)
    expect(session.execute).toHaveBeenCalledTimes(1)
  })
})
