'use client'

/**
 * Buscador de obras para sumar a una serie (F-02, F-04; R-08, decisión 8; spec "Accesibilidad"):
 * `role="combobox"` + `listbox`, resultados anunciados ("5 obras"). Busca con `searchWorks` (obras de
 * cualquier área, sin archivadas; las borradores con su badge) y excluye las que ya están en la
 * lista. Flechas para recorrer, Enter o clic para agregar.
 */

import { useEffect, useId, useState } from 'react'

import type { ContentApi, SearchHit } from '../ContentFlows/api'
import { contentStatusLabel, StatusBadge } from '../StatusBadge'
import styles from './QuickForms.module.css'

export interface WorkSearchProps {
  api: ContentApi
  exclude: number[]
  onPick: (hit: SearchHit) => void
  /** Espera entre teclas antes de buscar (ms). */
  delay?: number
}

export const resultsText = (n: number) =>
  n === 0 ? 'Ninguna obra' : n === 1 ? '1 obra' : `${n} obras`

export function WorkSearch({ api, exclude, onPick, delay = 250 }: WorkSearchProps) {
  const id = useId()
  const listId = `${id}-list`
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [active, setActive] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const excludeKey = exclude.join(',')

  useEffect(() => {
    const query = q.trim()
    if (query === '') return
    let live = true
    const timer = setTimeout(() => {
      const excluded = excludeKey === '' ? [] : excludeKey.split(',').map(Number)
      void api
        .searchWorks({ q: query, exclude: excluded, limit: 10 })
        .then((res) => {
          if (!live) return
          if (res.ok) {
            setHits(res.data.works)
            setError(null)
          } else setError(res.message)
          setActive(0)
        })
        .catch(() => live && setError('No se pudo buscar. Revisá la conexión.'))
    }, delay)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [api, q, excludeKey, delay])

  const shown = q.trim() === '' ? null : hits
  const open = !!shown && shown.length > 0

  const pick = (hit: SearchHit) => {
    onPick(hit)
    setQ('')
    setHits(null)
  }

  return (
    <div className={styles.search}>
      <label htmlFor={id} className={styles.label}>
        Buscar obra…
      </label>
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${shown[active]?.id}` : undefined}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (!open) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(shown.length - 1, a + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(0, a - 1))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            const hit = shown[active]
            if (hit) pick(hit)
          }
        }}
      />
      <ul id={listId} role="listbox" aria-label="Obras encontradas" className={styles.results}>
        {open
          ? shown.map((hit, index) => {
              const badge = contentStatusLabel(hit.status)
              return (
                <li
                  key={hit.id}
                  id={`${listId}-${hit.id}`}
                  role="option"
                  aria-selected={index === active}
                  className={styles.result}
                  data-search-hit={hit.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(hit)}
                >
                  {hit.title}
                  {hit.area ? <span className={styles.help}> · {hit.area.name}</span> : null}
                  {badge ? <StatusBadge label={badge} /> : null}
                </li>
              )
            })
          : null}
      </ul>
      <p className={styles.help} aria-live="polite" data-search-count>
        {shown ? resultsText(shown.length) : ''}
      </p>
      {error ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  )
}
