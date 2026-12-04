import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Smoke test: Payload boots against the test database (pnpm db:test:up).
let payload: Payload

describe('health', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    await payload?.destroy()
  })

  it('connects to Postgres and queries users', async () => {
    const users = await payload.count({ collection: 'users' })
    expect(users.totalDocs).toBeGreaterThanOrEqual(0)
  })
})
