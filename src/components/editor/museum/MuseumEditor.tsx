'use client'

/**
 * Editor de plano del museo (spec `plan-editor.md`; A-42, A-43, A-44', D-15). Ocupa la pantalla
 * entera sobre `/museo` en modo edición:
 *
 *   barra: Deshacer · Rehacer · Guardar · Descartar · Volver al museo inicial · Cerrar · Salir
 *   ┌ Biblioteca / Problemas / Lista ┬ Plano (pisos, capa, zoom) ┬ Vista 3D + Inspector ┐
 *
 * - El estado vive en `planReducer` (puro, con historial). `validateMuseum` corre con cada cambio
 *   (no durante el arrastre: el plano despacha al soltar). Con errores, Guardar queda deshabilitado.
 * - Guardar llama a la acción `saveMuseumGraph` (CAS con `layoutVersion`); con conflicto, diálogo
 *   "Recargar". Borrador local `edit:museum:v{n}` con ~500 ms de retardo.
 * - Teclado (AC-pe-13): flechas, Supr, C, U, Ctrl+Z/Shift+Z/Y, Ctrl+S, Esc. La región viva anuncia.
 */

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'

import { MAX_LEVEL, MIN_LEVEL } from '@/domain/museum/constants'
import { visibleFixtures } from '@/domain/museum/fixtures'
import { doorLabel, floorName } from '@/domain/museum/names'
import { seedMuseum } from '@/domain/museum/seed'
import type {
  DoorTarget,
  Fixture,
  FloorSpot,
  MuseumGraph,
  Side,
  WallSpot,
} from '@/domain/museum/types'
import { validateMuseum } from '@/domain/museum/validate'
import { saveMuseumGraph } from '@/server/actions/museum'
import type { MuseumEditState } from '@/server/museum/edit-state'

import { getDraftStorage } from '../EditModeProvider/localDraft'
import { isTypingTarget } from '../lib/keyboard'
import controls from '../lib/controls.module.css'
import { ModalDialog } from '../lib/ModalDialog'
import { UnsavedGuard, useForceLeave, useLeaveGuard } from '../UnsavedGuard'
import {
  clearMuseumDraft,
  purgeOtherMuseumDrafts,
  readMuseumDraft,
  writeMuseumDraft,
  type MuseumDraft,
} from './draft'
import { ConnectDialog, Inspector, PlaceDialog } from './Inspector'
import { fitView, PlanCanvas, type PlanLayer, type PlanView } from './PlanCanvas'
import { nudgeSpot, spotLevel } from './plan-geometry'
import {
  canRedoPlan,
  canUndoPlan,
  createPlanEditor,
  forSave,
  planReducer,
  type PlanAction,
} from './reducer'
import { Sidebar } from './Sidebar'
import styles from './MuseumEditor.module.css'

const MuseumView = dynamic(() => import('@/components/museum/MuseumView/MuseumView'), {
  ssr: false,
})

export interface MuseumEditorProps {
  initial: MuseumEditState
  onClose: () => void
  /** Cómo se recarga tras un conflicto (los tests lo reemplazan). */
  onReload?: () => void
}

type Placing =
  | { kind: 'door'; target: DoorTarget }
  | { kind: 'decor'; visual: number; width: number; wall: boolean }
  | { kind: 'loose'; id: string }
  | { kind: 'move'; id: string; wall: boolean }
  | { kind: 'spot' }
  | { kind: 'moveSpot'; id: string }

type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved' }
  | { status: 'conflict' }
  | { status: 'error'; message: string }

const ARROW: Record<string, Side> = {
  ArrowUp: 'N',
  ArrowDown: 'S',
  ArrowLeft: 'W',
  ArrowRight: 'E',
}

// ── entorno (sin setState en efectos)
let webglCache: boolean | null = null
function hasWebgl(): boolean {
  if (webglCache === null) {
    try {
      webglCache = !!document.createElement('canvas').getContext('webgl2')
    } catch {
      webglCache = false
    }
  }
  return webglCache
}
const noop = () => () => {}
function subscribeReduced(cb: () => void) {
  const m = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  m?.addEventListener?.('change', cb)
  return () => m?.removeEventListener?.('change', cb)
}
const readReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

function sameGraph(a: MuseumGraph, b: MuseumGraph) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function initialDraft(version: number): { draft: MuseumDraft | null; purged: number } {
  const storage = getDraftStorage()
  if (!storage) return { draft: null, purged: 0 }
  const purged = purgeOtherMuseumDrafts(storage, version)
  return { draft: readMuseumDraft(storage, version), purged }
}

