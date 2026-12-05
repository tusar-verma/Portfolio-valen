import { describe, expect, it } from 'vitest'

import { firstText, richTextToPlain, truncate } from './plain-text'

const rt = (...paras: string[]) => ({
  root: {
    children: paras.map((t) => ({ type: 'paragraph', children: [{ type: 'text', text: t }] })),
  },
})

describe('richTextToPlain', () => {
  it('AC-pub-02: joins paragraphs with one space', () => {
    expect(richTextToPlain(rt('Hola', 'mundo'))).toBe('Hola mundo')
  })
  it('AC-pub-02: nested nodes (links, bold) keep their text', () => {
    const value = {
      root: {
        children: [
          {
            type: 'paragraph',
            children: [
              { type: 'text', text: 'Ver ' },
              { type: 'link', children: [{ type: 'text', text: 'acá' }] },
            ],
          },
        ],
      },
    }
    expect(richTextToPlain(value)).toBe('Ver acá')
  })
  it('AC-pub-02: empty or invalid values give an empty string', () => {
    expect(richTextToPlain(null)).toBe('')
    expect(richTextToPlain({})).toBe('')
    expect(richTextToPlain({ root: {} })).toBe('')
    expect(richTextToPlain({ root: { children: [{ type: 'paragraph' }] } })).toBe('')
  })
})

describe('truncate', () => {
  it('AC-pub-02: short text is returned as is', () => {
    expect(truncate('  corto   texto ')).toBe('corto texto')
  })
  it('AC-pub-02: long text is cut at a word boundary within the limit', () => {
    const out = truncate('palabra '.repeat(40), 160)
    expect(out.length).toBeLessThanOrEqual(160)
    expect(out.endsWith('…')).toBe(true)
    expect(out).not.toMatch(/palab…$/)
  })
  it('AC-pub-02: without a usable space it cuts hard', () => {
    const out = truncate('x'.repeat(300), 100)
    expect(out).toBe(`${'x'.repeat(99)}…`)
  })
})

describe('firstText', () => {
  it('AC-pub-02: returns the first non-blank candidate', () => {
    expect(firstText(null, '  ', 'a', 'b')).toBe('a')
    expect(firstText(undefined, '')).toBeUndefined()
  })
})
