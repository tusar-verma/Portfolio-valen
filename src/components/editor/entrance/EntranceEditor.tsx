'use client'

/**
 * Editor de la escena de la entrada (spec `entrance-editor.md`; A-30, A-42, A-43, A-44', D-15,
 * F-10, F-14). Ocupa la pantalla entera sobre `/` en modo edición:
 *
 *   barra: Deshacer · Rehacer · Guardar · Descartar · Escondites · Ver como visitante ·
 *          Vista celular · Abrir en el admin · Salir
 *   ┌ Capas / Problemas / Biblioteca ┬ Lienzo (+ Vista celular) ┬ Inspector ┐
 *
 * - El estado vive en `entranceReducer` (puro, con historial). `validateEntranceScene` corre con
 *   cada cambio; con errores, Guardar queda deshabilitado y el panel los lista (AC-ee-10).
 * - Guardar llama a `saveEntranceScene` (CAS con `layoutVersion`); con conflicto, "Recargar".
 *   Borrador local `edit:entrance:v{n}` con ~500 ms de retardo (AC-ee-13).
 * - Teclado (AC-ee-12): flechas 0,5 % / Shift 2 %, Alt+←/→ ancho, `[` `]`, Ctrl+D, Supr,
 *   Ctrl+Z/Shift+Z/Y, Ctrl+S, Esc. En el panel de capas, ↑/↓ cambian la profundidad. La región viva
 *   anuncia cada cambio.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

import { canRedo, canUndo } from '@/domain/history'
import {
  SCENE_ASPECTS,
  SCENE_LIMITS,
  validateEntranceScene,
  type EntranceDoc,
  type SceneAspect,
  type SceneContext,
  type SceneIssue,
} from '@/domain/scene'
import { saveEntranceScene } from '@/server/actions/entrance'
import type { EntranceEditState } from '@/server/entrance/edit-state'

import { getDraftStorage } from '../EditModeProvider/localDraft'
import { isTypingTarget } from '../lib/keyboard'
import controls from '../lib/controls.module.css'
import { ModalDialog } from '../lib/ModalDialog'
import { UnsavedGuard, useForceLeave, useLeaveGuard } from '../UnsavedGuard'
import {
  clearEntranceDraft,
  purgeOtherEntranceDrafts,
  readEntranceDraft,
  writeEntranceDraft,
  type EntranceDraft,
} from './draft'
import { layersByDepth, SceneCanvas, VISUAL_MIME } from './SceneCanvas'
import styles from './EntranceEditor.module.css'
import {
  createEntranceEditor,
  currentDoc,
  entranceReducer,
  isDirty,
  type EntranceAction,
  type EntranceSelection,
} from './reducer'

const DRAFT_DELAY_MS = 500
const timeFormat = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' })

export interface EntranceEditorProps {
  initial: EntranceEditState
  /** Tras un conflicto: por defecto recarga la página. */
  onReload?: () => void
}

const LINK_OTHER = '__other__'

