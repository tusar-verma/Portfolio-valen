import { describe, expect, it } from 'vitest'
import { databaseHost, isLocalDatabase, writeOpts } from './seed-lib'

describe('seed write options', () => {
  // Regresión: con un `context` compartido, storage-s3 reutilizaba el archivo de la primera
  // subida y el resto de las imágenes del seed nunca llegaban a R2.
  it('returns a fresh context object on every call', () => {
    const a = writeOpts()
    const b = writeOpts()
    expect(a.context).not.toBe(b.context)
    expect(a.context).toEqual({ disableRevalidate: true })
  })
})

describe('remote database detection', () => {
  // Contra una base remota el seed corre con NODE_ENV=production: si no, Payload hace schema push
  // sobre Neon (CLAUDE.md: en Neon solo migraciones).
  it('treats Docker hosts as local and anything else as remote', () => {
    expect(isLocalDatabase('postgres://postgres:postgres@127.0.0.1:5434/museo')).toBe(true)
    expect(isLocalDatabase('postgres://u:p@localhost:5433/test')).toBe(true)
    expect(isLocalDatabase('postgres://u:p@ep-x-pooler.sa-east-1.aws.neon.tech/neondb')).toBe(false)
    expect(isLocalDatabase('no es una url')).toBe(false)
    expect(isLocalDatabase(undefined)).toBe(true)
  })

  it('shows the host and database without credentials', () => {
    expect(databaseHost('postgres://user:secret@ep-x.neon.tech/neondb?sslmode=require')).toBe(
      'ep-x.neon.tech/neondb',
    )
    expect(databaseHost(undefined)).toBe('(sin DATABASE_URL)')
    expect(databaseHost('::')).toBe('(DATABASE_URL inválida)')
  })
})
