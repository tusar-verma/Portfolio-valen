'use client'

/**
 * Bandeja "Sin ubicar" (spec `content-flows.md`, "Bandeja 'Sin ubicar' y el aviso de F-06"; R-11,
 * R-09, decisiones 1 y 14; AC-flow-32). Lista lo de `listUnplaced({ areaId })`, que se lee al abrir:
 * - las obras publicadas del área de esta sala sin estante propio, con miniatura; las que están en
 *   alguna serie dicen "también en «Serie»";
 * - las series publicadas sin estante en esta sala (F-05).
 * Cada una con `Ubicar`. El selector "Serie que ya existe" (F-05) suma las series en borrador, con su
 * badge (R-16); la bandeja y su "(N)" cuentan solo las publicadas (R-11: un borrador no está "sin
 * ubicar", todavía no se muestra). El mismo componente es el selector de las opciones "Obra sin ubicar de esta
 * sala" y "Serie que ya existe" del menú de "+ acá" (`mode`).
 */

import { useEffect, useState } from 'react'

import controls from '../lib/controls.module.css'
import type { ContentApi, UnplacedSeries, UnplacedWork } from '../ContentFlows/api'
import { ModalDialog } from '../lib/ModalDialog'
import styles from '../QuickForms/QuickForms.module.css'
import { contentStatusLabel, StatusBadge } from '../StatusBadge'

export type UnplacedPick =
  | { kind: 'work'; id: number; title: string; aspect: number | null }
  | { kind: 'series'; id: number; title: string }

export type TrayMode = 'tray' | 'pick-work' | 'pick-series'

const TITLE: Record<TrayMode, string> = {
  tray: 'Sin ubicar',
  'pick-work': 'Obra sin ubicar de esta sala',
  'pick-series': 'Serie que ya existe',
}

/** "también en «A»" / "también en «A» y «B»" (decisión 14). */
export function alsoIn(series: Array<{ title: string }>): string | null {
  if (series.length === 0) return null
  const q = series.map((s) => `«${s.title}»`)
  return `también en ${q.length === 1 ? q[0] : `${q.slice(0, -1).join(', ')} y ${q[q.length - 1]}`}`
}

/** Lo que cuenta "Sin ubicar (N)": obras + series publicadas (los borradores, solo en F-05). */
export function countUnplaced(data: { works: unknown[]; series: UnplacedSeries[] }): number {
  return data.works.length + data.series.filter((s) => s.status === 'published').length
}

export interface UnplacedTrayProps {
  api: ContentApi
  areaId: number
  mode: TrayMode
  onPick: (item: UnplacedPick) => void
  onClose: () => void
  /** Cuántas hay (obras + series), para el "(N)" de la barra. */
  onCount?: (n: number) => void
}

export function UnplacedTray({ api, areaId, mode, onPick, onClose, onCount }: UnplacedTrayProps) {
  const [data, setData] = useState<{ works: UnplacedWork[]; series: UnplacedSeries[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api
      .listUnplaced({ areaId })
      .then((res) => {
        if (!live) return
        if (res.ok) {
          setData(res.data)
          onCount?.(countUnplaced(res.data))
        } else setError(res.message)
      })
      .catch(() => live && setError('No se pudo leer lo que está sin ubicar. Probá de nuevo.'))
    return () => {
      live = false
    }
    // `onCount` cambia en cada render del proveedor: solo se lee al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, areaId])

  const works = mode === 'pick-series' ? [] : (data?.works ?? [])
  const series =
    mode === 'pick-work'
      ? []
      : mode === 'pick-series'
        ? (data?.series ?? [])
        : (data?.series ?? []).filter((s) => s.status === 'published')
  const empty = data !== null && works.length === 0 && series.length === 0

  return (
    <ModalDialog title={TITLE[mode]} onClose={onClose} marker="unplaced-tray">
      <div className={styles.form}>
        {data === null && !error ? <p className={styles.help}>Cargando…</p> : null}
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
        {empty ? (
          <p className={styles.help}>
            {mode === 'pick-series'
              ? 'No hay series sin estante en esta sala.'
              : 'No hay nada sin ubicar en esta sala.'}
          </p>
        ) : null}
        {works.length > 0 ? (
          <section aria-label="Obras sin ubicar">
            {mode === 'tray' ? <h3 className={styles.subheading}>Obras</h3> : null}
            <ul className={styles.list}>
              {works.map((w) => {
                const also = alsoIn(w.series)
                return (
                  <li key={w.id} className={styles.item} data-unplaced-work={w.id}>
                    {w.thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={w.thumbUrl} alt="" className={styles.thumb} />
                    ) : (
                      <span className={styles.thumb} aria-hidden="true" />
                    )}
                    <span className={styles.entryTitle}>
                      {w.title}
                      {also ? <span className={styles.help}>({also})</span> : null}
                    </span>
                    <button
                      type="button"
                      className={controls.button}
                      aria-label={`Ubicar «${w.title}»`}
                      onClick={() =>
                        onPick({ kind: 'work', id: w.id, title: w.title, aspect: w.aspect })
                      }
                    >
                      Ubicar
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ) : null}
        {series.length > 0 ? (
          <section aria-label="Series sin estante en esta sala">
            {mode === 'tray' ? <h3 className={styles.subheading}>Series</h3> : null}
            <ul className={styles.list}>
              {series.map((s) => (
                <li key={s.id} className={styles.item} data-unplaced-series={s.id}>
                  <span className={styles.entryTitle}>
                    {s.title}{' '}
                    {s.status !== 'published' ? (
                      <StatusBadge label={contentStatusLabel(s.status)!} />
                    ) : null}
                  </span>
                  <button
                    type="button"
                    className={controls.button}
                    aria-label={`Ubicar «${s.title}»`}
                    onClick={() => onPick({ kind: 'series', id: s.id, title: s.title })}
                  >
                    Ubicar
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className={styles.actions}>
          <button type="button" className={controls.button} onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}
