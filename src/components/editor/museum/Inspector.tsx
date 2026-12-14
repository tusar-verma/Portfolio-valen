'use client'

/**
 * Inspector del editor de plano (spec `plan-editor.md`): campos numéricos para todo lo que se hace
 * arrastrando (WCAG 2.5.7) y las acciones de lo seleccionado. Con nada seleccionado: los acabados
 * del museo. Incluye los diálogos "Agregar a la pared…" y "Unir".
 */

import { useState, type ReactNode } from 'react'

import { MAX_BEND, MIN_BEND, SIDES } from '@/domain/museum/constants'
import { indexOf } from '@/domain/museum/graph-index'
import { doorLabel, edgeName, floorName, nodeName } from '@/domain/museum/names'
import type {
  Decor,
  DecorMount,
  Finishes,
  Fixture,
  FloorSpot,
  MuseumContext,
  MuseumGraph,
  Side,
  SurfaceKind,
  WallSpot,
} from '@/domain/museum/types'
import type { MuseumVisual } from '@/server/queries/museum'

import controls from '../lib/controls.module.css'
import { ModalDialog } from '../lib/ModalDialog'
import { freeSides } from './plan-geometry'
import type { PlanAction, PlanSelection } from './reducer'
import styles from './MuseumEditor.module.css'

export const SIDE_LABEL: Record<Side, string> = { N: 'norte', E: 'este', S: 'sur', W: 'oeste' }
const SURFACE_LABEL: Record<SurfaceKind, string> = {
  wall: 'Paredes',
  floor: 'Piso',
  ceiling: 'Techo',
  runner: 'Alfombra',
}
const MOUNT_LABEL: Record<DecorMount, string> = {
  wall: 'En la pared',
  floor: 'Parada en el piso',
  floorFlat: 'Apoyada en el piso',
  ceiling: 'Colgada del techo',
  ceilingFlat: 'Pegada al techo',
}

interface Common {
  graph: MuseumGraph
  ctx: MuseumContext
  visuals: MuseumVisual[]
  dispatch: (a: PlanAction) => void
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
    </label>
  )
}

/** Número que se aplica al salir del campo o con Enter (una entrada del historial). */
function NumberField({
  label,
  value,
  onCommit,
  step = 1,
  min,
  max,
}: {
  label: string
  value: number
  onCommit: (v: number) => void
  step?: number
  min?: number
  max?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Number(draft.replace(',', '.'))
    setDraft(null)
    if (Number.isFinite(n) && n !== value) onCommit(n)
  }
  return (
    <Field label={label}>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
    </Field>
  )
}

