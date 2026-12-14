/**
 * Lo que dibuja `MuseumPlan` (museum-view.md → "Plano alternativo"), sin React: los pisos de arriba
 * hacia abajo, cada uno con su plano (`planOf`) y la lista de salas en orden de recorrido desde la
 * entrada.
 */

import type { FloorPlan } from '@/domain/museum/plan'
import { planOf } from '@/domain/museum/plan'
import { entryPosition } from '@/domain/museum/rails'
import { routeTo } from '@/domain/museum/route'
import type { MuseumContext, MuseumGraph } from '@/domain/museum/types'

export interface PlanDoorLink {
  fixture: string
  name: string
  href: string
  visible: boolean
}

export interface PlanFloorView {
  plan: FloorPlan
  /** Puertas del piso con su link, en orden de recorrido desde la entrada. */
  rooms: Array<PlanDoorLink & { distance: number }>
}

/** Puertas sin camino quedan al final (no pasa en un museo válido). */
export function planFloors(
  g: MuseumGraph,
  ctx: MuseumContext,
  doors: PlanDoorLink[],
): PlanFloorView[] {
  const start = entryPosition(g)
  const byId = new Map(doors.map((d) => [d.fixture, d]))
  const levels = [...g.floors].map((f) => f.level).sort((a, b) => b - a)
  return levels.map((level) => {
    const plan = planOf(g, ctx, level)
    const rooms = plan.doors
      .flatMap((d) => {
        const link = byId.get(d.id)
        if (!link) return []
        const distance = routeTo(g, start, d.id)?.length ?? Number.POSITIVE_INFINITY
        return [{ ...link, distance }]
      })
      .sort((a, b) => a.distance - b.distance)
    return { plan, rooms }
  })
}

/** viewBox del SVG de un piso, con margen para las cartelas. */
export function viewBox(plan: FloorPlan, pad = 400): string {
  const { x0, x1, z0, z1 } = plan.bounds
  return `${x0 - pad} ${z0 - pad} ${x1 - x0 + 2 * pad} ${z1 - z0 + 2 * pad}`
}
