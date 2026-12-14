'use client'

/**
 * `/museo`: el plano (del servidor, `children`) y el recorrido 3D encima (museum-view.md → "Qué ve
 * el visitante"). Este componente es liviano: three.js llega en un fragmento aparte
 * (`next/dynamic` sin SSR) solo si el navegador tiene WebGL2 y no pidió movimiento reducido.
 *
 * - Con WebGL: el plano mientras carga; el 3D aparece encima cuando está listo.
 * - Sin WebGL, o si el 3D falló o perdió el contexto: el plano con un aviso.
 * - `prefers-reduced-motion`: el plano, con el botón "Recorrer en 3D".
 * - Siempre: "Ver plano" / "Volver al recorrido".
 */

import dynamic from 'next/dynamic'
import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react'

import type { MuseumContext, MuseumGraph } from '@/domain/museum/types'
import type { MascotData } from '@/server/queries/mascot'
import type { MuseumVisual } from '@/server/queries/museum'

import styles from './MuseumStage.module.css'
import type { DoorLinkView } from './ui'

const MuseumView = dynamic(() => import('./MuseumView'), { ssr: false })

export interface MuseumStageProps {
  graph: MuseumGraph
  ctx: MuseumContext
  visuals: MuseumVisual[]
  doors: DoorLinkView[]
  /** `?prueba` permitido (fuera de producción o con sesión). */
  allowTestMode: boolean
  /** El bichito (mascot.md): solo para el visitante. */
  mascot?: MascotData | null
  children: ReactNode
}

type Mode = 'checking' | 'loading' | '3d' | 'plan'
type Reason = 'nowebgl' | 'reduced' | 'chosen' | null

interface Env {
  webgl: boolean
  reduced: boolean
  search: string
}

function hasWebGL2(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

// El entorno no cambia durante la visita (salvo "reducir movimiento"): se lee una vez.
let envCache: Env | null = null
function readEnv(): Env {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!envCache || envCache.reduced !== reduced) {
    envCache = { webgl: hasWebGL2(), reduced, search: window.location.search }
  }
  return envCache
}
function subscribeEnv(onChange: () => void) {
  const q = window.matchMedia('(prefers-reduced-motion: reduce)')
  q.addEventListener('change', onChange)
  return () => q.removeEventListener('change', onChange)
}

export function MuseumStage({
  graph,
  ctx,
  visuals,
  doors,
  allowTestMode,
  mascot,
  children,
}: MuseumStageProps) {
  // null en el servidor y en la hidratación: se muestra el plano
  const env = useSyncExternalStore<Env | null>(subscribeEnv, readEnv, () => null)
  /** Lo que eligió el visitante con los botones. */
  const [choice, setChoice] = useState<'plan' | '3d' | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  const testMode = !!env && allowTestMode && new URLSearchParams(env.search).has('prueba')
  const reduced = env?.reduced ?? false
  const wants3d =
    !!env && env.webgl && !failed && (choice === '3d' || (choice === null && !reduced))
  // una vez cargado queda montado (pausado) mientras se mira el plano: volver no recarga nada
  const mounted = wants3d || (ready && !failed)

  let mode: Mode
  let reason: Reason = null
  if (!env) mode = 'checking'
  else if (!env.webgl || failed) {
    mode = 'plan'
    reason = 'nowebgl'
  } else if (!wants3d) {
    mode = 'plan'
    reason = choice === 'plan' ? 'chosen' : 'reduced'
  } else mode = ready ? '3d' : 'loading'

  const onReady = useCallback(() => setReady(true), [])
  const onFail = useCallback(() => {
    console.warn('[museum] fallback=plan')
    setFailed(true)
  }, [])
  const showPlan = useCallback(() => setChoice('plan'), [])
  const show3d = useCallback(() => setChoice('3d'), [])

  const planVisible = mode !== '3d'

  return (
    <div className={styles.stage} data-museum-mode={mode}>
      {mounted ? (
        <div className={planVisible ? styles.offstage : styles.onstage}>
          <MuseumView
            graph={graph}
            ctx={ctx}
            visuals={visuals}
            doors={doors}
            reduced={reduced}
            testMode={testMode}
            onReady={onReady}
            onFail={onFail}
            onShowPlan={showPlan}
            paused={planVisible}
            mascot={mascot}
          />
        </div>
      ) : null}

      {mode === 'plan' ? (
        <div className={styles.planBar} role="status">
          {reason === 'nowebgl' ? (
            <p>Tu navegador no puede mostrar el recorrido 3D: usá el plano.</p>
          ) : (
            <button type="button" onClick={show3d} data-museum-show-3d>
              {reason === 'chosen' ? 'Volver al recorrido' : 'Recorrer en 3D'}
            </button>
          )}
        </div>
      ) : null}

      {/* el plano siempre está: oculto a la vista (no a los lectores) cuando el 3D está encima */}
      <div className={planVisible ? undefined : styles.srOnly} data-museum-plan-wrap>
        {children}
      </div>
    </div>
  )
}
