'use client'

/**
 * Banner del modo "ubicar" (F-03, F-05, F-08; spec `content-flows.md`, "Modo ubicar"; AC-flow-27):
 * `role="status"` arriba de la grilla. "Elegí dónde va «X»: hacé clic en un lugar libre." ·
 * `Primer lugar libre` · `Cancelar`; al restaurar (decisión 11): "Restaurar «X»: elegí dónde vuelve"
 * + `Restaurar sin ubicar`. Esc también sale (lo atiende el teclado del `AreaEditor`).
 */

import { useOptionalContentFlows } from '../ContentFlows/context'
import { useEditMode } from '../EditModeProvider'
import controls from '../lib/controls.module.css'
import styles from './PlacingBanner.module.css'

export const placingText = (title: string, restore: boolean) =>
  restore
    ? `Restaurar «${title}»: elegí dónde vuelve (hacé clic en un lugar libre).`
    : `Elegí dónde va «${title}»: hacé clic en un lugar libre.`

export function PlacingBanner() {
  const { state } = useEditMode()
  const flows = useOptionalContentFlows()
  const target = state.placing
  if (!target || !flows) return null
  const busy = flows.busy
  return (
    <div className={`ctx-plaque ${styles.banner}`} data-placing-banner>
      <p role="status" className={styles.text}>
        {placingText(target.title, target.restore)}
      </p>
      <div className={styles.buttons}>
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={busy}
          onClick={flows.placeFirstFree}
        >
          Primer lugar libre
        </button>
        {target.restore ? (
          <button
            type="button"
            className={controls.button}
            disabled={busy}
            onClick={flows.restoreWithoutPlace}
          >
            Restaurar sin ubicar
          </button>
        ) : null}
        <button
          type="button"
          className={controls.button}
          disabled={busy}
          onClick={flows.cancelPlacing}
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
