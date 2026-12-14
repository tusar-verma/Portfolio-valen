/**
 * Consulta del bichito (spec `mascot.md`, P5.T8): el global `mascot` (dibujo, frases, tiempos,
 * tamaño, sonidos) y los escondites de una escena 2D (la entrada o un área). La usa `MascotSlot`,
 * con su propia caché: las páginas no cambian por tener bichito.
 */

import type { Payload } from 'payload'

import { normalizeMascotConfig, type MascotConfig } from '@/domain/mascot'
import { relId } from '@/hooks/relId'
import { tag } from '@/lib/cache-tags'

import { fetchVisuals, isDrawable, unique, type LoadResult, type MediaView } from './shared'

export type MascotSide = 'left' | 'right' | 'bottom'

export interface MascotSpotView {
  id: string
  /** % del ancho de la escena */
  x: number
  /** % del alto de la escena */
  y: number
  side: MascotSide
}

export interface MascotImage {
  url: string
  /** Primer cuadro fijo (movimiento reducido); `null` si no es animado. */
  poster: string | null
}

export interface MascotData {
  config: MascotConfig
  /** % del ancho de la escena (4–20). */
  size: number
  /** `peek` y `flee` caen a `idle` si faltan (`flee` null: se esconde sin dibujo aparte). */
  images: { idle: MascotImage; peek: MascotImage; flee: MascotImage | null }
  sounds: string[]
}

/** `museum`: los escondites viven en el grafo (`hall.museum.mascotSpots`), no acá. */
export type MascotPlace = { kind: 'entrance' } | { kind: 'area'; id: number } | { kind: 'museum' }

const SIDES: readonly MascotSide[] = ['left', 'right', 'bottom']

/** Escondites guardados → vista (descarta los rotos). El id es estable por posición en la lista. */
export function mascotSpotsOf(raw: unknown): MascotSpotView[] {
  if (!Array.isArray(raw)) return []
  const out: MascotSpotView[] = []
  raw.forEach((s: Record<string, unknown> | null, i) => {
    if (!s || typeof s.x !== 'number' || typeof s.y !== 'number') return
    const side = SIDES.includes(s.side as MascotSide) ? (s.side as MascotSide) : 'bottom'
    out.push({ id: typeof s.id === 'string' && s.id ? s.id : `e${i}`, x: s.x, y: s.y, side })
  })
  return out
}

const image = (m: MediaView | undefined): MascotImage | null =>
  m?.url ? { url: m.sizes.detail?.url ?? m.url, poster: m.poster?.url ?? null } : null

/**
 * D-10: `data` es `null` si el bichito está apagado (global o escena), si la escena no tiene
 * escondites o si el dibujo no está cargado. Las etiquetas valen igual: prenderlo invalida.
 */
export async function loadMascot(
  payload: Payload,
  place: MascotPlace,
): Promise<LoadResult<{ mascot: MascotData; spots: MascotSpotView[] }>> {
  const [global, scene] = await Promise.all([
    payload.findGlobal({ slug: 'mascot', depth: 1, overrideAccess: false }),
    place.kind === 'museum'
      ? payload.findGlobal({
          slug: 'hall',
          depth: 0,
          select: { mascotEnabled: true },
          overrideAccess: false,
        })
      : place.kind === 'entrance'
        ? payload.findGlobal({
            slug: 'entrance',
            depth: 0,
            select: { mascotSpots: true, mascotEnabled: true },
            overrideAccess: false,
          })
        : payload
            .findByID({
              collection: 'areas',
              id: place.id,
              depth: 0,
              select: { mascotSpots: true, mascotEnabled: true },
              overrideAccess: false,
              disableErrors: true,
            })
            .then((d) => d ?? null),
  ])
  const visualId = relId(global.visual)
  const tags = unique([
    'mascot',
    place.kind === 'area' ? tag.area(place.id) : place.kind === 'entrance' ? 'entrance' : 'hall',
    ...(visualId !== null ? [tag.visual(visualId)] : []),
  ])
  const spots =
    scene && 'mascotSpots' in scene ? mascotSpotsOf(scene.mascotSpots) : ([] as MascotSpotView[])
  const needsSpots = place.kind !== 'museum'
  const sceneOn = scene?.mascotEnabled !== false
  if (
    global.enabled === false ||
    !sceneOn ||
    (needsSpots && spots.length === 0) ||
    visualId === null
  ) {
    return { data: null, tags }
  }

  const visual = (await fetchVisuals(payload, [visualId])).get(visualId)
  if (!isDrawable(visual) || visual.status === 'archived') return { data: null, tags }
  const state = (name: string) => visual.states.find((s) => s.name === name)?.media
  const idle = image(state('idle') ?? visual.states[0]?.media)
  if (!idle) return { data: null, tags }
  const mediaTags = visual.states.map((s) => tag.media(s.media.id))

  const sounds = (global.sounds ?? [])
    .map((s) => (typeof s.file === 'object' && s.file ? s.file.url : null))
    .filter((u): u is string => !!u)

  return {
    data: {
      mascot: {
        config: normalizeMascotConfig({
          minDelay: global.minDelay,
          maxDelay: global.maxDelay,
          chance: global.chance,
          phrases: (global.phrases ?? []).map((p) => p.text),
        }),
        size: Math.min(20, Math.max(4, global.size ?? 8)),
        images: { idle, peek: image(state('peek')) ?? idle, flee: image(state('flee')) },
        sounds,
      },
      spots,
    },
    tags: unique([...tags, ...mediaTags]),
  }
}
