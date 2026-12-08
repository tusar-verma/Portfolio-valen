/**
 * Errores de las acciones del servidor (spec `layout-save.md`, "Contrato").
 *
 * No son reglas del museo (esas son `DomainError`, `src/domain/errors.ts`): dicen por qué una
 * acción no pudo ni empezar o falló por fuera del dominio. `UNAUTHORIZED` llega con P3.T2
 * (`requireEditor`); `INVALID_INPUT`, `NOT_FOUND` e `INTERNAL` los usa `saveAreaLayout` (P3.T5).
 * `CONFLICT` sí es del dominio y se agrega a `DomainErrorCode` en P3.T5.
 */

export type ActionErrorCode = 'UNAUTHORIZED' | 'INVALID_INPUT' | 'NOT_FOUND' | 'INTERNAL'

export type ActionErrorDetails = Record<string, unknown>

/** Error con código estable; `message` está en español y se puede mostrar a la editora. */
export class ActionError extends Error {
  readonly code: ActionErrorCode
  readonly details: ActionErrorDetails

  constructor(code: ActionErrorCode, message: string, details: ActionErrorDetails = {}) {
    super(message)
    this.name = 'ActionError'
    this.code = code
    this.details = details
  }
}

export function isActionError(error: unknown): error is ActionError {
  return error instanceof ActionError
}
