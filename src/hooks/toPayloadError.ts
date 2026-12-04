import { APIError } from 'payload'

import { isDomainError } from '@/domain/errors'

/**
 * Un DomainError llega al admin como un 400 con el mensaje en español (no como un 500).
 * El código estable queda en `data.code` y en el log: `[domain-error] code=R-03_VIOLATION`.
 * Cualquier otro error se deja pasar tal cual.
 */
export function toPayloadError(error: unknown): unknown {
  if (!isDomainError(error)) return error
  console.warn(`[domain-error] code=${error.code}`)
  return new APIError(error.message, 400, { code: error.code, ...error.details }, true)
}

/** Ejecuta `fn` y traduce los DomainError que lance. */
export async function withDomainErrors<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    throw toPayloadError(error)
  }
}
