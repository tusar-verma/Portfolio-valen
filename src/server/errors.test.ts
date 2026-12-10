import { describe, expect, it } from 'vitest'

import { DomainError } from '@/domain/errors'

import { ActionError, isActionError } from './errors'

describe('ActionError (layout-save.md, códigos de la acción)', () => {
  it('A-50: UNAUTHORIZED carries its code, message and details', () => {
    const error = new ActionError('UNAUTHORIZED', 'Tu sesión venció.', { action: 'x' })
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('ActionError')
    expect(error.code).toBe('UNAUTHORIZED')
    expect(error.message).toBe('Tu sesión venció.')
    expect(error.details).toEqual({ action: 'x' })
  })

  it('A-50: isActionError tells action errors apart from domain errors', () => {
    expect(isActionError(new ActionError('UNAUTHORIZED', 'x'))).toBe(true)
    expect(isActionError(new DomainError('GRID_OVERLAP', 'x'))).toBe(false)
    expect(isActionError(new Error('x'))).toBe(false)
    expect(isActionError(null)).toBe(false)
  })
})
