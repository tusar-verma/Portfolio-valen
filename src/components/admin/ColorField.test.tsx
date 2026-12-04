import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { TextFieldClientProps } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const setValue = vi.fn()
let current = ''
let formFields: Record<string, { value?: unknown }> = {}

vi.mock('@payloadcms/ui', () => ({
  useField: () => ({ value: current, setValue }),
  useAllFormFields: () => [formFields, vi.fn()],
}))

import { COLOR_ERROR, ColorField } from './ColorField'

const props = {
  path: 'custom.colors.wall',
  field: { label: 'Pared' },
} as unknown as TextFieldClientProps

beforeEach(() => {
  setValue.mockClear()
  current = '#1f3340'
  formFields = {}
})
afterEach(cleanup)

const textInput = () => screen.getByRole('textbox') as HTMLInputElement
const colorInput = () => screen.getByLabelText(/Selector de color/) as HTMLInputElement

describe('ColorField', () => {
  it('AC-theme-10: shows the stored value in both the picker and the text', () => {
    render(<ColorField {...props} />)
    expect(textInput().value).toBe('#1f3340')
    expect(colorInput().value).toBe('#1f3340')
  })

  it('AC-theme-10: picking a color updates the text and the value', () => {
    render(<ColorField {...props} />)
    fireEvent.change(colorInput(), { target: { value: '#aabbcc' } })
    expect(setValue).toHaveBeenLastCalledWith('#aabbcc')
    expect(textInput().value).toBe('#aabbcc')
  })

  it('AC-theme-10: typing a valid hex updates the value and the picker', () => {
    render(<ColorField {...props} />)
    fireEvent.change(textInput(), { target: { value: '#AABBCC' } })
    expect(setValue).toHaveBeenLastCalledWith('#aabbcc')
    expect(colorInput().value).toBe('#aabbcc')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('AC-theme-10: an invalid hex shows the error and does not update the value', () => {
    render(<ColorField {...props} />)
    fireEvent.change(textInput(), { target: { value: 'red;}body{' } })
    expect(setValue).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe(COLOR_ERROR)
    expect(textInput().getAttribute('aria-invalid')).toBe('true')
  })

  it('empty shows the inherited preset value, dimmed, with "(del preset)"', () => {
    current = ''
    formFields = { 'custom.basePreset': { value: 'nocturno' } }
    render(<ColorField {...props} />)
    expect(textInput().placeholder).toBe('#1f3340')
    expect(colorInput().value).toBe('#1f3340')
    expect(screen.getByText('(del preset)')).toBeTruthy()
  })

  it('clearing the text stores an empty value (inherit)', () => {
    render(<ColorField {...props} />)
    fireEvent.change(textInput(), { target: { value: '' } })
    expect(setValue).toHaveBeenLastCalledWith('')
  })

  it('follows an external value change (e.g. "load base preset")', () => {
    const { rerender } = render(<ColorField {...props} />)
    current = '#efe6d6'
    rerender(<ColorField {...props} />)
    expect(textInput().value).toBe('#efe6d6')
  })
})
