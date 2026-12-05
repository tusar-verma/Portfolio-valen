'use client'

/**
 * Informe de contraste en vivo (spec `theme.md`) y botón "Cargar los colores del preset base".
 * Usa el mismo cálculo (`checkThemeContrast`) que corre en el servidor al guardar.
 */

import { useAllFormFields, useForm } from '@payloadcms/ui'

import { THEME_TOKENS, checkThemeContrast, formatRatio } from '@/domain/theme'
import { colorPath, hasCustomColors, inheritedColor, resolveFromFields } from '../lib/theme-form'
import type { FormFieldsLike } from '../lib/theme-form'

export function ContrastReport() {
  const [fields, dispatch] = useAllFormFields()
  const { setModified } = useForm()
  const form = fields as FormFieldsLike
  const report = checkThemeContrast(resolveFromFields(form).colors)

  const loadBase = () => {
    if (
      hasCustomColors(form) &&
      !window.confirm('Ya hay colores cargados. ¿Reemplazarlos por los del preset base?')
    ) {
      return
    }
    for (const token of THEME_TOKENS) {
      dispatch({ type: 'UPDATE', path: colorPath(token), value: inheritedColor(form, token) })
    }
    setModified(true)
  }

  return (
    <div className="contrast-report" style={{ marginBottom: 'var(--base)' }}>
      <button type="button" className="btn btn--style-secondary btn--size-small" onClick={loadBase}>
        Cargar los colores del preset base
      </button>
      <table style={{ marginTop: '0.75rem', borderCollapse: 'collapse' }}>
        <caption style={{ textAlign: 'left', fontWeight: 600 }}>Contraste</caption>
        <tbody>
          {report.pairs.map((p) => (
            <tr key={p.id}>
              <td style={{ paddingRight: '1rem' }}>{p.label}</td>
              <td style={{ paddingRight: '1rem' }}>
                {formatRatio(p.ratio)}:1 (mínimo {formatRatio(p.min)}:1)
              </td>
              <td
                style={{
                  color: p.pass
                    ? 'var(--theme-success-500)'
                    : p.level === 'error'
                      ? 'var(--theme-error-500)'
                      : 'var(--theme-warning-500)',
                }}
              >
                {p.pass ? 'Pasa' : p.level === 'error' ? 'No deja guardar' : `Aviso: ${p.message}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