export function MuseumEditor(props: MuseumEditorProps) {
  const [server, setServer] = useState(props.initial)
  const [state, rawDispatch] = useReducer(planReducer, props.initial.graph, createPlanEditor)
  const graph = state.history.present.graph
  const unplaced = state.history.present.unplaced
  const ctx = server.ctx

  const issues = useMemo(() => {
    try {
      return validateMuseum(graph, ctx)
    } catch {
      return [
        {
          code: 'MG-01' as const,
          level: 'error' as const,
          ref: { graph: true as const },
          message: 'El museo tiene una pieza rota.',
        },
      ]
    }
  }, [graph, ctx])
  const errors = issues.filter((i) => i.level === 'error')

  const dirty = useMemo(
    () => !sameGraph(graph, state.saved) || unplaced.length > 0,
    [graph, state.saved, unplaced],
  )

  const [level, setLevel] = useState(() => {
    const entry = props.initial.graph.nodes.find((n) => n.id === props.initial.graph.entry.node)
    return entry?.level ?? 0
  })
  const [layer, setLayer] = useState<PlanLayer>('wall')
  const [view, setView] = useState<PlanView>(() => fitView(props.initial.graph, ctx, level))
  const [placing, setPlacing] = useState<Placing | null>(null)
  const [connecting, setConnecting] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>({ status: 'idle' })
  const [confirmDrop, setConfirmDrop] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [offer, setOffer] = useState(() => initialDraft(props.initial.layoutVersion))
  const [message, setMessage] = useState<string | null>(() =>
    offer.purged ? 'Se descartó un borrador de otra versión del museo.' : null,
  )
  const router = useRouter()

  const dispatch = useCallback((a: PlanAction) => {
    rawDispatch(a)
    if (a.type !== 'select') {
      setSave((s) => (s.status === 'saved' ? { status: 'idle' } : s))
      setMessage(null)
    }
  }, [])

  // borrador local (~500 ms después del último cambio)
  const version = server.layoutVersion
  useEffect(() => {
    const storage = getDraftStorage()
    if (!storage) return
    if (!dirty) {
      clearMuseumDraft(storage, version)
      return
    }
    const t = window.setTimeout(() => writeMuseumDraft(storage, version, graph), 500)
    return () => window.clearTimeout(t)
  }, [dirty, graph, version])

  // ── guardar
  const doSave = useCallback(
    async (force = false): Promise<boolean> => {
      if (errors.length > 0 || save.status === 'saving' || save.status === 'conflict') return false
      const out = forSave(state)
      if (out.droppedDecor > 0 && !force) {
        setConfirmDrop(true)
        return false
      }
      setSave({ status: 'saving' })
      const result = await saveMuseumGraph({ expectedVersion: version, graph: out.graph })
      if (result.ok) {
        const storage = getDraftStorage()
        if (storage) clearMuseumDraft(storage, version)
        setServer(result.state)
        rawDispatch({ type: 'markSaved', graph: out.graph })
        setSave({ status: 'saved' })
        setMessage(
          result.warnings.length
            ? `Guardado, con ${result.warnings.length} aviso${result.warnings.length === 1 ? '' : 's'}.`
            : 'Guardado.',
        )
        router.refresh()
        return true
      }
      if (result.code === 'CONFLICT') {
        setSave({ status: 'conflict' })
        return false
      }
      setSave({ status: 'error', message: result.message })
      return false
    },
    [errors.length, save.status, state, version, router],
  )

  // ── vista previa 3D: se rearma 700 ms después del último cambio
  const [preview, setPreview] = useState({ graph, rev: 0 })
  useEffect(() => {
    if (preview.graph === graph) return
    const t = window.setTimeout(() => setPreview((p) => ({ graph, rev: p.rev + 1 })), 700)
    return () => window.clearTimeout(t)
  }, [graph, preview.graph])
  const webgl = useSyncExternalStore(noop, hasWebgl, () => false)
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => false)
  const previewDoors = useMemo(() => {
    const slugOf = new Map(server.areas.map((a) => [a.id, a.slug]))
    let visible = new Set<string>()
    try {
      visible = new Set(visibleFixtures(preview.graph, ctx).map((f) => f.id))
    } catch {
      // grafo roto: sin puertas
    }
    return preview.graph.fixtures.flatMap((f) =>
      f.kind === 'door'
        ? [
            {
              fixture: f.id,
              name: doorLabel(f, ctx),
              href:
                'storage' in f.target ? '/deposito' : `/area/${slugOf.get(f.target.area) ?? ''}`,
              visible: visible.has(f.id),
            },
          ]
        : [],
    )
  }, [preview.graph, ctx, server.areas])
  const previewOk = useMemo(() => {
    try {
      return validateMuseum(preview.graph, ctx).every((i) => i.level !== 'error')
    } catch {
      return false
    }
  }, [preview.graph, ctx])
  // "Probar" un escondite: la cámara va frente a él (cada clic, aunque ya estuviera ahí)
  const [trying, setTrying] = useState<{ id: string; n: number } | null>(null)
  const focus = useMemo(() => {
    const s = state.selection
    if (s && 'spot' in s && trying?.id === s.spot)
      return preview.graph.mascotSpots.some((m) => m.id === s.spot)
        ? { spot: s.spot, n: trying.n }
        : null
    if (s && 'fixture' in s && preview.graph.fixtures.some((f) => f.id === s.fixture))
      return { fixture: s.fixture }
    if (s && 'node' in s && preview.graph.nodes.some((n) => n.id === s.node))
      return { node: s.node }
    return null
  }, [state.selection, preview.graph, trying])
  // AC-pe-17: un clic en una puerta o decoración de la vista 3D la selecciona en el plano
  const onPreviewPick = useCallback(
    (fixture: string) => dispatch({ type: 'select', selection: { fixture } }),
    [dispatch],
  )

  // ── selección → piso del plano
  const selectedFixture = (() => {
    const s = state.selection
    if (!s || !('fixture' in s)) return null
    return graph.fixtures.find((f) => f.id === s.fixture) ?? null
  })()

  // ── teclado (AC-pe-13)
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (placing || connecting || confirmDrop || confirmReset || save.status === 'conflict') return
    if (isTypingTarget(e.target)) return
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (mod && !e.altKey) {
      if (key === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      } else if (key === 'y' && e.ctrlKey) {
        e.preventDefault()
        dispatch({ type: 'redo' })
      } else if (key === 's') {
        e.preventDefault()
        void doSave()
      }
      return
    }
    if (mod || e.altKey) return
    const sel = state.selection
    if (key === 'Escape') {
      dispatch({ type: 'select', selection: null })
      return
    }
    if (ARROW[key] && sel) {
      const dir = ARROW[key]
      if ('node' in sel) {
        const n = graph.nodes.find((x) => x.id === sel.node)
        if (!n) return
        e.preventDefault()
        const v = { N: [0, -100], S: [0, 100], W: [-100, 0], E: [100, 0] }[dir]
        dispatch({ type: 'moveNode', id: n.id, x: n.x + v[0]!, z: n.z + v[1]! })
      } else if ('spot' in sel) {
        const m = graph.mascotSpots.find((x) => x.id === sel.spot)
        if (!m) return
        e.preventDefault()
        dispatch({
          type: 'moveSpot',
          id: m.id,
          at: nudgeSpot(graph, m.at, dir, e.shiftKey ? 50 : 10) as WallSpot,
        })
      } else if ('fixture' in sel && selectedFixture) {
        e.preventDefault()
        dispatch({
          type: 'moveFixture',
          id: selectedFixture.id,
          at: nudgeSpot(graph, selectedFixture.at, dir, e.shiftKey ? 50 : 10),
        })
      }
      return
    }
    if ((key === 'Delete' || key === 'Backspace') && sel) {
      e.preventDefault()
      if ('node' in sel) dispatch({ type: 'deleteNode', id: sel.node })
      else if ('edge' in sel) dispatch({ type: 'deleteEdge', id: sel.edge })
      else if ('fixture' in sel) dispatch({ type: 'removeFixture', id: sel.fixture })
      else if ('spot' in sel) dispatch({ type: 'removeSpot', id: sel.spot })
      return
    }
    if (key === 'c' && sel && 'edge' in sel) {
      dispatch({ type: 'split', edge: sel.edge })
      return
    }
    if (key === 'u' && sel && 'node' in sel) {
      e.preventDefault()
      setConnecting(sel.node)
    }
  }

  // ── ubicar (diálogo "Agregar a la pared…")
  const place = (at: WallSpot | FloorSpot) => {
    const p = placing
    setPlacing(null)
    if (!p) return
    const lvl = spotLevel(graph, at)
    if (lvl !== null) setLevel(lvl)
    if (p.kind === 'spot') dispatch({ type: 'addSpot', at: at as WallSpot })
    else if (p.kind === 'moveSpot') dispatch({ type: 'moveSpot', id: p.id, at: at as WallSpot })
    else if (p.kind === 'door') dispatch({ type: 'addDoor', target: p.target, at: at as WallSpot })
    else if (p.kind === 'loose') dispatch({ type: 'hangDoor', id: p.id, at: at as WallSpot })
    else if (p.kind === 'move') dispatch({ type: 'moveFixture', id: p.id, at })
    else
      dispatch({
        type: 'addDecor',
        visual: p.visual,
        mount: p.wall ? 'wall' : layer === 'ceiling' ? 'ceiling' : 'floor',
        at,
        width: p.width,
      })
  }

  const floors = [...graph.floors].sort((a, b) => b.level - a.level)
  const levels = graph.floors.map((f) => f.level)
  const canAddUp = Math.max(...levels) < MAX_LEVEL
  const canAddDown = Math.min(...levels) > MIN_LEVEL
  const saveLabel =
    errors.length > 0
      ? `Hay ${errors.length} problema${errors.length === 1 ? '' : 's'} para resolver`
      : save.status === 'saving'
        ? 'Guardando…'
        : 'Guardar'

  // el mensaje propio (guardado, borradores) gana: se borra con el próximo gesto
  const live = message ?? state.notice

  return (
    <UnsavedGuard dirty={dirty} onSaveAndContinue={() => doSave()}>
      <div
        className={`ctx-plaque ${styles.root}`}
        role="region"
        aria-label="Editor del museo"
        data-museum-editor
        data-dirty={dirty || undefined}
        onKeyDown={onKeyDown}
      >
        <div role="toolbar" aria-label="Editor del museo" className={styles.bar}>
          <p className={styles.title}>
            <strong>Editar el museo</strong>
            {server.generated ? <span className={styles.muted}> · sin guardar todavía</span> : null}
          </p>
          <button
            type="button"
            className={controls.button}
            disabled={!canUndoPlan(state)}
            onClick={() => dispatch({ type: 'undo' })}
          >
            Deshacer
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={!canRedoPlan(state)}
            onClick={() => dispatch({ type: 'redo' })}
          >
            Rehacer
          </button>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={
              errors.length > 0 || !dirty || save.status === 'saving' || save.status === 'conflict'
            }
            onClick={() => void doSave()}
            data-save
          >
            {saveLabel}
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={!dirty}
            onClick={() => dispatch({ type: 'discard' })}
          >
            Descartar
          </button>
          <button type="button" className={controls.button} onClick={() => setConfirmReset(true)}>
            Volver al museo inicial
          </button>
          <CloseButton onClose={props.onClose} />
          <ExitButton />
          <p className={styles.live} role="status" aria-live="polite" data-editor-live>
            {live}
          </p>
          {save.status === 'error' ? (
            <p className={styles.alert} role="alert">
              {save.message}
            </p>
          ) : null}
        </div>

        {offer.draft && !sameGraph(offer.draft.graph, graph) ? (
          <div className={styles.banner} role="status" data-draft-offer>
            Tenés cambios sin guardar de{' '}
            {new Date(offer.draft.savedAt).toLocaleTimeString('es-AR', {
              hour: '2-digit',
              minute: '2-digit',
            })}
            .{' '}
            <button
              type="button"
              className={controls.button}
              onClick={() => {
                dispatch({ type: 'replace', graph: offer.draft!.graph })
                setOffer({ draft: null, purged: 0 })
              }}
            >
              Recuperar
            </button>{' '}
            <button
              type="button"
              className={controls.button}
              onClick={() => {
                const storage = getDraftStorage()
                if (storage) clearMuseumDraft(storage, version)
                setOffer({ draft: null, purged: 0 })
              }}
            >
              Descartar
            </button>
          </div>
        ) : null}

        <div className={styles.columns}>
          <Sidebar
            graph={graph}
            ctx={ctx}
            areas={server.areas}
            storageEnabled={server.storageEnabled}
            visuals={server.visuals}
            unplaced={unplaced}
            issues={issues}
            selection={state.selection}
            level={level}
            layer={layer}
            dispatch={dispatch}
            onSelectLevel={setLevel}
            onAddNode={() => dispatch({ type: 'addNode', level, x: view.cx, z: view.cz })}
            onPlaceNew={(item) =>
              setPlacing(item.kind === 'door' ? item : { ...item, wall: layer === 'wall' })
            }
            onPlaceSpot={() => {
              setLayer('mascot')
              setPlacing({ kind: 'spot' })
            }}
            onPlaceLoose={(f) => {
              if (f.kind === 'door') setPlacing({ kind: 'loose', id: f.id })
            }}
          />

          <section className={styles.center} aria-label="Plano">
            <div className={styles.tabs} role="group" aria-label="Pisos">
              {floors.map((f) => (
                <button
                  key={f.level}
                  type="button"
                  className={controls.button}
                  aria-pressed={f.level === level}
                  onClick={() => {
                    setLevel(f.level)
                    setView(fitView(graph, ctx, f.level))
                  }}
                >
                  {floorName(graph, f.level)}
                </button>
              ))}
              <button
                type="button"
                className={controls.button}
                disabled={!canAddUp}
                onClick={() => {
                  const l = Math.max(...levels) + 1
                  dispatch({ type: 'addFloor', level: l })
                  setLevel(l)
                }}
              >
                + piso arriba
              </button>
              <button
                type="button"
                className={controls.button}
                disabled={!canAddDown}
                onClick={() => {
                  const l = Math.min(...levels) - 1
                  dispatch({ type: 'addFloor', level: l })
                  setLevel(l)
                }}
              >
                + piso abajo
              </button>
            </div>
            <div className={styles.tabs} role="group" aria-label="Capa">
              {(
                [
                  ['wall', 'Paredes'],
                  ['floor', 'Piso'],
                  ['ceiling', 'Techo'],
                  ['mascot', 'Bichito'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={controls.button}
                  aria-pressed={layer === k}
                  onClick={() => setLayer(k)}
                >
                  {label}
                </button>
              ))}
              <span className={styles.spacer} />
              <button
                type="button"
                className={controls.button}
                aria-label="Acercar"
                onClick={() => setView((v) => ({ ...v, scale: Math.max(2, v.scale / 1.25) }))}
              >
                +
              </button>
              <button
                type="button"
                className={controls.button}
                aria-label="Alejar"
                onClick={() => setView((v) => ({ ...v, scale: Math.min(40, v.scale * 1.25) }))}
              >
                −
              </button>
              <button
                type="button"
                className={controls.button}
                onClick={() => setView(fitView(graph, ctx, level))}
              >
                Encuadrar
              </button>
            </div>
            <PlanCanvas
              graph={graph}
              ctx={ctx}
              level={level}
              layer={layer}
              selection={state.selection}
              issues={issues}
              view={view}
              onView={setView}
              dispatch={dispatch}
            />
          </section>

          <div className={styles.right}>
            <section className={styles.preview} aria-label="Vista 3D" data-editor-preview>
              {!webgl ? (
                <p className={styles.muted}>La vista 3D no está disponible en este navegador.</p>
              ) : !previewOk ? (
                <p className={styles.muted}>La vista 3D vuelve cuando el museo no tenga errores.</p>
              ) : (
                <MuseumView
                  key={preview.rev}
                  graph={preview.graph}
                  ctx={ctx}
                  visuals={server.visuals}
                  doors={previewDoors}
                  reduced={reduced}
                  testMode={false}
                  onReady={() => {}}
                  onFail={() => {}}
                  onShowPlan={() => {}}
                  paused={false}
                  preview
                  focus={focus}
                  onPick={onPreviewPick}
                />
              )}
            </section>
            <Inspector
              graph={graph}
              ctx={ctx}
              visuals={server.visuals}
              dispatch={dispatch}
              selection={state.selection}
              unplaced={unplaced}
              onConnect={setConnecting}
              onMoveSpot={(id) => setPlacing({ kind: 'moveSpot', id })}
              onTrySpot={(id) => setTrying((t) => ({ id, n: (t?.n ?? 0) + 1 }))}
              onPlace={(f: Fixture, loose) =>
                setPlacing(
                  loose
                    ? { kind: 'loose', id: f.id }
                    : {
                        kind: 'move',
                        id: f.id,
                        wall: f.kind === 'door' || f.mount === 'wall',
                      },
                )
              }
            />
          </div>
        </div>

        {placing ? (
          <PlaceDialog
            graph={graph}
            wall={
              placing.kind === 'door' ||
              placing.kind === 'loose' ||
              placing.kind === 'spot' ||
              placing.kind === 'moveSpot'
                ? true
                : placing.wall
            }
            title={
              placing.kind === 'decor' || (placing.kind === 'move' && !placing.wall)
                ? placing.kind === 'decor' && placing.wall
                  ? 'Agregar a la pared…'
                  : 'Ubicar en el piso o el techo…'
                : 'Agregar a la pared…'
            }
            onPlace={place}
            onClose={() => setPlacing(null)}
          />
        ) : null}
        {connecting ? (
          <ConnectDialog
            graph={graph}
            node={connecting}
            dispatch={dispatch}
            onClose={() => setConnecting(null)}
          />
        ) : null}
        {confirmDrop ? (
          <ModalDialog
            title="Hay decoraciones sin ubicar"
            onClose={() => setConfirmDrop(false)}
            size="narrow"
            marker="drop-dialog"
          >
            <p>
              Las decoraciones que quedaron sin ubicar se descartan al guardar. Las puertas vuelven
              a la biblioteca.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={`${controls.button} ${controls.primary}`}
                onClick={() => {
                  setConfirmDrop(false)
                  void doSave(true)
                }}
              >
                Guardar igual
              </button>
              <button
                type="button"
                className={controls.button}
                data-autofocus
                onClick={() => setConfirmDrop(false)}
              >
                Cancelar
              </button>
            </div>
          </ModalDialog>
        ) : null}
        {confirmReset ? (
          <ModalDialog
            title="¿Volver al museo inicial?"
            onClose={() => setConfirmReset(false)}
            size="narrow"
            marker="reset-dialog"
          >
            <p>
              Reemplaza todo el museo por el inicial, con una puerta por área. Se puede deshacer.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={`${controls.button} ${controls.primary}`}
                onClick={() => {
                  setConfirmReset(false)
                  dispatch({ type: 'replace', graph: seedMuseum(ctx) })
                }}
              >
                Volver al inicial
              </button>
              <button
                type="button"
                className={controls.button}
                data-autofocus
                onClick={() => setConfirmReset(false)}
              >
                Cancelar
              </button>
            </div>
          </ModalDialog>
        ) : null}
        {save.status === 'conflict' ? (
          <ConflictNotice version={version} onReload={props.onReload} />
        ) : null}
      </div>
    </UnsavedGuard>
  )
}

