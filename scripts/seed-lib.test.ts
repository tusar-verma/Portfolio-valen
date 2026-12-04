import { describe, expect, it } from 'vitest'
import { writeOpts } from './seed-lib'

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
