/** D-06 / V-03: `<ViewTransition>` de React como mejora; si el React del entorno no lo trae, no hace nada. */

import * as React from 'react'
import type { ReactNode } from 'react'

type ViewTransitionComponent = React.ComponentType<{
  children?: ReactNode
  default?: string
  enter?: Record<string, string> | string
  exit?: Record<string, string> | string
}>

// Solo el React de Next (canary) lo exporta; el de `node_modules` (tests) no.
const ViewTransition = (React as unknown as { ViewTransition?: ViewTransitionComponent })
  .ViewTransition

/**
 * Envuelve el contenido de la página. Navegar con `transitionTypes={['door-open']}` (DoorLink)
 * dispara el giro de la puerta (CSS en `tokens.css`); sin ese tipo, `default="none"` evita
 * animaciones no pedidas. Sin soporte del navegador, la navegación es la normal.
 */
export function ViewTransitionBoundary({ children }: { children: ReactNode }) {
  if (!ViewTransition) return <>{children}</>
  return (
    <ViewTransition
      default="none"
      enter={{ 'door-open': 'door-in', default: 'none' }}
      exit={{ 'door-open': 'door-out', default: 'none' }}
    >
      {children}
    </ViewTransition>
  )
}
