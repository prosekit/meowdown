import { describe, expect, it } from 'vitest'

import { parseInlineStyle } from './parse-inline-style.ts'

describe('parseInlineStyle', () => {
  it('converts property names to camel case', () => {
    expect(parseInlineStyle('display: none; text-align:center')).toEqual({
      display: 'none',
      textAlign: 'center',
    })
  })

  it('keeps custom property names', () => {
    expect(parseInlineStyle('--prosemirror-flat-list-order: 3;')).toEqual({
      '--prosemirror-flat-list-order': '3',
    })
  })

  it('keeps colons inside a value', () => {
    expect(parseInlineStyle('background: url(https://example.com/a.png)')).toEqual({
      background: 'url(https://example.com/a.png)',
    })
  })

  it('skips empty and incomplete declarations', () => {
    expect(parseInlineStyle(' ; color ; width: ;')).toEqual({})
  })
})
