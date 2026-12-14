'use client'

/**
 * Barra del modo edición (spec `edit-mode.md`, "Barra"; A-41, A-50, D-15).
 *
 * - `EditBar`: la de la sala de un área. `Modo edición · {área} [badge]` · Deshacer · Rehacer ·
 *   Guardar · Descartar · Ver como visitante · Abrir en el admin · Salir. Mensajes en una región
 *   `aria-live="polite"`; errores de guardado en `role="alert"`. Debajo de 1024 px (D-15) solo dice
 *   "Editá desde una computadora" y deja Salir.
 * - `EditStatusBar`: la de las demás páginas ("solo navegación", decisión 7) y la de la sesión
 *   vencida (A-50: hay cookie de Draft Mode pero no sesión de Payload).
 *
 * P4.T4 (con `ContentFlowsProvider`): `Agregar…` (alternativa con teclado de "+ acá") y
 * `Sin ubicar (N)` (la bandeja), y los botones de los mensajes ("Ubicar de nuevo", "Deshacer
 * archivado"). Sin el proveedor no aparecen.
 *
 * "Salir" es un `<form method="post" action="/editar/salir">`, nunca un `<Link>` (el prefetch
 * borraría la cookie antes del clic). La barra ocupa su alto arriba (`position: sticky`) y no achica
 * el ancho de la sala: la grilla mide lo mismo que la pública (paridad).
 */

import { usePathname } from 'next/navigation'
import { useRef, type FormEvent, type ReactNode } from 'react'

import type { AreaStatus } from '@/domain/types'

import { ConflictDialog } from '../ConflictDialog'
import { useOptionalContentFlows } from '../ContentFlows/context'
import { useEditMode } from '../EditModeProvider'
import controls from '../lib/controls.module.css'
import { StatusBadge } from '../StatusBadge'
import { useLeaveGuard, type RequestLeave } from '../UnsavedGuard'
import styles from './EditBar.module.css'

/** Texto del badge de un área que no está abierta al público (R-16). */
export const AREA_STATUS_LABEL: Record<Exclude<AreaStatus, 'active'>, string> = {
  disabled: 'deshabilitada',
  archived: 'archivada',
}

