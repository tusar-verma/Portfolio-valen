'use client'

/**
 * Flujos de contenido dentro del editor de una sala (P4.T4; spec `content-flows.md` F-01…F-08,
 * decisiones 1, 2, 11, 12, 13; A-44'). Vive dentro de `EditModeProvider` (lo monta
 * `AreaEditorShell`) y es el único que llama a las acciones de contenido:
 *
 * - **Sala sin cambios (decisión 12):** toda entrada a un flujo pasa por `requireClean`. Con cambios
 *   sin guardar abre "Tenés cambios sin guardar…" · `Guardar y seguir` (guarda; si sale bien, sigue;
 *   si falla, no abre nada) · `Cancelar`.
 * - **Resultado:** con éxito, `CONTENT_APPLIED` con el `state` que devolvió la acción (la versión la
 *   trae el servidor; nunca se calcula) — reinicia el historial y selecciona el estante nuevo. Con
 *   `CONFLICT`, el formulario se cierra **conservando lo escrito** (en memoria, con sus fotos) y la
 *   sala se recarga con `loadRoomEditState`. R-04 / R-06 con `details.shelfId`: selecciona el estante
 *   que ya existe. Otro error: queda en el formulario (`role="alert"`).
 * - **Modo ubicar** (`PLACE_START`): bandeja, menú, aviso "Ubicar de nuevo", entrada
 *   `?ubicar=obra:{id}[&restaurar=1]` (P4.T5) y `?archivar=obra:{id}` (barra de la obra).
 * - "Sin ubicar (N)": `listUnplaced` al abrir el editor, al abrir la bandeja y después de cada acción.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { defaultShelfSize } from '@/domain/work-size'
import type { GridRect } from '@/domain/types'

import { AddMenu, type AddOption } from '../AddHere'
import { ArchiveDialog } from '../ArchiveDialog'
import { useEditMode } from '../EditModeProvider'
import { present, type MessageAction } from '../EditModeProvider/reducer'
import { rowHeightFor } from '../GridEditor/layout'
import {
  SeriesQuickForm,
  WorkQuickForm,
  firstAspect,
  toNewWork,
  toSeriesWorks,
  type SeriesDraft,
  type SeriesEntry,
  type SubmitOutcome,
  type WorkDraft,
} from '../QuickForms'
import { SeriesWorksEditor, seriesEntries } from '../SeriesWorksEditor'
import { UnplacedTray, countUnplaced, type TrayMode, type UnplacedPick } from '../UnplacedTray'
import type { ContentActionResult, ContentApi, UploadMode } from './api'
import { ContentFlowsContext, type ContentFlowsValue, type PlaceRequest } from './context'
import { DirtyGate } from './DirtyGate'
import {
  firstFree,
  fitGrid,
  occupiedOf,
  parsePlaceParam,
  visibleRow,
  withoutPlaceParam,
} from './geometry'

/** Tamaño del fantasma de "+ acá" (una obra sin foto todavía: 6 × 4, decisión 3). */
export const ADD_SIZE = defaultShelfSize({ kind: 'work', aspect: null })
const SERIES_SIZE = defaultShelfSize({ kind: 'series' })

export const NETWORK_MESSAGE = 'No se pudo completar. Revisá la conexión y probá de nuevo.'
export const conflictText = (title: string) =>
  `La sala cambió desde que la abriste; la recargamos. Revisá si «${title}» ya está y, si no, probá de nuevo.`
export const createdText = (title: string) =>
  `Creaste «${title}». Para sacarla de la sala, quitá su estante.`
export const alreadyHereText = (title: string) => `«${title}» ya está en esta sala.`

type Dialog =
  | { type: 'gate'; then: () => void }
  | { type: 'menu'; grid: GridRect }
  | { type: 'work'; grid: GridRect }
  | { type: 'series'; grid: GridRect }
  | { type: 'tray'; mode: TrayMode; grid: GridRect | null }
  | { type: 'series-works'; seriesId: number; title: string; initial: SeriesEntry[] }
  | { type: 'archive'; workId: number; title: string }

export interface ContentFlowsProviderProps {
  api: ContentApi
  uploadMode: UploadMode
  children: ReactNode
}

