import { Forbidden, getPayload, LockedAuth, type Payload } from 'payload'
import config from '@/payload.config'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resetPassword, ResetPasswordError } from '../../scripts/admin-reset-password-lib'

let payload: Payload
const email = 'cuentas@test.dev'
const password = 'correct-horse-battery'

async function recreate(pw = password) {
  await payload.delete({ collection: 'users', where: { email: { equals: email } } })
  return payload.create({ collection: 'users', data: { email, password: pw, name: 'Cuentas' } })
}

describe('users · A-51', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    await payload.delete({ collection: 'users', where: { email: { equals: email } } })
    await payload.destroy()
  })

  it('AC-cm-05: 5 wrong logins lock the account; resetPassword unlocks it and the new password works', async () => {
    await recreate()
    for (let i = 0; i < 5; i++) {
      await expect(
        payload.login({ collection: 'users', data: { email, password: 'wrong-password' } }),
      ).rejects.toThrow()
    }
    // Even the right password is refused while locked.
    await expect(
      payload.login({ collection: 'users', data: { email, password } }),
    ).rejects.toBeInstanceOf(LockedAuth)

    const newPassword = 'another-long-password-1'
    await resetPassword(payload, { email, password: newPassword })

    const res = await payload.login({ collection: 'users', data: { email, password: newPassword } })
    expect(res.token).toBeTruthy()
  })

  it('AC-cm-06: forgotPassword yields a token and resetPassword with it changes the password', async () => {
    await recreate()
    const token = await payload.forgotPassword({
      collection: 'users',
      data: { email },
      disableEmail: true,
    })
    expect(token).toBeTruthy()

    const newPassword = 'reset-by-token-1234'
    await payload.resetPassword({
      collection: 'users',
      data: { token, password: newPassword },
      overrideAccess: true,
    })
    const res = await payload.login({ collection: 'users', data: { email, password: newPassword } })
    expect(res.token).toBeTruthy()
    await expect(
      payload.login({ collection: 'users', data: { email, password } }),
    ).rejects.toThrow()
  })

  it('AC-cm-07: without a session nobody can create a user once one exists', async () => {
    await recreate()
    await expect(
      payload.create({
        collection: 'users',
        data: { email: 'intruso@test.dev', password: 'intruder-password-1', name: 'X' },
        overrideAccess: false,
      }),
    ).rejects.toBeInstanceOf(Forbidden)
    const found = await payload.count({
      collection: 'users',
      where: { email: { equals: 'intruso@test.dev' } },
    })
    expect(found.totalDocs).toBe(0)
  })

  it('AC-cm-05: resetPassword rejects passwords shorter than 12 characters', async () => {
    await recreate()
    await expect(resetPassword(payload, { email, password: 'short-pw' })).rejects.toMatchObject({
      code: 'PASSWORD_TOO_SHORT',
    })
    await expect(
      resetPassword(payload, { email: 'nadie@test.dev', password: 'x'.repeat(12) }),
    ).rejects.toBeInstanceOf(ResetPasswordError)
  })

  it('A-51: name defaults to the email local part when missing', async () => {
    await payload.delete({ collection: 'users', where: { email: { equals: email } } })
    const u = await payload.create({ collection: 'users', data: { email, password } as never })
    expect(u.name).toBe('cuentas')
    expect(u.role).toBe('admin')
  })
})