/** Ruta actual para volver al salir (`a` del formulario). */
function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`
}

/**
 * "Salir" (A-41'): POST a `/editar/salir` con la página actual. Con `guard`, antes pregunta si hay
 * cambios sin guardar; confirmado, envía el formulario sin volver a pasar por `onSubmit`.
 */
function ExitForm({ fallbackPath, guard }: { fallbackPath: string; guard?: RequestLeave }) {
  const formRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (inputRef.current) inputRef.current.value = currentPath()
    if (!guard) return
    event.preventDefault()
    guard(() => formRef.current?.submit())
  }
  return (
    <form
      ref={formRef}
      method="post"
      action="/editar/salir"
      className={styles.exit}
      onSubmit={onSubmit}
    >
      <input ref={inputRef} type="hidden" name="a" defaultValue={fallbackPath} />
      <button type="submit" className={controls.button}>
        Salir
      </button>
    </form>
  )
}

function Frame({ children, after }: { children: ReactNode; after?: ReactNode }) {
  return (
    <div className={`ctx-plaque ${styles.root}`} data-edit-bar>
      <div role="toolbar" aria-label="Modo edición" className={styles.bar}>
        {children}
      </div>
      {after}
    </div>
  )
}

const timeFormat = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** La barra de la sala en modo edición (dentro de `EditModeProvider`). */
export function EditBar() {
  const {
    state,
    dispatch,
    dirty,
    canUndo,
    canRedo,
    saveAvailable,
    canSave,
    save,
    wide,
    draftOffer,
    recoverDraft,
    dismissDraft,
    spots,
  } = useEditMode()
  const guard = useLeaveGuard()
  const flows = useOptionalContentFlows()
  const { area, viewAsVisitor, message, placing } = state
  const saving = state.save.status === 'saving'
  const conflict = state.save.status === 'conflict'
  const fallbackPath = `/area/${area.slug}`

  const title = (
    <p className={styles.title}>
      <strong>Modo edición</strong> · <span>{area.name}</span>
      {area.status !== 'active' ? (
        <StatusBadge label={`Sala ${AREA_STATUS_LABEL[area.status]}`} />
      ) : null}
    </p>
  )

  // D-15: antes de hidratar no se sabe el ancho; se ve solo lo que no depende de él
  if (wide !== true) {
    return (
      <Frame>
        {title}
        {wide === false ? (
          <p className={styles.note} data-edit-small>
            Editá desde una computadora
          </p>
        ) : null}
        <ExitForm fallbackPath={fallbackPath} guard={guard} />
      </Frame>
    )
  }

  const editingLocked = viewAsVisitor
  const info = message?.tone === 'info' ? message : null
  const error = message?.tone === 'error' ? message : null

  return (
    <Frame
      after={
        <div className={styles.feedback}>
          {draftOffer ? (
            <div
              className={`ctx-plaque ${styles.message}`}
              role="group"
              aria-label="Borrador local"
            >
              <span>Tenés cambios sin guardar de {timeFormat.format(draftOffer.savedAt)}.</span>
              <button type="button" className={controls.button} onClick={recoverDraft}>
                Recuperar
              </button>
              <button type="button" className={controls.button} onClick={dismissDraft}>
                Descartar
              </button>
            </div>
          ) : null}
          {/* A-44': diálogo de conflicto y, tras "Cancelar", el aviso con "Recargar la sala" */}
          <ConflictDialog noteClassName={styles.message} />
          <div aria-live="polite" className={styles.live}>
            {info ? (
              <p key={info.id} className={`ctx-plaque ${styles.message}`}>
                {info.text}
                {info.links?.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.link}
                  >
                    {link.label}
                  </a>
                ))}
                {flows
                  ? info.actions?.map((action) => (
                      <button
                        key={`${action.type}:${action.type === 'place' ? action.id : action.workId}`}
                        type="button"
                        className={controls.button}
                        disabled={flows.busy}
                        data-message-action={action.type}
                        onClick={() => flows.runMessageAction(action)}
                      >
                        {action.label}
                      </button>
                    ))
                  : null}
              </p>
            ) : null}
          </div>
          <div role="alert" className={styles.live}>
            {error ? (
              <p key={error.id} className={`ctx-plaque ${styles.message} ${styles.error}`}>
                {error.text}
              </p>
            ) : null}
          </div>
        </div>
      }
    >
      {title}
      <div className={styles.group}>
        <button
          type="button"
          className={controls.button}
          disabled={!canUndo || editingLocked}
          onClick={() => dispatch({ type: 'UNDO' })}
          aria-keyshortcuts="Control+Z Meta+Z"
        >
          Deshacer
        </button>
        <button
          type="button"
          className={controls.button}
          disabled={!canRedo || editingLocked}
          onClick={() => dispatch({ type: 'REDO' })}
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
        >
          Rehacer
        </button>
      </div>
      <div className={styles.group}>
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={!canSave}
          onClick={() => void save()}
          aria-keyshortcuts="Control+S Meta+S"
          aria-busy={saving || undefined}
          title={
            !saveAvailable
              ? 'Guardar todavía no está disponible'
              : conflict
                ? 'La sala cambió: recargala para guardar'
                : undefined
          }
        >
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
        <button
          type="button"
          className={controls.button}
          disabled={!dirty || editingLocked}
          onClick={() => dispatch({ type: 'DISCARD' })}
        >
          Descartar
        </button>
        {dirty ? (
          <span className={styles.dirty} data-dirty>
            Cambios sin guardar
          </span>
        ) : null}
      </div>
      {flows ? (
        <div className={styles.group}>
          <button
            type="button"
            className={controls.button}
            disabled={editingLocked || !!placing || flows.busy}
            aria-haspopup="dialog"
            onClick={flows.addFromBar}
          >
            Agregar…
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={editingLocked || !!placing || flows.busy}
            aria-haspopup="dialog"
            data-unplaced-count={flows.unplacedCount ?? undefined}
            onClick={flows.openTray}
          >
            {flows.unplacedCount === null ? 'Sin ubicar' : `Sin ubicar (${flows.unplacedCount})`}
          </button>
        </div>
      ) : null}
      {saveAvailable ? (
        <div className={styles.group}>
          {/* F-14 (P5.T7): escondites del bichito de la sala */}
          <button
            type="button"
            className={controls.button}
            aria-pressed={spots.tool}
            disabled={editingLocked || !!placing}
            onClick={spots.toggleTool}
            data-spots-tool
          >
            Escondites{spots.list.length ? ` (${spots.list.length})` : ''}
          </button>
        </div>
      ) : null}
      <div className={styles.group}>
        <button
          type="button"
          className={controls.button}
          aria-pressed={viewAsVisitor}
          onClick={() => dispatch({ type: 'TOGGLE_VISITOR' })}
        >
          Ver como visitante
        </button>
        <a
          className={controls.button}
          href={`/admin/collections/areas/${area.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir en el admin
        </a>
      </div>
      <ExitForm fallbackPath={fallbackPath} guard={guard} />
    </Frame>
  )
}

export interface EditStatusBarProps {
  /** `navigation`: página que todavía no se edita acá. `expired`: cookie sin sesión (A-50). */
  kind: 'navigation' | 'expired'
  /**
   * En el layout: no dibujarse en las salas (`/area/…`) ni en `/museo`, que traen su propia barra
   * (la completa o la de sesión vencida).
   */
  skipAreaPages?: boolean
}

/** Barra "solo navegación" (decisión 7) o "Tu sesión venció" (AC-edit-06). Solo Salir. */
export function EditStatusBar({ kind, skipAreaPages = false }: EditStatusBarProps) {
  const pathname = usePathname() ?? '/museo'
  // las salas y el museo traen su propia barra (la del editor de plano en `/museo`)
  if (skipAreaPages && (pathname.startsWith('/area/') || pathname === '/museo' || pathname === '/'))
    return null
  return (
    <Frame>
      <p className={styles.title}>
        <strong>Modo edición</strong>
      </p>
      <p className={styles.note} data-edit-status={kind}>
        {kind === 'expired' ? (
          <>
            Tu sesión venció.{' '}
            <a href="/admin/login" target="_blank" rel="noopener noreferrer">
              Iniciá sesión en el admin
            </a>{' '}
            y volvé a entrar.
          </>
        ) : (
          'Esta página todavía no se edita acá.'
        )}
      </p>
      <ExitForm fallbackPath={pathname} />
    </Frame>
  )
}
