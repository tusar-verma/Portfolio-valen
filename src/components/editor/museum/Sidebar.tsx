'use client'

/**
 * Columna izquierda del editor de plano (spec `plan-editor.md`, "Pantalla"):
 * - **Biblioteca:** piezas, puertas (áreas sin puerta y el depósito), decoraciones, acabados y
 *   "Sin ubicar". Se arrastran al plano; cada una tiene además un botón (sin arrastre, WCAG 2.5.7).
 * - **Problemas:** los de `validateMuseum`; un clic selecciona la pieza.
 * - **Lista:** el árbol del museo (pisos → cruces y tramos → lo que tienen), la alternativa
 *   accesible al plano.
 */

import type { DragEvent } from 'react'

import { indexOf } from '@/domain/museum/graph-index'
import { doorLabel, edgeName, floorName, nodeName } from '@/domain/museum/names'
import type {
  DoorTarget,
  Fixture,
  MuseumContext,
  MuseumGraph,
  MuseumIssue,
} from '@/domain/museum/types'
import type { MuseumVisual } from '@/server/queries/museum'

import controls from '../lib/controls.module.css'
import type { MuseumEditArea } from '@/server/museum/edit-state'
import { DRAG_MIME, type LibraryDrag, type PlanLayer } from './PlanCanvas'
import { spotLevel } from './plan-geometry'
import type { PlanAction, PlanSelection } from './reducer'
import styles from './MuseumEditor.module.css'

const STATUS_LABEL = { active: 'abierta', disabled: 'deshabilitada', archived: 'archivada' }

function dragProps(item: LibraryDrag) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify(item))
      e.dataTransfer.effectAllowed = 'copy'
    },
  }
}

const sameRef = (a: PlanSelection, b: PlanSelection) =>
  a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b)

export interface SidebarProps {
  graph: MuseumGraph
  ctx: MuseumContext
  areas: MuseumEditArea[]
  storageEnabled: boolean
  visuals: MuseumVisual[]
  unplaced: Fixture[]
  issues: MuseumIssue[]
  selection: PlanSelection
  level: number
  layer: PlanLayer
  dispatch: (a: PlanAction) => void
  /** Agregar sin arrastre: un cruce en el centro de la vista. */
  onAddNode: () => void
  /** Abrir "Agregar a la pared…" para una puerta nueva, una suelta o una decoración nueva. */
  onPlaceNew: (
    item: { kind: 'door'; target: DoorTarget } | { kind: 'decor'; visual: number; width: number },
  ) => void
  onPlaceLoose: (f: Fixture) => void
  /** "+ Escondite" sin arrastre: elegir la pared en un diálogo (P5.T7). */
  onPlaceSpot: () => void
  onSelectLevel: (level: number) => void
}