export function EntranceEditor({ initial, onReload }: EntranceEditorProps) {
  const [state, rawDispatch] = useReducer(entranceReducer, initial, (i) =>
    createEntranceEditor(i.doc, i.ratios),
  )
  const [visuals, setVisuals] = useState(initial.visuals)
  const [meta, setMeta] = useState({
    version: initial.layoutVersion,
    areas: initial.areas,
    storageEnabled: initial.storageEnabled,
    library: initial.library,
  })
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set())
  const [spotsTool, setSpotsTool] = useState(false)
  const [asVisitor, setAsVisitor] = useState(false)
  const [phone, setPhone] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [alert, setAlert] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [libraryQuery, setLibraryQuery] = useState('')

  const doc = currentDoc(state)
  const dirty = isDirty(state)
  const { version } = meta

  // ── problemas (con cada cambio)
  const ctx = useMemo<SceneContext>(
    () => ({
      visuals: new Map(
        Object.values(visuals).map((v) => [
          v.id,
          { status: v.status, ratio: state.ratios[v.id] ?? null },
        ]),
      ),
      areas: new Map(meta.areas.map((a) => [a.slug, { status: a.status }])),
      storageEnabled: meta.storageEnabled,
    }),
    [visuals, state.ratios, meta.areas, meta.storageEnabled],
  )
  const issues = useMemo(() => validateEntranceScene(doc, ctx), [doc, ctx])
  const errors = issues.filter((i) => i.level === 'error')
  const flagged = useMemo(
    () => new Set(errors.flatMap((i) => (i.ref ? [`${i.ref.layer}:${i.ref.object}`] : []))),
    [errors],
  )
  const outside = errors.some((i) => i.rule === 'ES-02')

  // ── nombres y anuncios
  const nameOf = useCallback(
    (visual: number) => visuals[visual]?.name ?? `Dibujo ${visual}`,
    [visuals],
  )
  const dispatch = useCallback(
    (action: EntranceAction) => {
      if (action.type !== 'select') setAlert(null)
      const next = entranceReducer(state, action)
      rawDispatch(action)
      if (action.type === 'select') return
      if (next.notice) {
        setMessage(next.notice)
        return
      }
      const sel = next.selection
      if (sel?.kind === 'object' && next !== state) {
        const o = currentDoc(next).scene.layers[sel.layer]?.objects[sel.index]
        if (o)
          setMessage(
            `${nameOf(o.visual)}: x ${Math.round(o.x * 10) / 10} %, base ${Math.round(o.y * 10) / 10} %, ancho ${Math.round(o.width * 10) / 10} %.`,
          )
      } else if (action.type === 'undo') setMessage('Deshecho.')
      else if (action.type === 'redo') setMessage('Rehecho.')
      else if (action.type === 'remove') setMessage('Objeto quitado.')
      else setMessage(null)
    },
    [state, nameOf],
  )

  // ── borrador local
  const storage = useMemo(() => getDraftStorage(), [])
  const [draftOffer, setDraftOffer] = useState<EntranceDraft | null>(() => {
    if (!storage) return null
    const draft = readEntranceDraft(storage, initial.layoutVersion)
    return draft && JSON.stringify(draft.doc) !== JSON.stringify(initial.doc) ? draft : null
  })
  const [staleNotice] = useState(() =>
    storage && purgeOtherEntranceDrafts(storage, initial.layoutVersion) > 0
      ? 'Había cambios sin guardar sobre una versión vieja de la entrada; se descartaron.'
      : null,
  )
  const dropped = useRef(false)
  useEffect(() => {
    if (!storage || draftOffer) return
    const t = setTimeout(() => {
      if (dropped.current) return
      if (dirty) writeEntranceDraft(storage, version, doc)
      else clearEntranceDraft(storage, version)
    }, DRAFT_DELAY_MS)
    return () => clearTimeout(t)
  }, [storage, draftOffer, dirty, doc, version])

  // ── guardar
  const canSave = dirty && !saving && !conflict && errors.length === 0
  const save = useCallback(async (): Promise<boolean> => {
    if (!canSave) return false
    setSaving(true)
    try {
      const result = await saveEntranceScene({ expectedVersion: version, ...doc })
      if (result.ok) {
        if (storage) clearEntranceDraft(storage, version)
        setVisuals(result.state.visuals)
        setMeta({
          version: result.state.layoutVersion,
          areas: result.state.areas,
          storageEnabled: result.state.storageEnabled,
          library: result.state.library,
        })
        rawDispatch({ type: 'markSaved', doc: result.state.doc, ratios: result.state.ratios })
        setMessage(
          result.warnings.length
            ? `Guardado, con ${result.warnings.length} ${result.warnings.length === 1 ? 'aviso' : 'avisos'}.`
            : 'Guardado.',
        )
        return true
      }
      if (result.code === 'CONFLICT') setConflict(true)
      else setAlert(result.message)
      return false
    } catch (error) {
      console.error('[edit] entrance-save-failed', error)
      setAlert('No se pudo guardar. Revisá la conexión y probá de nuevo.')
      return false
    } finally {
      setSaving(false)
    }
  }, [canSave, version, doc, storage])

  // ── teclado (AC-ee-12)
  const sel = state.selection
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  const handleKey = (e: KeyboardEvent) => {
    if (asVisitor || isTypingTarget(e.target)) return
    const mod = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    if (mod && key === 'z') {
      e.preventDefault()
      dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      return
    }
    if (mod && key === 'y') {
      e.preventDefault()
      dispatch({ type: 'redo' })
      return
    }
    if (mod && key === 's') {
      e.preventDefault()
      void save()
      return
    }
    if (e.key === 'Escape') {
      if (sel) dispatch({ type: 'select', selection: null })
      return
    }
    if (sel?.kind === 'spot') {
      const s = doc.mascotSpots[sel.index]
      if (!s) return
      const step = e.shiftKey ? 5 : 1
      const d = ARROWS[e.key]
      if (d) {
        e.preventDefault()
        dispatch({ type: 'moveSpot', index: sel.index, x: s.x + d[0] * step, y: s.y + d[1] * step })
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        dispatch({ type: 'removeSpot', index: sel.index })
      }
      return
    }
    if (sel?.kind !== 'object') return
    const o = doc.scene.layers[sel.layer]?.objects[sel.index]
    if (!o) return
    const at = { layer: sel.layer, index: sel.index }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      dispatch({ type: 'resize', ...at, width: o.width + (e.key === 'ArrowRight' ? 0.5 : -0.5) })
      return
    }
    const d = ARROWS[e.key]
    if (d) {
      e.preventDefault()
      const step = e.shiftKey ? 2 : 0.5
      dispatch({ type: 'move', ...at, x: o.x + d[0] * step, y: o.y + d[1] * step })
    } else if (e.key === ']') {
      e.preventDefault()
      dispatch({ type: 'forward', ...at })
    } else if (e.key === '[') {
      e.preventDefault()
      dispatch({ type: 'backward', ...at })
    } else if (mod && key === 'd') {
      e.preventDefault()
      dispatch({ type: 'duplicate', ...at })
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      dispatch({ type: 'remove', ...at })
    }
  }
  useEffect(() => {
    onKey.current = handleKey
  })
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKey.current(e)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  // capa donde caen los objetos nuevos: la del seleccionado o la de más adelante
  const targetLayer = sel?.kind === 'object' ? sel.layer : (layersByDepth(doc).at(-1)?.index ?? 0)
  const addVisual = (visual: number, x = 50, y = 90) =>
    dispatch({ type: 'add', visual, layer: targetLayer, x, y })

  const library = meta.library
    .map((id) => visuals[id])
    .filter((v): v is NonNullable<typeof v> => !!v)
    .filter((v) => v.name.toLowerCase().includes(libraryQuery.trim().toLowerCase()))

  return (
    <UnsavedGuard dirty={dirty} onSaveAndContinue={save}>
      <div
        className={`ctx-plaque ${styles.root}`}
        role="region"
        aria-label="Editor de la entrada"
        data-entrance-editor
        data-edit-bar
        data-dirty={dirty ? '' : undefined}
      >
        <div className={styles.bar}>
          <p className={styles.title}>
            <strong>Modo edición</strong> · Entrada
          </p>
          <button
            type="button"
            className={controls.button}
            disabled={!canUndo(state.history) || asVisitor}
            onClick={() => dispatch({ type: 'undo' })}
            aria-keyshortcuts="Control+Z Meta+Z"
          >
            Deshacer
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={!canRedo(state.history) || asVisitor}
            onClick={() => dispatch({ type: 'redo' })}
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
          >
            Rehacer
          </button>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={!canSave}
            onClick={() => void save()}
            aria-keyshortcuts="Control+S Meta+S"
            aria-busy={saving || undefined}
            data-save
            title={
              errors.length
                ? `Hay ${errors.length} ${errors.length === 1 ? 'problema' : 'problemas'} para resolver`
                : undefined
            }
          >
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={!dirty || asVisitor}
            onClick={() => dispatch({ type: 'discard' })}
          >
            Descartar
          </button>
          {dirty ? (
            <span className={styles.dirty} data-dirty-label>
              Cambios sin guardar
            </span>
          ) : null}
          <span className={styles.sep} />
          <button
            type="button"
            className={controls.button}
            aria-pressed={spotsTool}
            disabled={asVisitor}
            onClick={() => {
              setSpotsTool((t) => !t)
              dispatch({ type: 'select', selection: null })
            }}
            data-spots-tool-button
          >
            Escondites{doc.mascotSpots.length ? ` (${doc.mascotSpots.length})` : ''}
          </button>
          <button
            type="button"
            className={controls.button}
            aria-pressed={asVisitor}
            onClick={() => {
              setAsVisitor((v) => !v)
              setSpotsTool(false)
            }}
          >
            Ver como visitante
          </button>
          <button
            type="button"
            className={controls.button}
            aria-pressed={phone}
            onClick={() => setPhone((p) => !p)}
          >
            Vista celular
          </button>
          <a
            className={controls.button}
            href="/admin/globals/entrance"
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir en el admin
          </a>
          <ExitButton />
        </div>

        <div className={styles.messages}>
          <p aria-live="polite" className={styles.live} data-editor-live>
            {message ?? staleNotice ?? ''}
          </p>
          <div role="alert" className={styles.live}>
            {alert ? <p className={styles.alert}>{alert}</p> : null}
          </div>
          {draftOffer ? (
            <div className={styles.offer} role="group" aria-label="Borrador local" data-draft-offer>
              <span>Tenés cambios sin guardar de {timeFormat.format(draftOffer.savedAt)}.</span>
              <button
                type="button"
                className={controls.button}
                onClick={() => {
                  dispatch({ type: 'replace', doc: draftOffer.doc })
                  setDraftOffer(null)
                }}
              >
                Recuperar
              </button>
              <button
                type="button"
                className={controls.button}
                onClick={() => {
                  if (storage) clearEntranceDraft(storage, version)
                  setDraftOffer(null)
                }}
              >
                Descartar
              </button>
            </div>
          ) : null}
        </div>

        <div className={`${styles.columns} ${asVisitor ? styles.visitorColumns : ''}`}>
          {asVisitor ? null : (
            <div className={styles.sidebar}>
              <LayersPanel
                doc={doc}
                selection={sel}
                hidden={hidden}
                nameOf={nameOf}
                dispatch={dispatch}
                toggleHidden={(li) =>
                  setHidden((h) => {
                    const next = new Set(h)
                    if (next.has(li)) next.delete(li)
                    else next.add(li)
                    return next
                  })
                }
              />
              <ProblemsPanel issues={issues} dispatch={dispatch} />
              <section className={styles.block} aria-labelledby="ee-library">
                <h3 id="ee-library">Biblioteca</h3>
                <label className={styles.field}>
                  <span>Buscar</span>
                  <input
                    type="search"
                    value={libraryQuery}
                    onChange={(e) => setLibraryQuery(e.target.value)}
                  />
                </label>
                <ul className={styles.library}>
                  {library.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        className={styles.libraryItem}
                        draggable
                        data-library-visual={v.id}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(VISUAL_MIME, String(v.id))
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        onClick={() => addVisual(v.id)}
                        title="Arrastralo a la escena, o clic para agregarlo al centro"
                      >
                        {v.name}
                      </button>
                    </li>
                  ))}
                </ul>
                {library.length === 0 ? <p className={styles.muted}>No hay dibujos.</p> : null}
              </section>
            </div>
          )}

          <div className={styles.center}>
            <div className={styles.stage}>
              <SceneCanvas
                doc={doc}
                visuals={visuals}
                ratios={state.ratios}
                selection={sel}
                hidden={asVisitor ? undefined : hidden}
                flagged={flagged}
                spotsTool={spotsTool}
                readOnly={asVisitor}
                dispatch={dispatch}
                onDropVisual={(visual, x, y) => addVisual(visual, x, y)}
              />
            </div>
            {phone ? <PhonePreview doc={doc} visuals={visuals} ratios={state.ratios} /> : null}
          </div>

          {asVisitor ? null : (
            <div className={styles.right}>
              <Inspector
                doc={doc}
                selection={sel}
                visuals={visuals}
                library={meta.library}
                areas={meta.areas}
                storageEnabled={meta.storageEnabled}
                nameOf={nameOf}
                outside={outside}
                dispatch={dispatch}
              />
            </div>
          )}
        </div>
        {conflict ? <ConflictNotice version={version} onReload={onReload} /> : null}
      </div>
    </UnsavedGuard>
  )
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

