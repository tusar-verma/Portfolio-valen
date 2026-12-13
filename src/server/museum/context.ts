/**
 * `MuseumContext` desde la base: lo que el dominio necesita saber de afuera del grafo (áreas con su
 * estado y su puerta, el depósito y los objetos visuales que el museo usa, con su proporción).
 * Siempre con `req` (misma transacción) y sin control de acceso: lo usan la validación del campo
 * `hall.museum`, los hooks y las acciones.
 */

import type { Payload, PayloadRequest } from 'payload'

import { referencedVisuals } from '@/domain/museum/refs'
import type { MuseumContext, MuseumGraph, SurfaceKind } from '@/domain/museum/types'
import type { AreaStatus } from '@/domain/types'
import { relId } from '@/hooks/relId'

type Doc = Record<string, unknown>

type MediaDims = { width?: number | null; height?: number | null }

/** alto / ancho del estado `idle` (o del primero), si su medio tiene medidas. */
export function visualAspect(states: unknown): number | undefined {
  const list = (Array.isArray(states) ? states : []) as { name?: string; media?: unknown }[]
  const state = list.find((s) => s.name === 'idle') ?? list[0]
  const media = state?.media as MediaDims | number | null | undefined
  if (!media || typeof media !== 'object' || !media.width || !media.height) return undefined
  return media.height / media.width
}

export async function loadMuseumContext(
  payload: Payload,
  graph: MuseumGraph,
  req?: PayloadRequest,
): Promise<MuseumContext> {
  const [areaRes, storage] = await Promise.all([
    payload.find({
      collection: 'areas',
      depth: 0,
      pagination: false,
      select: { name: true, status: true, door: true },
      overrideAccess: true,
      req,
    }),
    payload.findGlobal({
      slug: 'storage',
      depth: 0,
      select: { enabled: true, door: true },
      overrideAccess: true,
      req,
    }),
  ])
  const areas = (areaRes.docs as unknown as Doc[]).map((a) => ({
    id: a.id as number,
    name: String(a.name ?? ''),
    status: (a.status ?? 'disabled') as AreaStatus,
    door: relId(a.door),
  }))
  const storageDoor = relId((storage as unknown as Doc).door)

  const visualIds = new Set([
    ...referencedVisuals(graph),
    ...areas.flatMap((a) => (a.door === null ? [] : [a.door])),
    ...(storageDoor === null ? [] : [storageDoor]),
  ])
  const visualRes = visualIds.size
    ? await payload.find({
        collection: 'visual-objects',
        where: { id: { in: [...visualIds] } },
        depth: 1,
        pagination: false,
        select: { category: true, status: true, surface: true, states: true },
        overrideAccess: true,
        req,
      })
    : { docs: [] }

  const visuals = (visualRes.docs as unknown as Doc[]).map((v) => {
    const surface = v.surface as { kind?: SurfaceKind | null; repeat?: number | null } | undefined
    return {
      id: v.id as number,
      category: String(v.category),
      ...(surface?.kind ? { surface: { kind: surface.kind, repeat: surface.repeat ?? 240 } } : {}),
      aspect: visualAspect(v.states),
      archived: v.status === 'archived',
    }
  })

  return {
    areas,
    storage: { enabled: Boolean((storage as unknown as Doc).enabled), door: storageDoor },
    visuals,
  }
}