/** La fila visible arriba de la grilla del editor (A-30). Sin grilla medida, 0. */
function measureVisibleRow(): number {
  if (typeof document === 'undefined') return 0
  const grid = document.querySelector<HTMLElement>('[data-grid-editor]')
  if (!grid) return 0
  const rect = grid.getBoundingClientRect()
  const bar = document.querySelector<HTMLElement>('[data-edit-bar]')?.getBoundingClientRect()
  return visibleRow(rect.top, bar?.bottom ?? 0, rowHeightFor(rect.width || grid.clientWidth))
}

export function ContentFlowsProvider({ api, uploadMode, children }: ContentFlowsProviderProps) {
  const { state, dispatch, dirty, save, wide } = useEditMode()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)
  const [unplacedCount, setUnplacedCount] = useState<number | null>(null)
  // decisión 12: lo que sigue a "Guardar y seguir", cuando la sala ya quedó guardada
  const pending = useRef<(() => void) | null>(null)
  // borradores en memoria: sobreviven a un CONFLICT (spec, "Conflictos")
  const [drafts, setDrafts] = useState<{ work: WorkDraft | null; series: SeriesDraft | null }>({
    work: null,
    series: null,
  })
  const seriesWorksDraft = useRef<{ seriesId: number; works: SeriesEntry[] } | null>(null)
  // lo último del estado para las acciones (las llaman cierres viejos de diálogos y banners)
  const latest = useRef({ state, dirty })
  useLayoutEffect(() => {
    latest.current = { state, dirty }
  })

  const areaId = state.area.id
  const room = () => ({
    areaId: latest.current.state.area.id,
    expectedVersion: latest.current.state.area.layoutVersion,
  })
  const occupied = () => occupiedOf(present(latest.current.state))
  const close = useCallback(() => setDialog(null), [])

  // ---------------------------------------------------------------- "Sin ubicar (N)"
  const refreshUnplaced = useCallback(() => {
    void api
      .listUnplaced({ areaId })
      .then((res) => {
        if (res.ok) setUnplacedCount(countUnplaced(res.data))
      })
      .catch(() => {})
  }, [api, areaId])

  useEffect(() => {
    if (wide === true) refreshUnplaced()
  }, [wide, refreshUnplaced])

  // ---------------------------------------------------------------- decisión 12
  /** Corre `then` con la sala limpia: si hay cambios, primero "Guardar y seguir". */
  const requireClean = (then: () => void) => {
    if (latest.current.dirty) setDialog({ type: 'gate', then })
    else then()
  }

  // `then` corre después del render que deja la sala guardada (la versión nueva ya está en `latest`)
  const savedVersion = state.area.layoutVersion
  useEffect(() => {
    const then = pending.current
    if (!then || dirty) return
    pending.current = null
    then()
  }, [savedVersion, dirty])

  const saveAndContinue = async (then: () => void) => {
    const ok = await save()
    setDialog(null)
    if (ok) pending.current = then
  }

  // ---------------------------------------------------------------- resultados
  /**
   * Recarga la sala y deja `text`: como error (CONFLICT) o, tras una acción que salió bien pero no
   * trajo `state` (restaurar sin lugar), como aviso normal con su selección y sus botones (P4.T6:
   * antes salía siempre como error, en `role="alert"`).
   */
  const reloadRoom = async (
    text: string,
    done: { tone: 'info' | 'error'; select?: number | null; actions?: MessageAction[] } = {
      tone: 'error',
    },
  ) => {
    try {
      const res = await api.loadRoomEditState({ areaId: room().areaId })
      if (res.ok) {
        dispatch({
          type: 'CONTENT_APPLIED',
          state: res.data,
          select: done.select ?? null,
          tone: done.tone,
          text,
          actions: done.actions,
        })
        return
      }
    } catch {
      // cae al aviso de abajo
    }
    dispatch({
      type: 'NOTIFY',
      tone: done.tone,
      text: `${text} Si no ves los cambios, recargá la página.`,
    })
  }

  /**
   * Aplica el resultado de una acción de escritura. `success` arma el mensaje y qué seleccionar.
   * Nunca lanza.
   */
  async function apply<T>(
    run: () => Promise<ContentActionResult<T>>,
    title: string,
    success: (data: T) => { select?: number | null; text: string; actions?: MessageAction[] },
  ): Promise<SubmitOutcome & { data?: T }> {
    let result: ContentActionResult<T>
    try {
      result = await run()
    } catch (error) {
      console.error('[content] action-failed', error)
      return { ok: false, message: NETWORK_MESSAGE, closed: false }
    }
    if (result.ok) {
      const done = success(result.data)
      if (result.state) {
        dispatch({
          type: 'CONTENT_APPLIED',
          state: result.state,
          select: done.select,
          text: done.text,
          actions: done.actions,
        })
      } else
        await reloadRoom(done.text, { tone: 'info', select: done.select, actions: done.actions })
      refreshUnplaced()
      return { ok: true, data: result.data }
    }
    if (result.code === 'CONFLICT') {
      await reloadRoom(conflictText(title))
      return { ok: false, message: result.message, closed: true }
    }
    const existing = result.details?.shelfId
    if (
      (result.code === 'R-04_VIOLATION' || result.code === 'R-06_VIOLATION') &&
      typeof existing === 'number' &&
      present(latest.current.state).some((s) => s.id === existing)
    ) {
      dispatch({ type: 'PLACE_CANCEL' })
      dispatch({ type: 'SELECT', id: existing })
      dispatch({ type: 'NOTIFY', tone: 'info', text: alreadyHereText(title) })
      return { ok: false, message: alreadyHereText(title), closed: true }
    }
    return { ok: false, message: result.message, closed: false }
  }

  // ---------------------------------------------------------------- F-01 / F-02
  const submitWork = async (grid: GridRect, draft: WorkDraft): Promise<SubmitOutcome> => {
    const title = draft.title.trim()
    const size = defaultShelfSize({ kind: 'work', aspect: firstAspect(draft.photos) })
    const out = await apply(
      () =>
        api.createWorkAt({
          room: room(),
          grid: fitGrid(grid, size, occupied()),
          work: toNewWork(draft),
        }),
      title,
      (d) => ({ select: d.shelfId, text: createdText(title) }),
    )
    if (out.ok) setDrafts((d) => ({ ...d, work: null }))
    else if (out.closed) setDrafts((d) => ({ ...d, work: draft }))
    if (out.ok || out.closed) setDialog(null)
    return out.ok ? { ok: true, id: out.data?.workId } : out
  }

  const submitSeries = async (grid: GridRect, draft: SeriesDraft): Promise<SubmitOutcome> => {
    const title = draft.title.trim()
    const short = draft.shortDescription.trim()
    const out = await apply(
      () =>
        api.createSeriesAt({
          room: room(),
          grid: fitGrid(grid, SERIES_SIZE, occupied()),
          series: {
            title,
            ...(short ? { shortDescription: short } : {}),
            works: toSeriesWorks(draft.works),
          },
        }),
      title,
      (d) => ({
        select: d.shelfId,
        text: `Creaste la serie «${title}». Para sacarla de la sala, quitá su estante.`,
      }),
    )
    if (out.ok) setDrafts((d) => ({ ...d, series: null }))
    else if (out.closed) setDrafts((d) => ({ ...d, series: draft }))
    if (out.ok || out.closed) setDialog(null)
    return out.ok ? { ok: true, id: out.data?.seriesId } : out
  }

  // ---------------------------------------------------------------- F-03 / F-05 / F-08
  const place = async (grid: GridRect) => {
    const target = latest.current.state.placing
    if (!target || busy) return
    setBusy(true)
    const restored = target.restore
      ? `Restauraste «${target.title}».`
      : `Ubicaste «${target.title}».`
    await apply(
      () =>
        target.kind === 'series'
          ? api.placeSeries({ room: room(), grid, seriesId: target.id })
          : target.restore
            ? api.restoreWork({ workId: target.id, place: { room: room(), grid } })
            : api.placeWork({ room: room(), grid, workId: target.id }),
      target.title,
      (d: { shelfId: number | null }) => ({ select: d.shelfId, text: restored }),
    ).then((out) => {
      if (!out.ok && !out.closed) dispatch({ type: 'NOTIFY', tone: 'error', text: out.message })
    })
    setBusy(false)
  }

  /** Sin pasar por la guarda: lo llaman las entradas que ya la pasaron. */
  const enterPlacing = async (request: PlaceRequest) => {
    if (request.kind === 'series') {
      dispatch({
        type: 'PLACE_START',
        target: {
          kind: 'series',
          id: request.id,
          title: request.title,
          size: SERIES_SIZE,
          restore: false,
        },
      })
      return
    }
    if (request.known) {
      dispatch({
        type: 'PLACE_START',
        target: {
          kind: 'work',
          id: request.id,
          title: request.known.title,
          size: defaultShelfSize({ kind: 'work', aspect: request.known.aspect }),
          restore: false,
        },
      })
      return
    }
    let res: Awaited<ReturnType<ContentApi['loadPlacementTarget']>>
    try {
      res = await api.loadPlacementTarget({ workId: request.id })
    } catch {
      dispatch({ type: 'NOTIFY', tone: 'error', text: NETWORK_MESSAGE })
      return
    }
    if (!res.ok) {
      dispatch({ type: 'NOTIFY', tone: 'error', text: res.message })
      return
    }
    const t = res.data
    const here = latest.current.state.area
    if (t.shelfId !== null) {
      // R-04: ya tiene estante → se selecciona, sin modo ubicar
      if (present(latest.current.state).some((s) => s.id === t.shelfId)) {
        dispatch({ type: 'SELECT', id: t.shelfId })
        dispatch({ type: 'NOTIFY', tone: 'info', text: alreadyHereText(t.title) })
      } else {
        dispatch({
          type: 'NOTIFY',
          tone: 'info',
          text: `«${t.title}» ya tiene su estante en la sala «${t.area?.name ?? ''}».`,
        })
      }
      return
    }
    if (t.area && t.area.id !== here.id) {
      // R-03: una obra se ubica solo en la sala de su área
      dispatch({
        type: 'NOTIFY',
        tone: 'error',
        text: `«${t.title}» es de la sala «${t.area.name}»: se ubica en esa sala.`,
      })
      return
    }
    dispatch({
      type: 'PLACE_START',
      target: {
        kind: 'work',
        id: t.id,
        title: t.title,
        size: defaultShelfSize({ kind: 'work', aspect: t.aspect }),
        // F-08: una archivada se restaura al ubicarla (lo decide su estado, no el parámetro)
        restore: t.status === 'archived',
      },
    })
  }

  const startPlacing = (request: PlaceRequest) => {
    setDialog(null)
    requireClean(() => void enterPlacing(request))
  }

  // "+ acá" → menú → elegir de la bandeja: se ubica directo en el lugar elegido
  const pickFromMenu = async (grid: GridRect, item: UnplacedPick) => {
    setDialog(null)
    const size =
      item.kind === 'series' ? SERIES_SIZE : defaultShelfSize({ kind: 'work', aspect: item.aspect })
    const at = fitGrid(grid, size, occupied())
    setBusy(true)
    const out = await apply(
      () =>
        item.kind === 'series'
          ? api.placeSeries({ room: room(), grid: at, seriesId: item.id })
          : api.placeWork({ room: room(), grid: at, workId: item.id }),
      item.title,
      (d) => ({ select: d.shelfId, text: `Ubicaste «${item.title}».` }),
    )
    setBusy(false)
    if (!out.ok && !out.closed) dispatch({ type: 'NOTIFY', tone: 'error', text: out.message })
  }

  // ---------------------------------------------------------------- F-07 / F-08
  const titleOfWork = (workId: number) => latest.current.state.catalog.works[workId]?.title

  const openArchiveNow = async (workId: number) => {
    let title = titleOfWork(workId)
    if (!title) {
      try {
        const res = await api.loadPlacementTarget({ workId })
        if (!res.ok) {
          dispatch({ type: 'NOTIFY', tone: 'error', text: res.message })
          return
        }
        title = res.data.title
      } catch {
        dispatch({ type: 'NOTIFY', tone: 'error', text: NETWORK_MESSAGE })
        return
      }
    }
    const own = present(latest.current.state).find((s) => s.kind === 'work' && s.work === workId)
    if (own) dispatch({ type: 'SELECT', id: own.id })
    setDialog({ type: 'archive', workId, title })
  }

  const submitArchive = async (workId: number, title: string, showInStorage: boolean) => {
    const out = await apply(
      () => api.archiveWork({ workId, showInStorage, room: room() }),
      title,
      (d) => ({
        select: null,
        text: `Archivaste «${title}»${d.removedShelfId !== null ? ': salió de la sala' : ''}.`,
        actions: [
          {
            type: 'undo-archive',
            workId,
            title,
            grid: d.previousGrid,
            label: 'Deshacer archivado',
          },
        ],
      }),
    )
    if (out.ok || out.closed) setDialog(null)
    return out
  }

  /** Decisión 11: "Deshacer archivado" vuelve al mismo lugar (o sin ubicar si no tenía). */
  const undoArchive = async (workId: number, title: string, grid: GridRect | null) => {
    setBusy(true)
    const out = await apply(
      () => api.restoreWork({ workId, place: grid ? { room: room(), grid } : null }),
      title,
      (d) => ({ select: d.shelfId, text: `Restauraste «${title}».` }),
    )
    setBusy(false)
    if (!out.ok && !out.closed) dispatch({ type: 'NOTIFY', tone: 'error', text: out.message })
  }

  const restoreWithoutPlace = async () => {
    const target = latest.current.state.placing
    if (!target || target.kind !== 'work' || busy) return
    setBusy(true)
    const out = await apply(
      () => api.restoreWork({ workId: target.id, place: null }),
      target.title,
      () => ({
        select: null,
        text: `Restauraste «${target.title}». Quedó sin ubicar: está en "Sin ubicar".`,
      }),
    )
    setBusy(false)
    if (!out.ok && !out.closed) dispatch({ type: 'NOTIFY', tone: 'error', text: out.message })
  }

  // ---------------------------------------------------------------- F-04
  const submitSeriesWorks = async (seriesId: number, title: string, works: SeriesEntry[]) => {
    const shelf = present(latest.current.state).find(
      (s) => s.kind === 'series' && s.series === seriesId,
    )
    const out = await apply(
      () => api.updateSeriesWorks({ seriesId, works: toSeriesWorks(works), room: room() }),
      title,
      () => ({ select: shelf?.id ?? null, text: `Guardaste las obras de la serie «${title}».` }),
    )
    if (out.ok) setDialog(null)
    else if (out.closed) {
      // lo escrito queda: al volver a abrir se retoma
      seriesWorksDraft.current = { seriesId, works }
      setDialog(null)
    }
    return out
  }
  // ---------------------------------------------------------------- entradas
  const addAt = (grid: GridRect) => requireClean(() => setDialog({ type: 'menu', grid }))

  const addFromBar = () =>
    requireClean(() => {
      const grid = firstFree(occupied(), ADD_SIZE, measureVisibleRow())
      setDialog({ type: 'menu', grid })
    })

  const choose = (grid: GridRect, option: AddOption) => {
    if (option === 'work') setDialog({ type: 'work', grid })
    else if (option === 'series') setDialog({ type: 'series', grid })
    else
      setDialog({
        type: 'tray',
        mode: option === 'existing-series' ? 'pick-series' : 'pick-work',
        grid,
      })
  }

  const runMessageAction = (action: MessageAction) => {
    if (action.type === 'place') {
      startPlacing(
        action.kind === 'series'
          ? { kind: 'series', id: action.id, title: action.title }
          : { kind: 'work', id: action.id },
      )
    } else requireClean(() => void undoArchive(action.workId, action.title, action.grid))
  }

  // `?ubicar=obra:{id}[&restaurar=1]` / `?archivar=obra:{id}`: solo con el editor a la vista (D-15:
  // debajo de 1024 px el parámetro queda en la URL hasta que aparezca). Se saca de la URL con la
  // API de historial (Next la integra al router; sin otra vuelta al servidor) y recargar no repite.
  const entered = useRef(false)
  const onEntry = useRef<(signal: NonNullable<ReturnType<typeof parsePlaceParam>>) => void>(
    () => {},
  )
  useLayoutEffect(() => {
    onEntry.current = (signal) => {
      if (signal.action === 'archive') requireClean(() => void openArchiveNow(signal.workId))
      else startPlacing({ kind: 'work', id: signal.workId })
    }
  })
  useEffect(() => {
    if (wide !== true || entered.current) return
    entered.current = true
    const signal = parsePlaceParam(window.location.search)
    if (!signal) return
    window.history.replaceState(window.history.state, '', withoutPlaceParam(window.location))
    console.info(`[edit] entry action=${signal.action} work=${signal.workId}`)
    onEntry.current(signal)
  }, [wide])

  const value: ContentFlowsValue = {
    dialogOpen: dialog !== null,
    busy,
    unplacedCount,
    pinned: dialog?.type === 'menu' ? dialog.grid : null,
    addAt,
    addFromBar,
    openTray: () => requireClean(() => setDialog({ type: 'tray', mode: 'tray', grid: null })),
    startPlacing,
    placeAt: (grid) => void place(grid),
    placeFirstFree: () => {
      const target = latest.current.state.placing
      if (target) void place(firstFree(occupied(), target.size, measureVisibleRow()))
    },
    restoreWithoutPlace: () => void restoreWithoutPlace(),
    cancelPlacing: () => dispatch({ type: 'PLACE_CANCEL' }),
    openArchive: (workId) => requireClean(() => void openArchiveNow(workId)),
    openSeriesWorks: (seriesId) =>
      requireClean(() => {
        const catalog = latest.current.state.catalog
        const kept = seriesWorksDraft.current
        seriesWorksDraft.current = null
        setDialog({
          type: 'series-works',
          seriesId,
          title: catalog.series[seriesId]?.title ?? `Serie ${seriesId}`,
          initial: kept?.seriesId === seriesId ? kept.works : seriesEntries(seriesId, catalog),
        })
      }),
    runMessageAction,
  }

  return (
    <ContentFlowsContext.Provider value={value}>
      {children}
      {dialog?.type === 'gate' ? (
        <DirtyGate onSave={() => saveAndContinue(dialog.then)} onCancel={close} />
      ) : null}
      {dialog?.type === 'menu' ? (
        <AddMenu onChoose={(o) => choose(dialog.grid, o)} onClose={close} />
      ) : null}
      {dialog?.type === 'work' ? (
        <WorkQuickForm
          api={api}
          uploadMode={uploadMode}
          initial={drafts.work}
          onSubmit={(d) => submitWork(dialog.grid, d)}
          onCancel={() => {
            setDrafts((d) => ({ ...d, work: null }))
            close()
          }}
        />
      ) : null}
      {dialog?.type === 'series' ? (
        <SeriesQuickForm
          api={api}
          uploadMode={uploadMode}
          areaId={areaId}
          initial={drafts.series}
          onSubmit={(d) => submitSeries(dialog.grid, d)}
          onCancel={() => {
            setDrafts((d) => ({ ...d, series: null }))
            close()
          }}
        />
      ) : null}
      {dialog?.type === 'tray' ? (
        <UnplacedTray
          api={api}
          areaId={areaId}
          mode={dialog.mode}
          onCount={dialog.mode === 'tray' ? setUnplacedCount : undefined}
          onClose={close}
          onPick={(item) => {
            if (dialog.grid) void pickFromMenu(dialog.grid, item)
            else
              startPlacing(
                item.kind === 'series'
                  ? { kind: 'series', id: item.id, title: item.title }
                  : {
                      kind: 'work',
                      id: item.id,
                      known: { title: item.title, aspect: item.aspect },
                    },
              )
          }}
        />
      ) : null}
      {dialog?.type === 'series-works' ? (
        <SeriesWorksEditor
          api={api}
          uploadMode={uploadMode}
          areaId={areaId}
          title={dialog.title}
          initial={dialog.initial}
          onSubmit={(works) => submitSeriesWorks(dialog.seriesId, dialog.title, works)}
          onCancel={close}
        />
      ) : null}
      {dialog?.type === 'archive' ? (
        <ArchiveDialog
          title={dialog.title}
          onSubmit={(show) => submitArchive(dialog.workId, dialog.title, show)}
          onCancel={close}
        />
      ) : null}
    </ContentFlowsContext.Provider>
  )
}
