/**
 * Plano del museo (museum-view.md → "Plano alternativo", P5.T5). Del servidor y sin JS: un SVG por
 * piso (de arriba hacia abajo) con cada puerta como `<a href>`, las escaleras con el piso al que
 * llevan y, debajo, la lista "Salas de este piso" en orden de recorrido. Es lo que ven los
 * navegadores sin WebGL, con movimiento reducido o mientras carga el 3D, y lo que leen los
 * buscadores y los lectores de pantalla.
 */

import Link from 'next/link'

import type { MuseumIssue } from '@/domain/museum/types'
import type { MuseumContext, MuseumGraph } from '@/domain/museum/types'
import { cx } from '../lib/helpers'
import styles from './MuseumPlan.module.css'
import { planFloors, viewBox, type PlanDoorLink } from './plan-data'

export interface MuseumPlanProps {
  graph: MuseumGraph
  ctx: MuseumContext
  doors: PlanDoorLink[]
  /** Solo en modo edición: los avisos y errores de `validateMuseum`. */
  issues?: MuseumIssue[]
  className?: string
  /** Oculto a la vista (el 3D está encima) pero no a los lectores de pantalla. */
  visuallyHidden?: boolean
}

const PIECE_CLASS = {
  node: styles.node,
  hall: styles.hall,
  curve: styles.hall,
  stairs: styles.stairs,
} as const

export function MuseumPlan({
  graph,
  ctx,
  doors,
  issues = [],
  className,
  visuallyHidden = false,
}: MuseumPlanProps) {
  const floors = planFloors(graph, ctx, doors)
  const links = new Map(doors.map((d) => [d.fixture, d]))
  const multi = floors.length > 1

  return (
    <section
      className={cx(styles.plan, visuallyHidden && styles.hidden, className)}
      aria-labelledby="plano-titulo"
      data-museum-plan
    >
      <h2 id="plano-titulo" className={styles.title}>
        Plano del museo
      </h2>
      {multi ? (
        <nav aria-label="Pisos" className={styles.tabs}>
          {floors.map((f) => (
            <a key={f.plan.level} href={`#piso-${f.plan.level}`}>
              {f.plan.name}
            </a>
          ))}
        </nav>
      ) : null}

      {issues.length > 0 ? (
        <div className={styles.issues} role="status" data-museum-issues>
          <p>El museo tiene avisos:</p>
          <ul>
            {issues.map((i, n) => (
              <li key={n} data-level={i.level}>
                {i.message} <small>({i.code})</small>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {floors.map(({ plan, rooms }) => (
        <section
          key={plan.level}
          id={`piso-${plan.level}`}
          className={styles.floor}
          aria-labelledby={`piso-${plan.level}-titulo`}
        >
          <h3 id={`piso-${plan.level}-titulo`} className={styles.floorName}>
            {plan.name}
          </h3>
          <svg
            className={styles.map}
            viewBox={viewBox(plan)}
            // `group`, no `img`: adentro hay links (puertas, escaleras) y una imagen no puede tener
            // contenido interactivo (axe: nested-interactive)
            role="group"
            aria-label={`Plano de ${plan.name}`}
            preserveAspectRatio="xMidYMid meet"
          >
            {plan.pieces.map((p) => (
              <polygon
                key={'node' in p.ref ? `n-${p.ref.node}` : `e-${p.ref.edge}`}
                className={PIECE_CLASS[p.kind]}
                points={p.outline.map(([x, z]) => `${x},${z}`).join(' ')}
              />
            ))}
            {plan.stairs.map((s) => (
              <a key={s.edge} href={`#piso-${s.toLevel}`} className={styles.stairsLink}>
                <text x={s.at[0]} y={s.at[1]} textAnchor="middle" dominantBaseline="middle">
                  {s.label}
                </text>
              </a>
            ))}
            {plan.doors.map((d) => {
              const link = links.get(d.id)
              if (!link) return null
              const [nx, nz] = d.normal
              // la puerta es un trazo sobre la pared; la cartela, hacia adentro del pasillo
              const half = d.width / 2
              const [tx, tz] = [-nz, nx]
              return (
                <a
                  key={d.id}
                  href={link.href}
                  className={cx(styles.door, !link.visible && styles.unpublished)}
                  data-plan-door={d.id}
                >
                  <line
                    x1={d.at[0] - tx * half}
                    y1={d.at[1] - tz * half}
                    x2={d.at[0] + tx * half}
                    y2={d.at[1] + tz * half}
                  />
                  <text
                    x={d.at[0] + nx * 150}
                    y={d.at[1] + nz * 150}
                    textAnchor={Math.abs(nx) > 0.5 ? (nx > 0 ? 'start' : 'end') : 'middle'}
                    dominantBaseline="middle"
                  >
                    {link.name}
                  </text>
                </a>
              )
            })}
          </svg>
          {rooms.length > 0 ? (
            <>
              <h4 className={styles.listTitle}>Salas de este piso</h4>
              <ul className={styles.rooms}>
                {rooms.map((r) => (
                  <li key={r.fixture}>
                    <Link href={r.href} data-plan-room={r.fixture}>
                      {r.name}
                    </Link>
                    {r.visible ? null : <span className={styles.badge}>no publicado</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ))}
    </section>
  )
}
