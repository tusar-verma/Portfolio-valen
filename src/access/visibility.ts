/**
 * Lectura para visitantes sin sesión (R-16, R-17): arma el filtro (`Where`) de áreas, series, estantes y obras.
 * Es el equivalente de `src/domain/visibility.ts`, pero expresado para que lo aplique la base.
 */

import type { Access, Where } from 'payload'

import { worksInPublishedSeries } from '@/domain/visibility'

/*
 * Lectura para visitantes sin sesión (R-16, R-17). El admin (req.user) lee todo (AC-dom-45).
 * Equivale a `src/domain/visibility.ts`, expresado como Where para que la API REST y la
 * Local API con `overrideAccess: false` también oculten el contenido.
 */

/** Áreas: solo las activas. */
export const readAreas: Access = ({ req }) => {
  if (req.user) return true
  // R-16
  return { status: { equals: 'active' } }
}

/** Series: solo las publicadas. */
export const readSeries: Access = ({ req }) => {
  if (req.user) return true
  // R-16
  return { status: { equals: 'published' } }
}

/** Estantes: los de áreas activas (el render filtra después su contenido). */
export const readShelves: Access = ({ req }) => {
  if (req.user) return true
  // R-16
  return { 'area.status': { equals: 'active' } }
}

/**
 * Obras: publicadas y (de un área activa o dentro de una serie publicada).
 * Los ids de las series publicadas se leen con overrideAccess y dentro de la misma transacción.
 */
export const readWorks: Access = async ({ req }) => {
  if (req.user) return true
  const series = await req.payload.find({
    collection: 'series',
    where: { status: { equals: 'published' } },
    depth: 0,
    pagination: false,
    select: { works: true },
    req,
    overrideAccess: true,
  })
  const ids = worksInPublishedSeries(
    series.docs.map((s) => ({
      id: s.id,
      status: 'published' as const,
      works: (s.works ?? []).map((w) => (typeof w === 'object' ? w.id : w)),
    })),
  )
  const inActiveArea: Where = { 'area.status': { equals: 'active' } }
  return {
    and: [
      { status: { equals: 'published' } },
      // R-16 / R-17
      ids.length > 0 ? { or: [inActiveArea, { id: { in: ids } }] } : inActiveArea,
    ],
  }
}
