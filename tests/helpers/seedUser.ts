/** Helper de e2e: crea y borra el usuario de prueba del admin. */

import { getPayload } from 'payload'
import config from '../../src/payload.config.js'

/** Red de seguridad: los e2e borran y crean usuarios, solo contra una base `*_test`. */
function assertTestDatabase(): void {
  const url = process.env.DATABASE_URL ?? ''
  if (!/\/[^/?]*_test(\?|$)/.test(url)) {
    throw new Error('e2e: DATABASE_URL no apunta a una base de pruebas (*_test). Se cancela.')
  }
}

export const testUser = {
  name: 'Dev',
  email: 'dev@payloadcms.com',
  password: 'test',
}

/**
 * Seeds a test user for e2e admin tests.
 */
export async function seedTestUser(): Promise<void> {
  assertTestDatabase()
  const payload = await getPayload({ config })

  // Delete existing test user if any
  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: testUser.email,
      },
    },
  })

  // Create fresh test user
  await payload.create({
    collection: 'users',
    data: testUser,
  })
}

/**
 * Cleans up test user after tests
 */
export async function cleanupTestUser(): Promise<void> {
  assertTestDatabase()
  const payload = await getPayload({ config })

  await payload.delete({
    collection: 'users',
    where: {
      email: {
        equals: testUser.email,
      },
    },
  })
}
