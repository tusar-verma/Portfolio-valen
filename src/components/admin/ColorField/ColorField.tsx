'use client'

/**
 * Campo de color del tema personalizado (spec `theme.md`, AC-theme-10): un `<input type="color">`
 * y un campo de texto hex sincronizados, con muestras sobre pared y cartela.
 * Hex inválido: borde de error y mensaje, sin tocar el valor guardado. Vacío: hereda del preset base.
 */

import { useAllFormFields, useField } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'
import { useState } from 'react'

import { THEME_TOKENS, isHexColor, type ThemeToken } from '@/domain/theme'
import { colorPath, inheritedColor, type FormFieldsLike } from '../lib/theme-form'

export const COLOR_ERROR = 'Usá un color como #1f3340'

const isToken = (v: string): v is ThemeToken => (THEME_TOKENS as readonly string[]).includes(v)

const labelOf = (label: unknown, fallback: string) => (typeof label === 'string' ? label : fallback)

export function ColorField({ path, field }: TextFieldClientProps) {
  const { value, setValue } = useField<string>({ path })
  const [fields] = useAllFormFields()
  const token = path.split('.').pop() ?? ''
  const inherited = isToken(token) ? inheritedColor(fields as FormFieldsLike, token) : '#000000'

  const stored = typeof value === 'string' ? value : ''
  const [text, setText] = useState(stored)

  // Si el valor cambia desde afuera (botón "cargar preset", recarga), el texto lo sigue.
  const [seen, setSeen] = useState(stored)
  if (seen !== stored) {
    setSeen(stored)
    setText(stored)
  }

  const empty = text === ''
  const invalid = !empty && !isHexColor(text)
  const effective = isHexColor(text) ? text : inherited

  const commit = (next: string) => {
    setText(next)
    if (next === '') setValue('')
    else if (isHexColor(next)) setValue(next.toLowerCase())
    // Inválido: se muestra el error y no se actualiza el valor.
  }

  const sample = (token: ThemeToken, fallback: string) => {
    const v = (fields as FormFieldsLike)[colorPath(token)]?.value
    return isHexColor(v) ? v : fallback
  }
  const wall = isToken(token)
    ? sample('wall', inheritedColor(fields as FormFieldsLike, 'wall'))
    : '#fff'
  const plaque = isToken(token)
    ? sample('plaque', inheritedColor(fields as FormFieldsLike, 'plaque'))
    : '#fff'
  const inputId = `field-${path.replace(/\./g, '__')}`

  return (
    <div className="field-type color-field" style={{ marginBottom: 'var(--base)' }}>
      <label className="field-label" htmlFor={inputId}>
        {labelOf(field.label, token)}
      </label>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <input
          type="color"
          aria-label={`Selector de color: ${labelOf(field.label, token)}`}
          value={effective}
          onChange={(e) => commit(e.target.value)}
        />
        <input
          id={inputId}
          type="text"
          value={text}
          placeholder={inherited}
          spellCheck={false}
          aria-invalid={invalid}
          onChange={(e) => commit(e.target.value.trim())}
          style={{
            width: '9ch',
            fontFamily: 'monospace',
            border: `1px solid ${invalid ? 'var(--theme-error-500)' : 'var(--theme-elevation-150)'}`,
            opacity: empty ? 0.6 : 1,
          }}
        />
        {empty && <span style={{ opacity: 0.6 }}>(del preset)</span>}
        <span
          aria-hidden="true"
          data-testid="sample-wall"
          style={{
            background: wall,
            color: effective,
            padding: '0 0.5rem',
            border: '1px solid #8884',
          }}
        >
          Aa
        </span>
        <span
          aria-hidden="true"
          data-testid="sample-plaque"
          style={{
            background: plaque,
            color: effective,
            padding: '0 0.5rem',
            border: '1px solid #8884',
          }}
        >
          Aa
        </span>
      </div>
      {invalid && (
        <p role="alert" style={{ color: 'var(--theme-error-500)', margin: '0.25rem 0 0' }}>
          {COLOR_ERROR}
        </p>
      )}
    </div>
  )
}
