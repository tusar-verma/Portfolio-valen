import { describe, expect, it } from 'vitest'
import { parseEmailFrom, parseEnv, usesR2, usesSmtp } from './env'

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

describe('A-04: R2 on Vercel', () => {
  const r2 = {
    S3_BUCKET: 'museo-media',
    S3_ENDPOINT: 'https://x.r2.cloudflarestorage.com',
    S3_ACCESS_KEY_ID: 'id',
    S3_SECRET_ACCESS_KEY: 'secret',
    NEXT_PUBLIC_MEDIA_URL: 'https://pub-abc.r2.dev',
  }

  // Revisión de subidas (2026-12-10, M4): en Vercel sin S3_* los medios irían al disco efímero de la
  // función (se pierden) y el editor subiría en modo `server`, chocando con el límite de 4,5 MB.
  it('AC-flow-46 A-04: on Vercel (VERCEL set) the S3_* group is required, with a clear message', () => {
    expect(() => parseEnv({ ...base, VERCEL: '1' })).toThrow(
      /S3_BUCKET: S3_\* are required on Vercel/,
    )
    expect(usesR2(parseEnv({ ...base, ...r2, VERCEL: '1' }))).toBe(true)
  })

  it('AC-flow-46 A-04: outside Vercel (VERCEL empty or unset) local disk is still allowed', () => {
    expect(usesR2(parseEnv(base))).toBe(false)
    expect(usesR2(parseEnv({ ...base, VERCEL: '' }))).toBe(false)
  })
})

describe('A-51: SMTP env', () => {
  const smtp = {
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_USER: 'x@gmail.com',
    SMTP_PASS: 'abcd efgh ijkl mnop',
    EMAIL_FROM: 'Museo <x@gmail.com>',
  }

  it('is optional: empty means console emails, port defaults to 465', () => {
    const env = parseEnv({ ...base, SMTP_HOST: '', SMTP_PORT: '' } as never)
    expect(usesSmtp(env)).toBe(false)
  })

  it('accepts a full configuration', () => {
    const env = parseEnv({ ...base, ...smtp })
    expect(usesSmtp(env)).toBe(true)
    expect(env.SMTP_PORT).toBe(465)
  })

  it('rejects a partial configuration', () => {
    expect(() => parseEnv({ ...base, SMTP_HOST: 'smtp.gmail.com' })).toThrow(/all set/)
    expect(() => parseEnv({ ...base, ...smtp, SMTP_PASS: '' })).toThrow(/SMTP_HOST/)
  })

  it('parses EMAIL_FROM with and without a display name', () => {
    expect(parseEmailFrom('Museo <x@gmail.com>')).toEqual({ name: 'Museo', address: 'x@gmail.com' })
    expect(parseEmailFrom('"Mi Museo" <x@gmail.com>')).toEqual({
      name: 'Mi Museo',
      address: 'x@gmail.com',
    })
    expect(parseEmailFrom('x@gmail.com')).toEqual({ name: 'Museo', address: 'x@gmail.com' })
  })
})
