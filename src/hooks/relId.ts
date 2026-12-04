/** Helper: id de una relación de Payload, venga como número o como documento poblado. */

/** Id de una relación de Payload, venga como número o como documento poblado. */
export function relId(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return value
  if (typeof value === 'object' && 'id' in value) return (value as { id: number }).id
  return null
}
