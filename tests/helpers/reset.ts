/** Helper de integración: vacía las tablas de contenido y reinicia ids entre tests (no toca `users`). */

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

/** Tablas de contenido (no users): se vacían entre tests. */
const CONTENT_TABLES = [
  'shelves',
  'series',
  'works',
  'areas',
  'visual_objects',
  'tags',
  'media',
  'audio',
]

/** Vacía el contenido (y el museo 3D) y reinicia los ids. Las `_rels` y hijas caen por CASCADE. */
export async function resetContent(payload: Payload): Promise<void> {
  const tables = CONTENT_TABLES.map((t) => `"${t}"`).join(', ')
  await payload.db.drizzle.execute(sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`))
  // `hall.museum` nombra áreas y objetos visuales por id: sin vaciarlo quedaría apuntando a filas
  // que ya no existen (o a otras, con los ids reiniciados).
  await payload.db.drizzle.execute(sql.raw(`UPDATE "hall" SET "museum" = NULL`))
}
