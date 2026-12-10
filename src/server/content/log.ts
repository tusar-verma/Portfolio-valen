/** Líneas de log de las acciones de contenido (Q-05): `[acción] evento key=value …`. Pura. */

export type LogFields = Record<string, string | number | boolean | null | undefined>

/** AC-flow-17: `[createWorkAt] start area=7 expected=3 user=1 images=2` (omite lo vacío). */
export function formatLog(action: string, event: string, fields: LogFields = {}): string {
  const parts = Object.entries(fields)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${value}`)
  return [`[${action}] ${event}`, ...parts].join(' ')
}