export function Sidebar(props: SidebarProps) {
  const { graph: g, ctx, areas, visuals, unplaced, issues, selection, dispatch } = props

  const doorTargets = new Set(
    g.fixtures.flatMap((f) =>
      f.kind === 'door' ? ['area' in f.target ? `a:${f.target.area}` : 'storage'] : [],
    ),
  )
  const looseTargets = new Set(
    unplaced.flatMap((f) =>
      f.kind === 'door' ? ['area' in f.target ? `a:${f.target.area}` : 'storage'] : [],
    ),
  )
  const doorless = areas.filter(
    (a) =>
      a.status !== 'archived' && !doorTargets.has(`a:${a.id}`) && !looseTargets.has(`a:${a.id}`),
  )
  const storageFree =
    props.storageEnabled && !doorTargets.has('storage') && !looseTargets.has('storage')
  const decor = visuals.filter((v) => v.category === 'decoration' || v.category === 'frame')
  const surfaces = visuals.filter((v) => v.category === 'surface' && v.surface)
  const errors = issues.filter((i) => i.level === 'error')

  const select = (ref: PlanSelection, level?: number | null) => {
    if (level !== undefined && level !== null && level !== props.level) props.onSelectLevel(level)
    dispatch({ type: 'select', selection: ref })
  }

  const ix = indexOf(g)
  const levelOfRef = (ref: MuseumIssue['ref']): number | null => {
    if ('node' in ref) return ix.node.get(ref.node)?.level ?? null
    if ('edge' in ref) {
      const e = ix.edge.get(ref.edge)
      return e ? (ix.node.get(e.a.node)?.level ?? null) : null
    }
    if ('fixture' in ref) {
      const f = g.fixtures.find((x) => x.id === ref.fixture)
      return f ? spotLevel(g, f.at) : null
    }
    if ('floor' in ref) return ref.floor
    if ('spot' in ref) {
      const m = g.mascotSpots.find((x) => x.id === ref.spot)
      return m ? spotLevel(g, m.at) : null
    }
    return null
  }

  const floors = [...g.floors].sort((a, b) => b.level - a.level)

  return (
    <div className={styles.sidebar}>
      <section aria-labelledby="lib-title" className={styles.block}>
        <h3 id="lib-title">Biblioteca</h3>

        <h4>Piezas</h4>
        <ul className={styles.cards}>
          <li>
            <button
              type="button"
              className={controls.button}
              onClick={props.onAddNode}
              {...dragProps({ kind: 'node' })}
              data-library="node"
            >
              + Cruce
            </button>
          </li>
          <li>
            <button
              type="button"
              className={controls.button}
              onClick={props.onPlaceSpot}
              {...dragProps({ kind: 'spot' })}
              data-library="spot"
            >
              + Escondite del bichito
            </button>
          </li>
        </ul>

        <h4>Puertas</h4>
        {doorless.length === 0 && !storageFree ? (
          <p className={styles.muted}>Todas las áreas tienen su puerta.</p>
        ) : (
          <ul className={styles.cards}>
            {doorless.map((a) => (
              <li key={a.id} data-library-door={a.slug}>
                <button
                  type="button"
                  className={controls.button}
                  onClick={() => props.onPlaceNew({ kind: 'door', target: { area: a.id } })}
                  {...dragProps({ kind: 'door', target: { area: a.id } })}
                >
                  {a.name} <span className={styles.muted}>({STATUS_LABEL[a.status]})</span>
                </button>
                {a.status === 'active' ? <span className={styles.warn}> sin puerta</span> : null}
              </li>
            ))}
            {storageFree ? (
              <li data-library-door="deposito">
                <button
                  type="button"
                  className={controls.button}
                  onClick={() => props.onPlaceNew({ kind: 'door', target: { storage: true } })}
                  {...dragProps({ kind: 'door', target: { storage: true } })}
                >
                  Depósito
                </button>
              </li>
            ) : null}
          </ul>
        )}

        <h4>Decoraciones</h4>
        {decor.length === 0 ? (
          <p className={styles.muted}>No hay decoraciones ni cuadros cargados.</p>
        ) : (
          <ul className={styles.cards}>
            {decor.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  className={controls.button}
                  onClick={() => props.onPlaceNew({ kind: 'decor', visual: v.id, width: 150 })}
                  {...dragProps({ kind: 'decor', visual: v.id, width: 150 })}
                >
                  {v.name}
                </button>
              </li>
            ))}
          </ul>
        )}

        <h4>Acabados</h4>
        {surfaces.length === 0 ? (
          <p className={styles.muted}>No hay acabados cargados.</p>
        ) : (
          <ul className={styles.cards}>
            {surfaces.map((v) => (
              <li
                key={v.id}
                {...dragProps({ kind: 'finish', visual: v.id, surface: v.surface!.kind })}
                className={styles.chip}
              >
                {v.name} <span className={styles.muted}>({v.surface!.kind})</span>
              </li>
            ))}
          </ul>
        )}

        {unplaced.length > 0 ? (
          <>
            <h4>Sin ubicar ({unplaced.length})</h4>
            <ul className={styles.cards} data-unplaced>
              {unplaced.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    className={controls.button}
                    aria-pressed={sameRef(selection, { fixture: f.id })}
                    onClick={() => {
                      select({ fixture: f.id })
                      props.onPlaceLoose(f)
                    }}
                    {...(f.kind === 'door' ? dragProps({ kind: 'unplaced', id: f.id }) : {})}
                  >
                    {f.kind === 'door'
                      ? doorLabel(f, ctx)
                      : (visuals.find((v) => v.id === f.visual)?.name ?? 'Decoración')}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section aria-labelledby="problems-title" className={styles.block} data-problems>
        <h3 id="problems-title">
          Problemas ({issues.length}){errors.length ? ` · ${errors.length} para resolver` : ''}
        </h3>
        {issues.length === 0 ? (
          <p className={styles.muted}>Sin problemas.</p>
        ) : (
          <ul className={styles.problems}>
            {issues.map((i, k) => (
              <li key={k} data-level={i.level}>
                <button
                  type="button"
                  className={styles.linkish}
                  onClick={() => {
                    const ref = i.ref
                    if ('graph' in ref || 'area' in ref) return
                    if ('floor' in ref) select({ floor: ref.floor })
                    else select(ref as PlanSelection, levelOfRef(ref))
                  }}
                >
                  <span className={styles.issueLevel}>
                    {i.level === 'error' ? 'Error' : 'Aviso'}
                  </span>{' '}
                  {i.message}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="tree-title" className={styles.block}>
        <h3 id="tree-title">Lista</h3>
        <ul className={styles.tree} data-tree>
          {floors.map((f) => (
            <li key={f.level}>
              <button
                type="button"
                className={styles.treeItem}
                aria-pressed={sameRef(selection, { floor: f.level })}
                onClick={() => select({ floor: f.level }, f.level)}
              >
                {floorName(g, f.level)}
              </button>
              <ul>
                {g.nodes
                  .filter((n) => n.level === f.level)
                  .map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        className={styles.treeItem}
                        aria-pressed={sameRef(selection, { node: n.id })}
                        data-tree-node={n.id}
                        onClick={() => select({ node: n.id }, f.level)}
                      >
                        Cruce: {nodeName(g, n)}
                        {g.entry.node === n.id ? ' (entrada)' : ''}
                      </button>
                    </li>
                  ))}
                {g.edges
                  .filter((e) => ix.node.get(e.a.node)?.level === f.level)
                  .map((e) => (
                    <li key={e.id}>
                      <button
                        type="button"
                        className={styles.treeItem}
                        aria-pressed={sameRef(selection, { edge: e.id })}
                        data-tree-edge={e.id}
                        onClick={() => select({ edge: e.id }, f.level)}
                      >
                        {e.kind === 'stairs'
                          ? 'Escalera'
                          : e.kind === 'curve'
                            ? 'Curva'
                            : 'Pasillo'}
                        : {edgeName(g, e)}
                      </button>
                      <ul>
                        {g.fixtures
                          .filter((x) => 'edge' in x.at && x.at.edge === e.id)
                          .map((x) => (
                            <li key={x.id}>
                              <button
                                type="button"
                                className={styles.treeItem}
                                aria-pressed={sameRef(selection, { fixture: x.id })}
                                data-tree-fixture={x.id}
                                onClick={() => select({ fixture: x.id }, f.level)}
                              >
                                {x.kind === 'door'
                                  ? `Puerta: ${doorLabel(x, ctx)}`
                                  : `Decoración: ${visuals.find((v) => v.id === x.visual)?.name ?? x.id}`}
                              </button>
                            </li>
                          ))}
                      </ul>
                    </li>
                  ))}
                {g.fixtures
                  .filter((x) => 'node' in x.at && spotLevel(g, x.at) === f.level)
                  .map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        className={styles.treeItem}
                        aria-pressed={sameRef(selection, { fixture: x.id })}
                        data-tree-fixture={x.id}
                        onClick={() => select({ fixture: x.id }, f.level)}
                      >
                        {x.kind === 'door'
                          ? `Puerta: ${doorLabel(x, ctx)}`
                          : `Decoración: ${visuals.find((v) => v.id === x.visual)?.name ?? x.id}`}
                      </button>
                    </li>
                  ))}
                {g.mascotSpots
                  .filter((m) => spotLevel(g, m.at) === f.level)
                  .map((m, i) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className={styles.treeItem}
                        aria-pressed={sameRef(selection, { spot: m.id })}
                        data-tree-spot={m.id}
                        onClick={() => select({ spot: m.id }, f.level)}
                      >
                        Escondite {i + 1}
                      </button>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
