/**
 * Repara los layouts que dejó una versión ANTERIOR del seed de provisorios (ajuste 2026-12-05,
 * ADR 0004: `y` pasó de "borde de arriba" a "base" del objeto).
 *
 * Regla de oro: conservador e idempotente. Un valor se reescribe solo si es EXACTAMENTE el que
 * escribió el seed viejo; si el artista lo tocó (aunque sea un decimal), no se toca. Con los valores
 * nuevos no hay nada que reparar, así que correrlo dos veces no hace nada la segunda.
 */
import type { Payload } from 'payload'

import { HALL_STRIP_Y } from '../../src/domain/hall'
import { slugify } from '../../src/domain/slug'
import { findOne, writeOpts, type Report } from './seed-lib'

/** Lo que escribía el seed viejo (y su valor nuevo). Exportado para los tests. */
export const OLD = {
  facade: { x: 0, y: 0, width: 100, z: 0 },
  entranceDoor: { x: 42, y: 38, width: 16, z: 1, link: '/museo' },
  hallY: 52,
  /** `x` de cada área del seed: Pintura 18, Dibujo 56; ancho 12. */
  areaX: { Pintura: 18, Dibujo: 56 } as Record<string, number>,
  areaWidth: 12,
  storage: { x: 84, y: 52, width: 10, z: 1, layer: 0 },
  /** El seed de la Fase 1 ponía la serie en y=4, pisando la cartela de las obras de arriba. */
  seriesGrid: { x: 0, y: 4, w: 24, h: 4 },
}
export const NEW = {
  facadeY: 100,
  entranceDoorY: 90,
  hallY: HALL_STRIP_Y,
  storageWidth: 12,
  seriesY: 6,
}

type Obj = Record<string, unknown>
const sameFields = (o: Obj, expected: Obj) =>
  Object.entries(expected).every(([k, v]) => (o[k] ?? undefined) === v)

/** Dibujos viejos (cápsula / arco redondeado) y su reemplazo rectangular, por marca de `media.credit`. */
export const OLD_DOOR_FILES = { idle: 'door-idle.webp', hover: 'door-hover.webp' } as const
export const OLD_FACADE_FILE = 'entrance-facade.webp'
const mediaMark = (file: string) => `Provisorio V-09 · ${file}`

interface ArtSwap {
  state: 'idle' | 'hover'
  oldFile: string
  newFile: string
  newId: number
}

/**
 * Cada estado del objeto visual provisorio que SIGUE apuntando al medio provisorio viejo pasa al
 * nuevo. Si el artista cambió el dibujo de ese estado (otro medio), no se toca.
 */
async function repointArt(
  payload: Payload,
  visualId: number,
  visualName: string,
  swaps: ArtSwap[],
  report: Report,
): Promise<void> {
  const doc = (await payload.findByID({
    collection: 'visual-objects',
    id: visualId,
    depth: 0,
    overrideAccess: true,
  })) as unknown as { states?: Array<{ name?: string; media?: unknown } & Obj> }
  let changed = false
  const next: NonNullable<typeof doc.states> = []
  for (const state of doc.states ?? []) {
    const swap = swaps.find((s) => s.state === state.name)
    const old = swap ? await findOne(payload, 'media', 'credit', mediaMark(swap.oldFile)) : null
    if (swap && old && state.media === old.id) {
      changed = true
      report.repaired.push(`visual:${visualName} ${swap.state} ${swap.oldFile} -> ${swap.newFile}`)
      next.push({ ...state, media: swap.newId })
    } else {
      next.push(state)
    }
  }
  if (changed) {
    await payload.update({
      collection: 'visual-objects',
      id: visualId,
      data: { states: next },
      ...writeOpts(),
    } as never)
  }
}