function TextField({
  label,
  value,
  onCommit,
}: {
  label: string
  value: string
  onCommit: (v: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    if (draft !== value) onCommit(draft)
  }
  return (
    <Field label={label}>
      <input
        type="text"
        value={draft ?? value}
        maxLength={80}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
    </Field>
  )
}

function FinishFields({
  finishes,
  visuals,
  inherit,
  onChange,
}: {
  finishes: Partial<Finishes> | undefined
  visuals: MuseumVisual[]
  inherit: boolean
  onChange: (kind: SurfaceKind, visual: number | null) => void
}) {
  return (
    <fieldset className={styles.fieldset}>
      <legend>{inherit ? 'Acabados de esta pieza' : 'Acabados del museo'}</legend>
      {(['wall', 'floor', 'ceiling', 'runner'] as const).map((kind) => {
        const options = visuals.filter((v) => v.surface?.kind === kind)
        const current = finishes?.[kind]
        return (
          <Field key={kind} label={SURFACE_LABEL[kind]}>
            <select
              value={current === undefined ? '' : current === null ? 'none' : String(current)}
              onChange={(e) => {
                const v = e.target.value
                onChange(kind, v === '' ? null : v === 'none' ? null : Number(v))
              }}
            >
              <option value="">{inherit ? 'Como el museo' : 'Sin elegir'}</option>
              {options.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
        )
      })}
    </fieldset>
  )
}

// ───────────────────────── "Agregar a la pared…"

interface WallOption {
  key: string
  label: string
  spot: WallSpot
}

export function wallOptions(g: MuseumGraph): WallOption[] {
  const out: WallOption[] = []
  for (const e of g.edges) {
    if (e.kind === 'stairs') continue
    for (const side of ['L', 'R'] as const) {
      out.push({
        key: `e:${e.id}:${side}`,
        label: `${edgeName(g, e)} · pared ${side === 'L' ? 'izquierda' : 'derecha'}`,
        spot: { edge: e.id, along: 0.5, side },
      })
    }
  }
  for (const n of g.nodes) {
    for (const side of freeSides(g, n.id)) {
      out.push({
        key: `n:${n.id}:${side}`,
        label: `${nodeName(g, n)} · lado ${SIDE_LABEL[side]}`,
        spot: { node: n.id, side },
      })
    }
  }
  return out
}

function floorOptions(g: MuseumGraph): Array<{ key: string; label: string; spot: FloorSpot }> {
  return [
    ...g.nodes.map((n) => ({
      key: `n:${n.id}`,
      label: nodeName(g, n),
      spot: { node: n.id, dx: 0, dz: 0 } as FloorSpot,
    })),
    ...g.edges.map((e) => ({
      key: `e:${e.id}`,
      label: edgeName(g, e),
      spot: { edge: e.id, along: 0.5, offset: 0 } as FloorSpot,
    })),
  ]
}

export function PlaceDialog({
  graph,
  wall,
  title,
  onPlace,
  onClose,
}: {
  graph: MuseumGraph
  /** true = pared; false = piso o techo. */
  wall: boolean
  title: string
  onPlace: (at: WallSpot | FloorSpot) => void
  onClose: () => void
}) {
  const options = wall ? wallOptions(graph) : floorOptions(graph)
  const [key, setKey] = useState(options[0]?.key ?? '')
  const [along, setAlong] = useState('0.5')
  const chosen = options.find((o) => o.key === key)
  return (
    <ModalDialog title={title} onClose={onClose} size="narrow" marker="place-dialog">
      {options.length === 0 ? (
        <p>No hay {wall ? 'paredes libres' : 'piezas'} todavía.</p>
      ) : (
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault()
            if (!chosen) return
            const a = Math.min(0.95, Math.max(0.05, Number(along.replace(',', '.')) || 0.5))
            const spot =
              'edge' in chosen.spot
                ? ({ ...chosen.spot, along: a } as WallSpot | FloorSpot)
                : chosen.spot
            onPlace(spot)
          }}
        >
          <Field label={wall ? 'Pared' : 'Lugar'}>
            <select data-autofocus value={key} onChange={(e) => setKey(e.target.value)}>
              {options.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          {chosen && 'edge' in chosen.spot ? (
            <Field label="Posición a lo largo (0 a 1)">
              <input
                type="number"
                step={0.05}
                min={0.05}
                max={0.95}
                value={along}
                onChange={(e) => setAlong(e.target.value)}
              />
            </Field>
          ) : null}
          <div className={styles.actions}>
            <button type="submit" className={`${controls.button} ${controls.primary}`}>
              Ubicar
            </button>
            <button type="button" className={controls.button} onClick={onClose}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  )
}

// ───────────────────────── "Unir"

export function ConnectDialog({
  graph: g,
  node,
  dispatch,
  onClose,
}: {
  graph: MuseumGraph
  node: string
  dispatch: (a: PlanAction) => void
  onClose: () => void
}) {
  const here = g.nodes.find((n) => n.id === node)
  const mine = freeSides(g, node)
  const targets = g.nodes.filter(
    (n) => n.id !== node && n.level === here?.level && freeSides(g, n.id).length > 0,
  )
  const [side, setSide] = useState<Side>(mine[0] ?? 'N')
  const [target, setTarget] = useState(targets[0]?.id ?? '')
  const tSides = target ? freeSides(g, target) : []
  const [tSide, setTSide] = useState<Side | ''>('')
  const chosenTSide = tSide && tSides.includes(tSide) ? tSide : (tSides[0] ?? '')
  return (
    <ModalDialog
      title="Unir con otro cruce"
      onClose={onClose}
      size="narrow"
      marker="connect-dialog"
    >
      {mine.length === 0 || targets.length === 0 ? (
        <p>Este cruce no tiene lados libres o no hay otro cruce con lados libres en el piso.</p>
      ) : (
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault()
            if (!chosenTSide) return
            dispatch({
              type: 'connect',
              a: { node, side },
              b: { node: target, side: chosenTSide },
            })
            onClose()
          }}
        >
          <Field label="Desde el lado">
            <select data-autofocus value={side} onChange={(e) => setSide(e.target.value as Side)}>
              {mine.map((s) => (
                <option key={s} value={s}>
                  {SIDE_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Hasta el cruce">
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {targets.map((n) => (
                <option key={n.id} value={n.id}>
                  {nodeName(g, n)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Por su lado">
            <select value={chosenTSide} onChange={(e) => setTSide(e.target.value as Side)}>
              {tSides.map((s) => (
                <option key={s} value={s}>
                  {SIDE_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
          <div className={styles.actions}>
            <button type="submit" className={`${controls.button} ${controls.primary}`}>
              Unir
            </button>
            <button type="button" className={controls.button} onClick={onClose}>
              Cancelar
            </button>
          </div>
        </form>
      )}
    </ModalDialog>
  )
}

// ───────────────────────── inspector

export function Inspector({
  graph: g,
  ctx,
  visuals,
  dispatch,
  selection,
  unplaced,
  onConnect,
  onPlace,
  onMoveSpot,
  onTrySpot,
}: Common & {
  selection: PlanSelection
  unplaced: Fixture[]
  onConnect: (node: string) => void
  onPlace: (fixture: Fixture, loose: boolean) => void
  /** Escondite: "Mover a otra pared…" y "Probar" (P5.T7). */
  onMoveSpot: (id: string) => void
  onTrySpot: (id: string) => void
}) {
  const ix = indexOf(g)

  if (selection && 'node' in selection) {
    const n = ix.node.get(selection.node)
    if (!n) return null
    const free = freeSides(g, n.id)
    const isEntry = g.entry.node === n.id
    return (
      <section className={styles.inspector} aria-label="Inspector" data-inspector="node">
        <h3>Cruce: {nodeName(g, n)}</h3>
        <TextField
          label="Nombre"
          value={n.name ?? ''}
          onCommit={(name) => dispatch({ type: 'updateNode', id: n.id, patch: { name } })}
        />
        <NumberField
          label="x"
          value={n.x}
          step={100}
          onCommit={(x) => dispatch({ type: 'moveNode', id: n.id, x, z: n.z })}
        />
        <NumberField
          label="z"
          value={n.z}
          step={100}
          onCommit={(z) => dispatch({ type: 'moveNode', id: n.id, x: n.x, z })}
        />
        <Field label="Es la entrada">
          <input
            type="checkbox"
            checked={isEntry}
            disabled={isEntry}
            onChange={() =>
              dispatch({ type: 'setEntry', node: n.id, facing: free[0] ?? g.entry.facing })
            }
          />
        </Field>
        {isEntry ? (
          <Field label="Al llegar mira hacia">
            <select
              value={g.entry.facing}
              onChange={(e) =>
                dispatch({ type: 'setEntry', node: n.id, facing: e.target.value as Side })
              }
            >
              {SIDES.map((s) => (
                <option key={s} value={s}>
                  {SIDE_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <div className={styles.actions}>
          <button type="button" className={controls.button} onClick={() => onConnect(n.id)}>
            Unir… (U)
          </button>
          {free.map((side) => (
            <span key={side} className={styles.stairs}>
              <button
                type="button"
                className={controls.button}
                onClick={() => dispatch({ type: 'addStairs', node: n.id, side, dir: 1 })}
              >
                Escalera ↑ {SIDE_LABEL[side]}
              </button>
              <button
                type="button"
                className={controls.button}
                onClick={() => dispatch({ type: 'addStairs', node: n.id, side, dir: -1 })}
              >
                Escalera ↓ {SIDE_LABEL[side]}
              </button>
            </span>
          ))}
        </div>
        <FinishFields
          finishes={n.finishes}
          visuals={visuals}
          inherit
          onChange={(kind, visual) =>
            dispatch({ type: 'setFinish', scope: { node: n.id }, kind, visual })
          }
        />
        <button
          type="button"
          className={controls.button}
          onClick={() => dispatch({ type: 'deleteNode', id: n.id })}
        >
          Borrar el cruce (Supr)
        </button>
      </section>
    )
  }

  if (selection && 'edge' in selection) {
    const e = ix.edge.get(selection.edge)
    if (!e) return null
    return (
      <section className={styles.inspector} aria-label="Inspector" data-inspector="edge">
        <h3>
          {e.kind === 'stairs' ? 'Escalera' : e.kind === 'curve' ? 'Curva' : 'Pasillo'}:{' '}
          {edgeName(g, e)}
        </h3>
        <TextField
          label="Nombre"
          value={e.name ?? ''}
          onCommit={(name) => dispatch({ type: 'updateEdge', id: e.id, patch: { name } })}
        />
        {e.kind !== 'stairs' ? (
          <Field label="Forma">
            <select
              value={e.kind}
              onChange={(ev) =>
                dispatch({
                  type: 'updateEdge',
                  id: e.id,
                  patch: { kind: ev.target.value as 'hall' | 'curve' },
                })
              }
            >
              <option value="hall">Recto</option>
              <option value="curve">Curva</option>
            </select>
          </Field>
        ) : null}
        {e.kind === 'curve' ? (
          <NumberField
            label="Apertura de la curva (0,3 a 1)"
            value={e.bend ?? 0.552}
            step={0.05}
            min={MIN_BEND}
            max={MAX_BEND}
            onCommit={(bend) => dispatch({ type: 'updateEdge', id: e.id, patch: { bend } })}
          />
        ) : null}
        <div className={styles.actions}>
          {e.kind !== 'stairs' ? (
            <button
              type="button"
              className={controls.button}
              onClick={() => dispatch({ type: 'split', edge: e.id })}
            >
              Cortar (C)
            </button>
          ) : null}
          <button
            type="button"
            className={controls.button}
            onClick={() => dispatch({ type: 'deleteEdge', id: e.id })}
          >
            Borrar el tramo (Supr)
          </button>
        </div>
        <FinishFields
          finishes={e.finishes}
          visuals={visuals}
          inherit
          onChange={(kind, visual) =>
            dispatch({ type: 'setFinish', scope: { edge: e.id }, kind, visual })
          }
        />
      </section>
    )
  }

  if (selection && 'fixture' in selection) {
    const placed = g.fixtures.find((f) => f.id === selection.fixture)
    const loose = unplaced.find((f) => f.id === selection.fixture)
    const f = (placed ?? loose) as Fixture | undefined
    if (!f) return null
    const isLoose = !placed
    if (f.kind === 'door') {
      return (
        <section className={styles.inspector} aria-label="Inspector" data-inspector="door">
          <h3>Puerta: {doorLabel(f, ctx)}</h3>
          {isLoose ? <p className={styles.warn}>Sin ubicar.</p> : null}
          <NumberField
            label="Ancho"
            value={f.width ?? 150}
            step={10}
            min={80}
            max={400}
            onCommit={(width) => dispatch({ type: 'updateFixture', id: f.id, patch: { width } })}
          />
          <div className={styles.actions}>
            <button type="button" className={controls.button} onClick={() => onPlace(f, isLoose)}>
              {isLoose ? 'Agregar a la pared…' : 'Mover a otra pared…'}
            </button>
            {!isLoose ? (
              <button
                type="button"
                className={controls.button}
                onClick={() => dispatch({ type: 'removeFixture', id: f.id })}
              >
                Quitar (vuelve a la biblioteca)
              </button>
            ) : null}
          </div>
        </section>
      )
    }
    const d = f as Decor
    const sameCategory = visuals.filter(
      (v) => v.category === visuals.find((x) => x.id === d.visual)?.category,
    )
    return (
      <section className={styles.inspector} aria-label="Inspector" data-inspector="decor">
        <h3>Decoración: {visuals.find((v) => v.id === d.visual)?.name ?? `#${d.visual}`}</h3>
        {isLoose ? <p className={styles.warn}>Sin ubicar: se descarta al guardar.</p> : null}
        <Field label="Dibujo">
          <select
            value={d.visual}
            onChange={(e) =>
              dispatch({
                type: 'updateFixture',
                id: d.id,
                patch: { visual: Number(e.target.value) },
              })
            }
          >
            {(sameCategory.length ? sameCategory : visuals).map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
        {d.mount !== 'wall' ? (
          <Field label="Cómo va">
            <select
              value={d.mount}
              onChange={(e) =>
                dispatch({
                  type: 'updateFixture',
                  id: d.id,
                  patch: { mount: e.target.value as DecorMount },
                })
              }
            >
              {(d.mount.startsWith('floor')
                ? (['floor', 'floorFlat'] as const)
                : (['ceiling', 'ceilingFlat'] as const)
              ).map((m) => (
                <option key={m} value={m}>
                  {MOUNT_LABEL[m]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <NumberField
          label="Ancho"
          value={d.width}
          step={10}
          min={20}
          max={1400}
          onCommit={(width) => dispatch({ type: 'updateFixture', id: d.id, patch: { width } })}
        />
        {d.mount === 'wall' ? (
          <NumberField
            label="Altura de la base"
            value={d.base ?? 0}
            step={10}
            min={0}
            onCommit={(base) => dispatch({ type: 'updateFixture', id: d.id, patch: { base } })}
          />
        ) : null}
        {d.mount === 'ceiling' ? (
          <NumberField
            label="Cuánto cuelga"
            value={d.drop ?? 0}
            step={10}
            min={0}
            onCommit={(drop) => dispatch({ type: 'updateFixture', id: d.id, patch: { drop } })}
          />
        ) : null}
        {d.mount !== 'wall' ? (
          <NumberField
            label="Rotación (grados)"
            value={d.rotation ?? 0}
            step={15}
            onCommit={(rotation) =>
              dispatch({ type: 'updateFixture', id: d.id, patch: { rotation } })
            }
          />
        ) : null}
        <div className={styles.actions}>
          {!isLoose ? (
            <>
              <button type="button" className={controls.button} onClick={() => onPlace(d, false)}>
                Mover a…
              </button>
              <button
                type="button"
                className={controls.button}
                onClick={() => dispatch({ type: 'removeFixture', id: d.id })}
              >
                Quitar
              </button>
            </>
          ) : null}
        </div>
      </section>
    )
  }

  if (selection && 'spot' in selection) {
    const m = g.mascotSpots.find((x) => x.id === selection.spot)
    if (!m) return null
    return (
      <section className={styles.inspector} aria-label="Inspector" data-inspector="spot">
        <h3>Escondite del bichito</h3>
        <NumberField
          label="Altura desde el piso"
          value={m.height}
          step={10}
          min={0}
          max={500}
          onCommit={(height) => dispatch({ type: 'updateSpot', id: m.id, patch: { height } })}
        />
        <Field label="Se asoma desde">
          <select
            value={m.side}
            onChange={(e) =>
              dispatch({
                type: 'updateSpot',
                id: m.id,
                patch: { side: e.target.value as 'left' | 'right' | 'bottom' },
              })
            }
          >
            <option value="left">la izquierda</option>
            <option value="right">la derecha</option>
            <option value="bottom">abajo</option>
          </select>
        </Field>
        <div className={styles.actions}>
          <button type="button" className={controls.button} onClick={() => onTrySpot(m.id)}>
            Probar
          </button>
          <button type="button" className={controls.button} onClick={() => onMoveSpot(m.id)}>
            Mover a otra pared…
          </button>
          <button
            type="button"
            className={controls.button}
            onClick={() => dispatch({ type: 'removeSpot', id: m.id })}
          >
            Borrar (Supr)
          </button>
        </div>
      </section>
    )
  }

  if (selection && 'floor' in selection) {
    const level = selection.floor
    return (
      <section className={styles.inspector} aria-label="Inspector" data-inspector="floor">
        <h3>Piso: {floorName(g, level)}</h3>
        <TextField
          label="Nombre"
          value={g.floors.find((f) => f.level === level)?.name ?? ''}
          onCommit={(name) => dispatch({ type: 'renameFloor', level, name })}
        />
      </section>
    )
  }

  return (
    <section className={styles.inspector} aria-label="Inspector" data-inspector="museum">
      <h3>Todo el museo</h3>
      <FinishFields
        finishes={g.finishes}
        visuals={visuals}
        inherit={false}
        onChange={(kind, visual) =>
          dispatch({ type: 'setFinish', scope: { museum: true }, kind, visual })
        }
      />
    </section>
  )
}

export { MOUNT_LABEL }
