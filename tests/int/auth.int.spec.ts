/**
 * AC-save-02 (A-50): `editorFromHeaders` es la base de `getEditor`/`requireEditor`.
 * Se prueba con la Local API y cabeceras armadas a mano (sesión real con `payload.login`).
 */

import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// `getEditor`/`requireEditor` leen las cabeceras del pedido con `next/headers`: acá se simulan.
let requestHeaders = new Headers()
vi.mock('next/headers', () => ({ headers: async () => requestHeaders }))

import { editorFromHeaders, getEditor, requireEditor } from '@/server/auth'
import { isActionError } from '@/server/errors'

let payload: Payload
const email = 'editora@test.dev'
const password = 'una-clave-larga-de-prueba'

const cookieHeaders = (token: string) => new Headers({ cookie: `payload-token=${token}` })

async function loginToken(): Promise<string> {
  const res = await payload.login({ collection: 'users', data: { email, password } })
  if (!res.token) throw new Error('login sin token')
  return res.token
}

describe('auth · A-50', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await payload.delete({ collection: 'users', where: { email: { equals: email } } })
    await payload.create({ collection: 'users', data: { email, password, name: 'Editora' } })
  })

  beforeEach(() => {
    requestHeaders = new Headers()
  })

  afterAll(async () => {
    await payload.delete({ collection: 'users', where: { email: { equals: email } } })
    await payload.destroy()
  })

  it('AC-save-02: a valid session cookie yields the user', async () => {
    const user = await editorFromHeaders(payload, cookieHeaders(await loginToken()))
    expect(user?.email).toBe(email)
    expect(user?.collection).toBe('users')
  })

  it('AC-save-02: a valid `Authorization: JWT` header also yields the user', async () => {
    const headers = new Headers({ authorization: `JWT ${await loginToken()}` })
    expect((await editorFromHeaders(payload, headers))?.email).toBe(email)
  })

  it('AC-save-02: without a cookie → null', async () => {
    expect(await editorFromHeaders(payload, new Headers())).toBeNull()
  })

  it('AC-save-02: a tampered or garbage token → null (never throws)', async () => {
    const token = await loginToken()
    expect(await editorFromHeaders(payload, cookieHeaders(`${token}x`))).toBeNull()
    expect(await editorFromHeaders(payload, cookieHeaders('basura'))).toBeNull()
  })

  it('AC-save-02: an expired token → null', async () => {
    const token = await loginToken()
    // Pasado el vencimiento del token (2 h por defecto en Payload), `payload.auth` lo rechaza.
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000)
      expect(await editorFromHeaders(payload, cookieHeaders(token))).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('AC-save-02: a user of another collection → null', async () => {
    const token = await loginToken()
    const fake = {
      ...payload,
      auth: async () => ({ user: { id: 1, collection: 'otra' }, permissions: {} }),
    } as unknown as Payload
    expect(await editorFromHeaders(fake, cookieHeaders(token))).toBeNull()
  })

  it('AC-save-02: getEditor reads the request headers (session → user, none → null)', async () => {
    expect(await getEditor()).toBeNull()
    requestHeaders = cookieHeaders(await loginToken())
    expect((await getEditor())?.email).toBe(email)
  })

  it('AC-save-02: requireEditor returns the user with a session', async () => {
    requestHeaders = cookieHeaders(await loginToken())
    expect((await requireEditor('test')).email).toBe(email)
  })

  it('AC-save-02: requireEditor turns no session into UNAUTHORIZED and logs it', async () => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const error = await requireEditor('saveAreaLayout').catch((e: unknown) => e)
      expect(isActionError(error) && error.code).toBe('UNAUTHORIZED')
      expect(log).toHaveBeenCalledWith('[auth] unauthorized action=saveAreaLayout')
    } finally {
      log.mockRestore()
    }
  })
})