/** "Cerrar el editor": vuelve al museo (pasa por la guarda si hay cambios). */
function CloseButton({ onClose }: { onClose: () => void }) {
  const guard = useLeaveGuard()
  return (
    <button type="button" className={controls.button} onClick={() => guard(onClose)}>
      Cerrar el editor
    </button>
  )
}

/** "Salir" del modo edición (A-41'): POST a `/editar/salir`, con la guarda. */
function ExitButton() {
  const guard = useLeaveGuard()
  const formRef = useRef<HTMLFormElement>(null)
  return (
    <form
      ref={formRef}
      method="post"
      action="/editar/salir"
      className={styles.exit}
      onSubmit={(e) => {
        e.preventDefault()
        guard(() => formRef.current?.submit())
      }}
    >
      <input type="hidden" name="a" value="/museo" />
      <button type="submit" className={controls.button}>
        Salir
      </button>
    </form>
  )
}

/** Conflicto (A-44'): el museo cambió en otra pestaña o en el admin. */
function ConflictNotice({ version, onReload }: { version: number; onReload?: () => void }) {
  const force = useForceLeave()
  const [open, setOpen] = useState(true)
  const reload = () => {
    const storage = getDraftStorage()
    if (storage) clearMuseumDraft(storage, version)
    force(() => (onReload ? onReload() : window.location.reload()))
  }
  return open ? (
    <ModalDialog
      title="El museo cambió en otra pestaña o en el admin desde que lo abriste."
      onClose={() => setOpen(false)}
      size="narrow"
      marker="museum-conflict"
    >
      <p>
        Para no pisar esos cambios, recargá: vas a ver lo último guardado y se pierden tus cambios
        sin guardar.
      </p>
      <div className={styles.actions}>
        <button type="button" className={`${controls.button} ${controls.primary}`} onClick={reload}>
          Recargar el museo
        </button>
        <button
          type="button"
          className={controls.button}
          data-autofocus
          onClick={() => setOpen(false)}
        >
          Cancelar
        </button>
      </div>
    </ModalDialog>
  ) : (
    <p className={styles.banner} role="status">
      El museo cambió en otra pestaña.{' '}
      <button type="button" className={controls.button} onClick={reload}>
        Recargar el museo
      </button>
    </p>
  )
}
