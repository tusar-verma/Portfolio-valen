import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ShelfText } from './ShelfText'
import { text } from '../lib/test-fixtures'

afterEach(cleanup)

const lexical = (content: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: 'ltr',
        children: [
          {
            type: 'text',
            text: content,
            format: 0,
            mode: 'normal',
            style: '',
            detail: 0,
            version: 1,
          },
        ],
      },
    ],
  },
})

describe('ShelfText', () => {
  it('A-15: auto mode shows the short description in a plaque (ctx-plaque)', () => {
    const { container } = render(<ShelfText text={text({ shortDescription: 'Óleo sobre tela' })} />)
    expect(container.querySelector('aside')!.classList.contains('ctx-plaque')).toBe(true)
    expect(screen.getByText('Óleo sobre tela')).toBeDefined()
  })

  it('A-15: custom mode renders the richText with the lexical renderer', () => {
    render(
      <ShelfText text={text({ mode: 'custom', custom: lexical('Texto del artista') as never })} />,
    )
    expect(screen.getByText('Texto del artista')).toBeDefined()
  })
})
