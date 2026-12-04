/** Spike P2.T0 (temporal): lectura de un área por slug como visitante (R-16). SIN `'use cache'` (AC-pub-19). */

import type { Payload } from 'payload'

export interface SpikeArea {
  id: number
  name: string
  layoutVersion: number
}

export async function loadAreaBySlug(payload: Payload, slug: string): Promise<SpikeArea | null> {
  const res = await payload.find({
    collection: 'areas',
    where: { slug: { equals: slug } },
    depth: 0,
    limit: 1,
    overrideAccess: false, // visitante: solo áreas activas (R-16)
  })
  const area = res.docs[0]
  if (!area) return null
  return { id: area.id, name: area.name, layoutVersion: area.layoutVersion ?? 0 }
}