// ───────────────────────────────────────────── panel de capas

function LayersPanel({
  doc,
  selection,
  hidden,
  nameOf,
  dispatch,
  toggleHidden,
}: {
  doc: EntranceDoc
  selection: EntranceSelection
  hidden: ReadonlySet<number>
  nameOf: (visual: number) => string
  dispatch: (a: EntranceAction) => void
  toggleHidden: (layer: number) => void
}) {
  // de adelante hacia atrás
  const layers = layersByDepth(doc).reverse()
  const onItemKey = (e: ReactKeyboardEvent, layer: number, index: number) => {
    // ↑/↓ en el panel: cambian la profundidad dentro de la capa
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    e.stopPropagation()
    dispatch({ type: e.key === 'ArrowUp' ? 'forward' : 'backward', layer, index })
  }
  return (
    <section className={styles.block} aria-labelledby="ee-layers" data-layers-panel>
      <h3 id="ee-layers">Capas</h3>
      <p className={styles.muted}>
        De adelante hacia atrás. En la lista, ↑/↓ cambian la profundidad.
      </p>
      {layers.map(({ layer, index: li }, pos) => {
        const objects = layer.objects
          .map((o, i) => ({ o, i }))
          .sort((a, b) => b.o.z - a.o.z || b.i - a.i)
        return (
          <div key={li} className={styles.layerBlock} data-layer={li}>
            <div className={styles.layerHead}>
              <strong>
                Capa {layers.length - pos}
                {pos === 0 ? ' (adelante)' : pos === layers.length - 1 ? ' (fondo)' : ''}
              </strong>
              <button
                type="button"
                className={styles.mini}
                aria-label={`Traer la capa ${layers.length - pos} adelante`}
                disabled={pos === 0}
                onClick={() => dispatch({ type: 'moveLayer', layer: li, dir: 'front' })}
              >
                ↑
              </button>
              <button
                type="button"
                className={styles.mini}
                aria-label={`Llevar la capa ${layers.length - pos} atrás`}
                disabled={pos === layers.length - 1}
                onClick={() => dispatch({ type: 'moveLayer', layer: li, dir: 'back' })}
              >
                ↓
              </button>
              <button
                type="button"
                className={styles.mini}
                aria-pressed={hidden.has(li)}
                aria-label={`Ocultar la capa ${layers.length - pos} en el editor`}
                onClick={() => toggleHidden(li)}
              >
                {hidden.has(li) ? 'Oculta' : 'Ver'}
              </button>
              <button
                type="button"
                className={styles.mini}
                disabled={layer.objects.length > 0}
                onClick={() => dispatch({ type: 'removeLayer', layer: li })}
              >
                Quitar
              </button>
            </div>
            <ul className={styles.tree}>
              {objects.map(({ o, i }) => {
                const selected =
                  selection?.kind === 'object' && selection.layer === li && selection.index === i
                return (
                  <li key={i}>
                    <button
                      type="button"
                      className={styles.treeItem}
                      aria-pressed={selected}
                      data-entrance-item={`${li}:${i}`}
                      onClick={() =>
                        dispatch({
                          type: 'select',
                          selection: { kind: 'object', layer: li, index: i },
                        })
                      }
                      onKeyDown={(e) => onItemKey(e, li, i)}
                    >
                      {nameOf(o.visual)}
                      {o.link ? ` → ${o.link}` : ''}
                    </button>
                  </li>
                )
              })}
              {objects.length === 0 ? <li className={styles.muted}>Vacía</li> : null}
            </ul>
          </div>
        )
      })}
      <button
        type="button"
        className={controls.button}
        disabled={doc.scene.layers.length >= SCENE_LIMITS.layers}
        onClick={() => dispatch({ type: 'addLayer' })}
      >
        Agregar capa
      </button>
    </section>
  )
}