export async function repairLegacyLayout(
  payload: Payload,
  ids: {
    facade: number
    door: number
    series: number
    /** Medios NUEVOS de la puerta rectangular (door-rect-*.webp). */
    doorIdle: number
    doorHover: number
    /** Medio NUEVO de la fachada con la entrada rectangular. */
    facadeMedia: number
  },
  report: Report,
): Promise<void> {
  const opts = writeOpts

  // --- entrada: fachada y puerta del museo -------------------------------------
  const entrance = (await payload.findGlobal({
    slug: 'entrance',
    depth: 0,
    overrideAccess: true,
  })) as unknown as { scene?: { layers?: Array<{ objects?: Obj[] } & Obj> } }
  let entranceChanged = false
  const layers = (entrance.scene?.layers ?? []).map((layer) => ({
    ...layer,
    objects: (layer.objects ?? []).map((o) => {
      if (o.visual === ids.facade && !o.link && sameFields(o, OLD.facade)) {
        entranceChanged = true
        report.repaired.push('entrance:facade y 0 -> 100')
        return { ...o, y: NEW.facadeY }
      }
      if (o.visual === ids.door && sameFields(o, OLD.entranceDoor)) {
        entranceChanged = true
        report.repaired.push('entrance:door y 38 -> 90')
        return { ...o, y: NEW.entranceDoorY }
      }
      return o
    }),
  }))
  if (entranceChanged) {
    await payload.updateGlobal({
      slug: 'entrance',
      data: { scene: { ...entrance.scene, layers } },
      ...opts(),
    } as never)
  }

  // --- arte de la puerta provisoria: de la cápsula redondeada a la rectangular --------------
  await repointArt(
    payload,
    ids.door,
    'Puerta provisoria',
    [
      {
        state: 'idle',
        oldFile: OLD_DOOR_FILES.idle,
        newFile: 'door-rect-idle.webp',
        newId: ids.doorIdle,
      },
      {
        state: 'hover',
        oldFile: OLD_DOOR_FILES.hover,
        newFile: 'door-rect-hover.webp',
        newId: ids.doorHover,
      },
    ],
    report,
  )
  await repointArt(
    payload,
    ids.facade,
    'Fachada provisoria',
    [
      {
        state: 'idle',
        oldFile: OLD_FACADE_FILE,
        newFile: 'entrance-facade-rect.webp',
        newId: ids.facadeMedia,
      },
    ],
    report,
  )

  // --- puertas de las áreas ----------------------------------------------------
  for (const [name, x] of Object.entries(OLD.areaX)) {
    const area = (await findOne(payload, 'areas', 'slug', slugify(name))) as {
      id: number
      hallPlacement?: Obj
    } | null
    if (!area) continue
    const full = await payload.findByID({
      collection: 'areas',
      id: area.id,
      depth: 0,
      overrideAccess: true,
    })
    const hp = full.hallPlacement as Obj | undefined
    if (hp && sameFields(hp, { x, y: OLD.hallY, width: OLD.areaWidth, z: 1, layer: 0 })) {
      await payload.update({
        collection: 'areas',
        id: area.id,
        data: { hallPlacement: { ...hp, y: NEW.hallY } },
        ...opts(),
      } as never)
      report.repaired.push(`area:${name} hallPlacement y 52 -> ${NEW.hallY}`)
    }
  }

  // --- puerta del depósito -----------------------------------------------------
  const storage = (await payload.findGlobal({
    slug: 'storage',
    depth: 0,
    overrideAccess: true,
  })) as unknown as { hallPlacement?: Obj }
  if (storage.hallPlacement && sameFields(storage.hallPlacement, OLD.storage)) {
    await payload.updateGlobal({
      slug: 'storage',
      data: {
        hallPlacement: { ...storage.hallPlacement, y: NEW.hallY, width: NEW.storageWidth },
      },
      ...opts(),
    } as never)
    report.repaired.push(`storage hallPlacement y 52 -> ${NEW.hallY}, width 10 -> 12`)
  }

  // --- estante de la serie: bajarlo de y=4 a y=6 (no pisar la cartela de las obras) ---
  const shelves = await payload.find({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'series' } }, { series: { equals: ids.series } }] },
    depth: 1,
    pagination: false,
    overrideAccess: true,
  })
  for (const shelf of shelves.docs) {
    const area = shelf.area as { slug?: string; name?: string } | number
    const areaSlug = typeof area === 'object' ? area.slug : undefined
    if (areaSlug !== slugify('Pintura') && areaSlug !== slugify('Dibujo')) continue
    if (!sameFields(shelf.grid as Obj, OLD.seriesGrid)) continue
    try {
      await payload.update({
        collection: 'shelves',
        id: shelf.id,
        data: { grid: { ...(shelf.grid as Obj), y: NEW.seriesY } },
        ...opts(),
      } as never)
      report.repaired.push(`shelf:Estudios de color (${areaSlug}) y 4 -> ${NEW.seriesY}`)
    } catch (err) {
      // p. ej. el artista ya puso algo en esas celdas: se deja como está y se avisa
      report.skipped.push(`repair-failed:shelf:${areaSlug} (${(err as Error).message})`)
    }
  }
}
