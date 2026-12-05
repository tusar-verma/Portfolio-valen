'use client'

/** D-05: `MotionConfig reducedMotion="user"` para todo lo que anime con `motion` (el layout lo monta). */

import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}
