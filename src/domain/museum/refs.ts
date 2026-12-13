/**
 * Referencias del museo hacia afuera (objetos visuales y áreas): qué cargar para validarlo, dónde
 * se usa un objeto visual (R-18), qué pasa al borrar un área (R-15) y el mensaje de error del
 * campo `hall.museum` (AC-mg-16, AC-mg-17).
 */

import type { Id } from '../types'
import type { Finishes, IssueRef, MuseumGraph, MuseumIssue } from './types'

const FINISH_KEYS = ['wall', 'floor', 'ceiling', 'runner'] as const

function finishIds(f: Partial<Finishes> | undefined): Id[] {
  if (!f) return []
  return FINISH_KEYS.map((k) => f[k]).filter((v): v is Id => typeof v === 'number')
}

/** Ids de los objetos visuales que el grafo nombra directamente (acabados, puertas, decoraciones). */
export function referencedVisuals(g: MuseumGraph): Id[] {
  const ids = new Set<Id>([
    ...finishIds(g.finishes),
    ...g.nodes.flatMap((n) => finishIds(n.finishes)),
    ...g.edges.flatMap((e) => finishIds(e.finishes)),
  ])
  for (const f of g.fixtures) if (f.visual !== undefined) ids.add(f.visual)
  return [...ids]
}

/** R-18: los lugares del museo donde se usa el objeto visual `id`. */
export function visualUsesInMuseum(g: MuseumGraph, id: Id): string[] {
  const uses: string[] = []
  if (finishIds(g.finishes).includes(id)) uses.push('acabado del museo')
  for (const n of g.nodes)
    if (finishIds(n.finishes).includes(id)) uses.push(`acabado del cruce "${n.name ?? n.id}"`)
  for (const e of g.edges)
    if (finishIds(e.finishes).includes(id)) uses.push(`acabado del tramo "${e.name ?? e.id}"`)
  for (const f of g.fixtures) {
    if (f.visual === id) uses.push(`${f.kind === 'door' ? 'puerta' : 'decoración'} "${f.id}"`)
  }
  return uses
}

/** R-15: el museo sin las puertas al área (el mismo objeto si no tenía ninguna). */
export function withoutAreaDoors(g: MuseumGraph, area: Id): MuseumGraph {
  const isDoorTo = (f: MuseumGraph['fixtures'][number]) =>
    f.kind === 'door' && 'area' in f.target && f.target.area === area
  if (!g.fixtures.some(isDoorTo)) return g
  return { ...g, fixtures: g.fixtures.filter((f) => !isDoorTo(f)) }
}

function refLabel(ref: IssueRef): string {
  if ('node' in ref) return `cruce ${ref.node}`
  if ('edge' in ref) return `tramo ${ref.edge}`
  if ('fixture' in ref) return `puerta o decoración ${ref.fixture}`
  if ('spot' in ref) return `escondite ${ref.spot}`
  if ('area' in ref) return `área ${ref.area}`
  if ('floor' in ref) return `piso ${ref.floor}`
  return ''
}

const SHOWN = 3

/** AC-mg-17: el mensaje del campo `hall.museum` cuando hay errores (los avisos no cuentan). */
export function issuesMessage(issues: MuseumIssue[]): string {
  const errors = issues.filter((i) => i.level === 'error')
  const parts = errors.slice(0, SHOWN).map((i) => {
    const where = refLabel(i.ref)
    return `${i.message} (${i.code}${where ? `, ${where}` : ''})`
  })
  const more = errors.length > SHOWN ? ` · y ${errors.length - SHOWN} más` : ''
  return `El museo no es válido: ${parts.join(' · ')}${more}`
}
