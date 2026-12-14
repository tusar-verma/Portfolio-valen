/**
 * Lo que `validateEntranceScene` necesita de la base (spec `entrance-editor.md`, paso 4): estado y
 * proporción de cada dibujo, las áreas por slug y si el depósito está prendido. Con `req`, dentro
 * de la transacción del guardado.
 */

import type { Payload, PayloadRequest } from 'payload'

import type { EntranceDoc, SceneContext } from '@/domain/scene'
import { relId } from '@/hooks/relId'

type Doc = Record<string, unknown>

/** Ancho ÷ alto del estado `idle` (o el primero), como lo dibuja `AnimatedObject`. */
export function idleRatio(
  states: Array<{ name?: string | null; media?: unknown }> | null | undefined,
  media: Map<number, { width: number | null; height: number | null }>,
): number | null {
  const list = states ?? []
  const idle = list.find((s) => s.name === 'idle') ?? list[0]
  const id = relId(idle?.media)
  const m = id === null ? undefined : media.get(id)
  return m?.width && m.height ? m.width / m.height : null
}

export async function loadSceneContext(
  payload: Payload,
  doc: EntranceDoc,
  req?: PayloadRequest,
): Promise<SceneContext> {
  const ids = [...new Set(doc.scene.layers.flatMap((l) => l.objects.map((o) => o.visual)))]
  const withReq = req ? { req } : {}
  const [visualRes, areaRes, storage] = await Promise.all([
    ids.length
      ? payload.find({
          collection: 'visual-objects',
          where: { id: { in: ids } },
          depth: 0,
          pagination: false,
          select: { status: true, states: true },
          overrideAccess: true,
          ...withReq,
        })
      : Promise.resolve({ docs: [] }),
    payload.find({
      collection: 'areas',
      depth: 0,
      pagination: false,
      select: { slug: true, status: true },
      overrideAccess: true,
      ...withReq,
    }),
    payload.findGlobal({
      slug: 'storage',
      depth: 0,
      select: { enabled: true },
      overrideAccess: true,
      ...withReq,
    }),
  ])
  const visuals = visualRes.docs as unknown as Array<{
    id: number
    status?: string | null
    states?: Array<{ name?: string | null; media?: unknown }> | null
  }>
  const mediaIds = visuals.flatMap((v) => (v.states ?? []).map((s) => relId(s.media)))
  const mediaRes = mediaIds.length
    ? await payload.find({
        collection: 'media',
        where: { id: { in: mediaIds.filter((m): m is number => m !== null) } },
        depth: 0,
        pagination: false,
        select: { width: true, height: true },
        overrideAccess: true,
        ...withReq,
      })
    : { docs: [] }
  const media = new Map(
    (
      mediaRes.docs as unknown as Array<{
        id: number
        width?: number | null
        height?: number | null
      }>
    ).map((m) => [m.id, { width: m.width ?? null, height: m.height ?? null }]),
  )
  return {
    visuals: new Map(
      visuals.map((v) => [
        v.id,
        {
          status: v.status === 'archived' ? ('archived' as const) : ('active' as const),
          ratio: idleRatio(v.states, media),
        },
      ]),
    ),
    areas: new Map(
      (areaRes.docs as unknown as Doc[]).map((a) => [
        String(a.slug ?? ''),
        { status: String(a.status ?? '') },
      ]),
    ),
    storageEnabled: Boolean((storage as unknown as Doc).enabled),
  }
}
