/**
 * SQL directo sobre la conexión de una transacción de Payload (spec `layout-save.md`,
 * "Compare-and-swap"; A-44', AC-save-17).
 *
 * El CAS de `saveAreaLayout` y el `bumpLayoutVersion` de los estantes cambian `areas.layout_version`
 * con un `UPDATE` (Postgres toma el lock de la fila). Tienen que correr en la MISMA conexión que el
 * resto de la transacción: si no, un rollback no los deshace.
 *
 * El `getTransaction` interno de Payload cae en silencio al pool general si no encuentra la sesión;
 * `transactionDb` no: sin sesión lanza `INTERNAL`.
 */

import type { PostgresAdapter } from '@payloadcms/db-postgres'
import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { ActionError } from '@/server/errors'

/** Una consulta armada con `sql` (drizzle-orm no es dependencia directa: se toma el tipo de ahí). */
export type SqlQuery = ReturnType<typeof sql>

/** Lo único que se usa de una conexión de drizzle. */
export interface SqlExecutor {
  execute: (query: SqlQuery) => Promise<unknown>
}

/** Filas de un `execute` de node-postgres (`{ rows }`). */
export function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] } | null)?.rows ?? []) as T[]
}

/**
 * AC-save-17: la conexión de la transacción de `req`. Sin `transactionID` o sin sesión para ese id,
 * `INTERNAL` (nunca el pool general).
 */
export async function transactionDb(
  payload: Pick<Payload, 'db'>,
  req: Pick<PayloadRequest, 'transactionID'>,
): Promise<SqlExecutor> {
  const id = req.transactionID ? await req.transactionID : null
  const session = id ? (payload.db as unknown as PostgresAdapter).sessions?.[String(id)] : undefined
  if (!session?.db) {
    throw new ActionError('INTERNAL', 'No hay una transacción abierta para guardar la sala.', {
      transactionID: id ?? null,
    })
  }
  return session.db as unknown as SqlExecutor
}

/**
 * La conexión para un cambio de una sola sentencia desde un hook: la de la transacción si hay una
 * (así se deshace con ella), o el pool si la escritura corre sin transacción (una sentencia sola ya
 * es atómica).
 */
export async function hookDb(payload: Payload, req: PayloadRequest): Promise<SqlExecutor> {
  if (req.transactionID) return transactionDb(payload, req)
  return payload.db.drizzle as unknown as SqlExecutor
}

/** A-44': `layout_version + 1` de un área (sin hooks de `areas`: SQL directo). */
export async function bumpAreaVersion(db: SqlExecutor, areaId: number): Promise<void> {
  await db.execute(
    sql`UPDATE areas SET layout_version = COALESCE(layout_version, 0) + 1, updated_at = now() WHERE id = ${areaId}`,
  )
}

/**
 * A-44' / AC-save-17: compare-and-swap de `areas.layout_version` en la conexión de la transacción.
 * Sube la versión en 1 y bloquea la fila hasta el commit (dos escrituras de la misma sala se ordenan
 * solas). `null` si el área no existe o la versión no coincide (el que llama decide NOT_FOUND o
 * CONFLICT). Lo usan `saveAreaLayout` (P3.T5) y las acciones de contenido (P4.T3, `room-tx.ts`).
 */
export async function casAreaVersion(
  db: SqlExecutor,
  areaId: number,
  expectedVersion: number,
): Promise<{ layoutVersion: number; slug: string } | null> {
  const rows = rowsOf<{ layout_version: string | number; slug: string | null }>(
    await db.execute(
      sql`UPDATE areas SET layout_version = layout_version + 1, updated_at = now() WHERE id = ${areaId} AND layout_version = ${expectedVersion} RETURNING layout_version, slug`,
    ),
  )
  if (rows.length === 0) return null
  return { layoutVersion: Number(rows[0].layout_version), slug: rows[0].slug ?? '' }
}