// ───────────────────────────────────────────── problemas

function ProblemsPanel({
  issues,
  dispatch,
}: {
  issues: SceneIssue[]
  dispatch: (a: EntranceAction) => void
}) {
  if (issues.length === 0) return null
  const errors = issues.filter((i) => i.level === 'error').length
  return (
    <section className={styles.block} aria-labelledby="ee-problems" data-problems>
      <h3 id="ee-problems">
        {errors > 0
          ? `Hay ${errors} ${errors === 1 ? 'problema' : 'problemas'} para resolver`
          : 'Avisos'}
      </h3>
      <ul className={styles.issues}>
        {issues.map((issue, k) => (
          <li key={k} data-issue={issue.rule} data-level={issue.level}>
            <span className={issue.level === 'error' ? styles.error : styles.warning}>
              {issue.level === 'error' ? 'Error' : 'Aviso'}
            </span>{' '}
            {issue.ref ? (
              <button
                type="button"
                className={styles.linkButton}
                onClick={() =>
                  dispatch({
                    type: 'select',
                    selection: {
                      kind: 'object',
                      layer: issue.ref!.layer,
                      index: issue.ref!.object,
                    },
                  })
                }
              >
                {issue.message}
              </button>
            ) : (
              issue.message
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

// ───────────────────────────────────────────── inspector

/** Un número que se confirma al salir del campo o con Enter (un gesto por cambio). */
function NumberField({
  label,
  value,
  min,
  max,
  step = 0.1,
  onCommit,
  name,
}: {
  label: string
  value: number
  min?: number
  max?: number
  step?: number
  onCommit: (v: number) => void
  name: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Number(draft.replace(',', '.'))
    setDraft(null)
    if (Number.isFinite(n) && n !== value) onCommit(n)
  }
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        type="number"
        name={name}
        value={draft ?? String(Math.round(value * 100) / 100)}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setDraft(null)
        }}
      />
    </label>
  )
}

function Inspector({
  doc,
  selection,
  visuals,
  library,
  areas,
  storageEnabled,
  nameOf,
  outside,
  dispatch,
}: {
  doc: EntranceDoc
  selection: EntranceSelection
  visuals: EntranceEditState['visuals']
  library: number[]
  areas: EntranceEditState['areas']
  storageEnabled: boolean
  nameOf: (visual: number) => string
  outside: boolean
  dispatch: (a: EntranceAction) => void
}) {
  if (selection?.kind === 'spot') {
    const s = doc.mascotSpots[selection.index]
    if (!s) return null
    return (
      <section className={styles.inspector} aria-label="Escondite" data-inspector="spot">
        <h3>Escondite {selection.index + 1}</h3>
        <label className={styles.field}>
          <span>Se asoma desde</span>
          <select
            value={s.side}
            onChange={(e) =>
              dispatch({
                type: 'spotSide',
                index: selection.index,
                side: e.target.value as typeof s.side,
              })
            }
          >
            <option value="left">la izquierda</option>
            <option value="right">la derecha</option>
            <option value="bottom">abajo</option>
          </select>
        </label>
        <p className={styles.muted}>
          En {Math.round(s.x)} %, {Math.round(s.y)} %. Flechas: 1 % (Shift: 5 %).
        </p>
        <button
          type="button"
          className={controls.button}
          onClick={() => dispatch({ type: 'removeSpot', index: selection.index })}
        >
          Borrar
        </button>
      </section>
    )
  }

  if (selection?.kind === 'object') {
    const o = doc.scene.layers[selection.layer]?.objects[selection.index]
    if (!o) return null
    const at = { layer: selection.layer, index: selection.index }
    const layers = layersByDepth(doc).reverse()
    const known = ['/museo', '/deposito', ...areas.map((a) => `/area/${a.slug}`)]
    const linkValue = o.link === null ? '' : known.includes(o.link) ? o.link : LINK_OTHER
    const drawings = [...new Set([o.visual, ...library])]
    return (
      <section className={styles.inspector} aria-label="Objeto" data-inspector="object">
        <h3>{nameOf(o.visual)}</h3>
        <div className={styles.grid3}>
          <NumberField
            name="x"
            label="X (%)"
            value={o.x}
            onCommit={(x) => dispatch({ type: 'move', ...at, x, y: o.y })}
          />
          <NumberField
            name="y"
            label="Base (%)"
            value={o.y}
            onCommit={(y) => dispatch({ type: 'move', ...at, x: o.x, y })}
          />
          <NumberField
            name="width"
            label="Ancho (%)"
            value={o.width}
            min={1}
            max={100}
            onCommit={(width) => dispatch({ type: 'resize', ...at, width })}
          />
        </div>
        <label className={styles.field}>
          <span>Capa</span>
          <select
            value={selection.layer}
            onChange={(e) => dispatch({ type: 'toLayer', ...at, to: Number(e.target.value) })}
          >
            {layers.map(({ index: li }, pos) => (
              <option key={li} value={li}>
                Capa {layers.length - pos}
                {pos === 0 ? ' (adelante)' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.actions}>
          <button
            type="button"
            className={controls.button}
            onClick={() => dispatch({ type: 'forward', ...at })}
            aria-keyshortcuts="]"
          >
            Traer adelante
          </button>
          <button
            type="button"
            className={controls.button}
            onClick={() => dispatch({ type: 'backward', ...at })}
            aria-keyshortcuts="["
          >
            Llevar atrás
          </button>
        </div>
        <label className={styles.field}>
          <span>Dibujo</span>
          <select
            value={o.visual}
            onChange={(e) => dispatch({ type: 'setVisual', ...at, visual: Number(e.target.value) })}
          >
            {drawings.map((id) => (
              <option key={id} value={id}>
                {visuals[id]?.name ?? `Dibujo ${id} (no está)`}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Link</span>
          <select
            value={linkValue}
            data-link-select
            onChange={(e) => {
              const v = e.target.value
              // una dirección propia: arranca en "/" (las conocidas tienen su opción)
              if (v === LINK_OTHER)
                dispatch({
                  type: 'setLink',
                  ...at,
                  link: o.link && !known.includes(o.link) ? o.link : '/',
                })
              else dispatch({ type: 'setLink', ...at, link: v || null })
            }}
          >
            <option value="">Sin link</option>
            <option value="/museo">Entrar al museo</option>
            {areas.map((a) => (
              <option key={a.id} value={`/area/${a.slug}`}>
                Sala: {a.name}
                {a.status !== 'active' ? ' (no está abierta)' : ''}
              </option>
            ))}
            {storageEnabled || o.link === '/deposito' ? (
              <option value="/deposito">El depósito</option>
            ) : null}
            <option value={LINK_OTHER}>Otra dirección del sitio…</option>
          </select>
        </label>
        {linkValue === LINK_OTHER ? (
          <LinkText
            value={o.link ?? ''}
            onCommit={(link) => dispatch({ type: 'setLink', ...at, link })}
          />
        ) : null}
        <div className={styles.actions}>
          <button
            type="button"
            className={controls.button}
            onClick={() => dispatch({ type: 'duplicate', ...at })}
            aria-keyshortcuts="Control+D Meta+D"
          >
            Duplicar
          </button>
          <button
            type="button"
            className={controls.button}
            onClick={() => dispatch({ type: 'remove', ...at })}
            aria-keyshortcuts="Delete"
          >
            Quitar
          </button>
        </div>
        <p className={styles.muted}>
          Flechas: 0,5 % (Shift: 2 %). Alt+←/→: ancho. [ ]: atrás/adelante.
        </p>
      </section>
    )
  }

  return (
    <section className={styles.inspector} aria-label="Escena" data-inspector="scene">
      <h3>Escena</h3>
      <label className={styles.field}>
        <span>Proporción</span>
        <select
          value={doc.scene.aspect}
          onChange={(e) => dispatch({ type: 'setAspect', aspect: e.target.value as SceneAspect })}
        >
          {SCENE_ASPECTS.map((a) => (
            <option key={a} value={a}>
              {a.replace('/', ':')}
            </option>
          ))}
        </select>
      </label>
      <NumberField
        name="bleed"
        label={`Margen fuera del borde (0–${SCENE_LIMITS.maxBleed} %)`}
        value={doc.scene.bleed}
        min={0}
        max={SCENE_LIMITS.maxBleed}
        step={0.5}
        onCommit={(bleed) => dispatch({ type: 'setBleed', bleed })}
      />
      {outside ? (
        <button
          type="button"
          className={controls.button}
          onClick={() => dispatch({ type: 'fitInside' })}
        >
          Meter adentro
        </button>
      ) : null}
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={doc.mascotEnabled}
          onChange={(e) => dispatch({ type: 'setMascotEnabled', enabled: e.target.checked })}
        />
        Bichito en la entrada
      </label>
      <p className={styles.muted}>
        Elegí un objeto en la escena o en el panel de capas para moverlo, cambiarle el tamaño o el
        link.
      </p>
    </section>
  )
}

function LinkText({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  return (
    <label className={styles.field}>
      <span>Dirección (empieza con /)</span>
      <input
        type="text"
        value={draft}
        data-link-text
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== value && onCommit(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && draft !== value) onCommit(draft)
        }}
      />
    </label>
  )
}

// ───────────────────────────────────────────── vista celular

/** Spec, "Vista celular": la escena al alto de una pantalla de 390 × 844 (a la mitad), con el paneo. */
function PhonePreview({
  doc,
  visuals,
  ratios,
}: {
  doc: EntranceDoc
  visuals: EntranceEditState['visuals']
  ratios: Record<number, number | null>
}) {
  const frame = useRef<HTMLDivElement>(null)
  const aspect = doc.scene.aspect
  useEffect(() => {
    const el = frame.current
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [aspect])
  return (
    <figure className={styles.phone} data-phone-preview>
      <div ref={frame} className={styles.phoneFrame}>
        <SceneCanvas
          doc={doc}
          visuals={visuals}
          ratios={ratios}
          selection={null}
          readOnly
          className={styles.phoneScene}
        />
      </div>
      <figcaption className={styles.muted}>Celular (390 × 844), al entrar</figcaption>
    </figure>
  )
}

// ───────────────────────────────────────────── salir y conflicto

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
      <input type="hidden" name="a" value="/" />
      <button type="submit" className={controls.button}>
        Salir
      </button>
    </form>
  )
}

function ConflictNotice({ version, onReload }: { version: number; onReload?: () => void }) {
  const force = useForceLeave()
  const [open, setOpen] = useState(true)
  const reload = () => {
    const storage = getDraftStorage()
    if (storage) clearEntranceDraft(storage, version)
    force(() => (onReload ? onReload() : window.location.reload()))
  }
  return open ? (
    <ModalDialog
      title="La entrada cambió en otra pestaña o en el admin desde que la abriste."
      onClose={() => setOpen(false)}
      size="narrow"
      marker="entrance-conflict"
    >
      <p>
        Para no pisar esos cambios, recargá: vas a ver lo último guardado y se pierden tus cambios
        sin guardar.
      </p>
      <div className={styles.actions}>
        <button type="button" className={`${controls.button} ${controls.primary}`} onClick={reload}>
          Recargar la entrada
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
      La entrada cambió en otro lado: recargala para poder guardar.{' '}
      <button type="button" className={controls.button} onClick={reload}>
        Recargar la entrada
      </button>
    </p>
  )
}
