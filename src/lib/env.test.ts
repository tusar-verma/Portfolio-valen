import { describe, expect, it } from 'vitest'
import { parseEnv, usesR2 } from './env'

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  PAYLOAD_SECRET: '0123456789abcdef',
}

describe('parseEnv', () => {
  it('accepts a minimal local environment and defaults the rest', () => {
    const env = parseEnv(base)
    expect(env.NEXT_PUBLIC_SERVER_URL).toBe('http://localhost:3000')
    expect(env.S3_REGION).toBe('auto')
    expect(usesR2(env)).toBe(false)
  })

  it('reports every missing variable in one readable error', () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*PAYLOAD_SECRET/)
  })

  it('treats empty strings as unset (as in .env.example)', () => {
    const env = parseEnv({ ...base, S3_BUCKET: '', S3_ENDPOINT: '' })
    expect(env.S3_BUCKET).toBeUndefined()
  })

  it('A-04: rejects a partial R2 configuration', () => {
    expect(() => parseEnv({ ...base, S3_BUCKET: 'museo-media' })).toThrow(/all set/)
  })

  it('A-04: enables R2 when all S3 variables are present', () => {
    const env = parseEnv({
      ...base,
      S3_BUCKET: 'museo-media',
      S3_ENDPOINT: 'https://x.r2.cloudflarestorage.com',
      S3_ACCESS_KEY_ID: 'id',
      S3_SECRET_ACCESS_KEY: 'secret',
      NEXT_PUBLIC_MEDIA_URL: 'https://pub-abc.r2.dev/',
    })
    expect(usesR2(env)).toBe(true)
    expect(env.NEXT_PUBLIC_MEDIA_URL).toBe('https://pub-abc.r2.dev')
  })

  it('A-04: requires the public media URL when R2 is enabled', () => {
    expect(() =>
      parseEnv({
        ...base,
        S3_BUCKET: 'museo-media',
        S3_ENDPOINT: 'https://x.r2.cloudflarestorage.com',
        S3_ACCESS_KEY_ID: 'id',
        S3_SECRET_ACCESS_KEY: 'secret',
      }),
    ).toThrow(/NEXT_PUBLIC_MEDIA_URL/)
  })
})
