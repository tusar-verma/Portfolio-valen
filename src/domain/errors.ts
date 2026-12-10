/**
 * Errores de dominio con código estable (CLAUDE.md, convención 4).
 * `code` sirve a tests y logs; `message` está en español y se muestra en el admin.
 */
export type DomainErrorCode =
  | 'R-02_VIOLATION'
  | 'R-03_VIOLATION'
  | 'R-04_VIOLATION'
  | 'R-05_VIOLATION'
  | 'R-06_VIOLATION'
  | 'R-13_VIOLATION'
  | 'R-15_VIOLATION'
  | 'R-18_VIOLATION'
  | 'GRID_OUT_OF_BOUNDS'
  | 'GRID_OVERLAP'
  | 'SHELF_TOO_NARROW'
  | 'WORK_PUBLISH_NO_IMAGES'
  | 'SERIES_PUBLISH_EMPTY'
  | 'MEDIA_IN_USE'
  | 'THEME_CONTRAST'
  /** A-44': la sala cambió desde que se abrió el editor (`layoutVersion` distinta). */
  | 'CONFLICT'

export type DomainErrorDetails = Record<string, unknown>

export class DomainError extends Error {
  readonly code: DomainErrorCode
  readonly details: DomainErrorDetails

  constructor(code: DomainErrorCode, message: string, details: DomainErrorDetails = {}) {
    super(message)
    this.name = 'DomainError'
    this.code = code
    this.details = details
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError
}
