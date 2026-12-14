/**
 * Estado del editor de plano (spec `plan-editor.md`, "Datos del editor"), sin caché (Draft Mode):
 * el museo (o el provisorio, marcado como sin guardar), su versión, todas las áreas no archivadas
 * con su slug, y la biblioteca de objetos visuales (puertas, decoraciones, cuadros y acabados).
 */

import type { Payload } from 'payload'

import type { MuseumContext, MuseumGraph, MuseumIssue } from '@/domain/museum/types'
import type { User } from '@/payload-types'
import {
  loadMuseum,
  toMuseumVisual,
  type MuseumDoorLink,
  type MuseumVisual,
} from '@/server/queries/museum'
import { fetchVisuals, isDrawable } from '@/server/queries/shared'

export interface MuseumEditArea {
  id: number
  name: string
  slug: string
  status: 'active' | 'disabled' | 'archived'
}

export interface MuseumEditState {
  graph: MuseumGraph
  layoutVersion: number
  /** No había museo guardado: es el provisorio (`seedMuseum`). */
  generated: boolean
  ctx: MuseumContext
  areas: MuseumEditArea[]
  storageEnabled: boolean
  /** Los dibujos del museo y de la biblioteca (para la vista 3D y las miniaturas). */
  visuals: MuseumVisual[]
  doors: MuseumDoorLink[]
  issues: MuseumIssue[]
}

const LIBRARY = ['door', 'decoration', 'frame', 'surface'] as const

export async function loadMuseumEditState(
  payload: Payload,
  user: User & { collection: 'users' },
): Promise<MuseumEditState> {
  const viewer = { kind: 'editor' as const, user: user as unknown as Record<string, unknown> }
  const [{ data }, areaRes, libRes] = await Promise.all([
    loadMuseum(payload, {}, viewer),
    payload.find({
      collection: 'areas',
      depth: 0,
      pagination: false,
      sort: 'createdAt',
      where: { status: { not_equals: 'archived' } },
      select: { name: true, slug: true, status: true },
      overrideAccess: false,
      user,
    }),
    payload.find({
      collection: 'visual-objects',
      depth: 0,
      pagination: false,
      where: {
        and: [{ category: { in: [...LIBRARY] } }, { status: { not_equals: 'archived' } }],
      },
      select: { surface: true },
      overrideAccess: false,
      user,
    }),
  ])
  /* c8 ignore next -- loadMuseum siempre devuelve datos */
  if (!data) throw new Error('museum-not-loaded')

  // biblioteca: lo que el museo todavía no usa
  const known = new Set(data.visuals.map((v) => v.id))
  const libDocs = libRes.docs as unknown as Array<{ id: number; surface?: Record<string, unknown> }>
  const missing = libDocs.filter((d) => !known.has(d.id))
  const extra = await fetchVisuals(
    payload,
    missing.map((d) => d.id),
  )
  const surfaceOf = new Map(libDocs.map((d) => [d.id, d.surface]))
  const library = [...extra.values()]
    .filter(isDrawable)
    .map((v) => toMuseumVisual(v, surfaceOf.get(v.id)))
  const visuals = [...data.visuals, ...library]

  return {
    graph: data.graph,
    layoutVersion: data.layoutVersion,
    generated: data.generated,
    ctx: {
      ...data.ctx,
      visuals: visuals.map((v) => ({
        id: v.id,
        category: v.category,
        ...(v.surface ? { surface: v.surface } : {}),
        ...(v.aspect ? { aspect: v.aspect } : {}),
      })),
    },
    areas: (areaRes.docs as unknown as MuseumEditArea[]).map((a) => ({
      id: a.id,
      name: String(a.name ?? ''),
      slug: String(a.slug ?? ''),
      status: a.status ?? 'disabled',
    })),
    storageEnabled: data.ctx.storage.enabled,
    visuals,
    doors: data.doors,
    issues: data.issues,
  }
}
