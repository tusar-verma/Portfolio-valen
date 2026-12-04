import { describe, expect, it } from 'vitest'
import { DomainError, isDomainError } from './errors'

describe('DomainError', () => {
  it('keeps code, Spanish message and details', () => {
    const err = new DomainError('R-03_VIOLATION', 'La obra es de otra área', { work: 1, area: 2 })
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('DomainError')
    expect(err.code).toBe('R-03_VIOLATION')
    expect(err.message).toBe('La obra es de otra área')
    expect(err.details).toEqual({ work: 1, area: 2 })
  })

  it('defaults details to an empty object', () => {
    expect(new DomainError('MEDIA_IN_USE', 'x').details).toEqual({})
  })

  it('isDomainError distinguishes domain errors from other errors', () => {
    expect(isDomainError(new DomainError('MEDIA_IN_USE', 'x'))).toBe(true)
    expect(isDomainError(new Error('x'))).toBe(false)
    expect(isDomainError('x')).toBe(false)
  })
})
