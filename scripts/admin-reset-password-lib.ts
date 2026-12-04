/** Lógica de `pnpm admin:reset-password` (A-51): fijar contraseña, desbloquear, crear admin. Separada del prompt para poder testearla. */

import type { Payload } from 'payload'

// A-51: lógica del script `pnpm admin:reset-password` (separada del prompt para poder testearla).

export const MIN_PASSWORD_LENGTH = 12

export class ResetPasswordError extends Error {
  constructor(
    public code: 'PASSWORD_TOO_SHORT' | 'USER_NOT_FOUND' | 'EMAIL_REQUIRED',
    message: string,
  ) {
    super(message)
  }
}

export async function findUserByEmail(payload: Payload, email: string) {
  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: email.trim().toLowerCase() } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0] ?? null
}

/** Sets a new password and unlocks the account (resets failed-login counters). */
export async function resetPassword(
  payload: Payload,
  { email, password }: { email: string; password: string },
) {
  if (!email.trim()) throw new ResetPasswordError('EMAIL_REQUIRED', 'Falta el email')
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ResetPasswordError(
      'PASSWORD_TOO_SHORT',
      `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`,
    )
  }
  const user = await findUserByEmail(payload, email)
  if (!user) throw new ResetPasswordError('USER_NOT_FOUND', `No existe un usuario con ${email}`)

  await payload.update({
    collection: 'users',
    id: user.id,
    data: { password },
    overrideAccess: true,
  })
  // payload.update sets the hash but keeps loginAttempts/lockUntil: unlock explicitly.
  await payload.unlock({
    collection: 'users',
    // unlock only needs the email (the generated type also asks for a password).
    data: { email: user.email } as { email: string; password: string },
    overrideAccess: true,
  })
  return { id: user.id, email: user.email }
}

/** Creates the first/another admin (used when the email does not exist yet). */
export async function createAdmin(
  payload: Payload,
  { email, name, password }: { email: string; name: string; password: string },
) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ResetPasswordError(
      'PASSWORD_TOO_SHORT',
      `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres`,
    )
  }
  const user = await payload.create({
    collection: 'users',
    data: { email: email.trim().toLowerCase(), name, password, role: 'admin' },
    overrideAccess: true,
  })
  return { id: user.id, email: user.email }
}
