import { noop, returnFalse, returnTrue } from '@ocavue/utils'
import { describe, expect, it, vi } from 'vitest'

import { MdPack } from '../schema/index.ts'

import {
  inlineTextToMarkChunks,
  inlineTextToMarkChunksWithContext,
  type FileLinkResolver,
  type InlineMarkOptions,
} from './inline-text-to-mark-chunks.ts'
import { formatMagicComment } from './magic-comment.ts'
import type { MarkChunk } from './mark-chunk.ts'
import { isMarkOfType } from './mark-names.ts'
import {
  normalizeReferenceLabel,
  type ReferenceDefinition,
  type ReferenceDefinitions,
} from './reference-links.ts'
import { getMarkBuilders } from './schema.ts'

function formatAttrs(name: string, attrs: Record<string, unknown> | null): string {
  if (!attrs || typeof attrs !== 'object') return name
  const keys = Object.keys(attrs)
  if (keys.length === 0) return name
  const filtered = keys.filter((k) => attrs[k] !== '' && attrs[k] != null)
  if (filtered.length === 0) return name
  const attrStr = filtered
    .map((k) => {
      const value = attrs[k]
      const rendered = typeof value === 'string' ? value : JSON.stringify(value)
      return `${k}=${rendered}`
    })
    .join(',')
  return `${name}(${attrStr})`
}

function formatMarkChunk([from, to, marks]: MarkChunk): [string, string] {
  const parts: string[] = []
  for (const mark of marks) {
    if (mark.type === MdPack && Array.isArray(mark.value)) {
      for (const entry of mark.value) {
        parts.push(formatAttrs(mark.type.name, entry as Record<string, unknown>))
      }
    } else {
      parts.push(formatAttrs(mark.type.name, mark.value as Record<string, unknown> | null))
    }
  }
  const body = parts.join(' + ')
  const head = `[${from}, ${to}]`
  return [head, body]
}

function parse(
  text: string,
  options?: InlineMarkOptions,
  referenceDefinitions?: ReferenceDefinitions,
): string {
  const markBuilders = getMarkBuilders()
  const chunks =
    referenceDefinitions == null
      ? inlineTextToMarkChunks(markBuilders, text, options)
      : inlineTextToMarkChunksWithContext(markBuilders, text, options, { referenceDefinitions })
  const formatted = chunks.map(formatMarkChunk)
  const headLength = Math.max(...formatted.map(([head]) => head.length))
  const lines = formatted.map(([head, body]) => {
    return (head.padEnd(headLength, ' ') + ' ' + body).trim()
  })
  return '\n' + lines.join('\n') + '\n'
}

function references(
  definitions: Readonly<Record<string, Omit<ReferenceDefinition, 'key'>>>,
): ReferenceDefinitions {
  return new Map(
    Object.entries(definitions).map(([label, definition]) => {
      const key = normalizeReferenceLabel(label)
      return [key, { key, ...definition }]
    }),
  )
}

describe('plain text', () => {
  it('plain text', () => {
    expect(parse('hello world')).toMatchInlineSnapshot(`
      "
      [0, 11]
      "
    `)
  })

  it('escaped', () => {
    expect(parse(String.raw`\*not\*`)).toMatchInlineSnapshot(`
      "
      [0, 7]
      "
    `)
  })

  it('hard break', () => {
    expect(parse('a  \nb')).toMatchInlineSnapshot(`
      "
      [0, 5]
      "
    `)
  })

  it('empty', () => {
    expect(parse('')).toMatchInlineSnapshot(`
      "

      "
    `)
  })
})

describe('emphasis', () => {
  it('emphasis', () => {
    expect(parse('Hello *world*')).toMatchInlineSnapshot(`
      "
      [0, 6]
      [6, 7]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [7, 12]  mdPack(key=italic,revealInFocus=true) + mdEm
      [12, 13] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })

  it('whole text', () => {
    expect(parse('*all*')).toMatchInlineSnapshot(`
      "
      [0, 1] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 4] mdPack(key=italic,revealInFocus=true) + mdEm
      [4, 5] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })

  it('twice', () => {
    expect(parse('*a* mid *b*')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 2]   mdPack(key=italic,revealInFocus=true) + mdEm
      [2, 3]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [3, 8]
      [8, 9]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [9, 10]  mdPack(key=italic,revealInFocus=true) + mdEm
      [10, 11] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })
})

describe('strong emphasis', () => {
  it('strong emphasis', () => {
    expect(parse('a **bold** b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 4]   mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      [4, 8]   mdPack(key=bold,revealInFocus=true) + mdStrong
      [8, 10]  mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      [10, 12]
      "
    `)
  })
})

describe('emphasis and strong', () => {
  it('triple', () => {
    expect(parse('***foo***')).toMatchInlineSnapshot(`
      "
      [0, 1] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 3] mdPack(key=bold,revealInFocus=true) + mdPack(key=italic,revealInFocus=true) + mdStrong + mdEm + mdMark
      [3, 6] mdPack(key=bold,revealInFocus=true) + mdPack(key=italic,revealInFocus=true) + mdStrong + mdEm
      [6, 8] mdPack(key=bold,revealInFocus=true) + mdPack(key=italic,revealInFocus=true) + mdStrong + mdEm + mdMark
      [8, 9] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })

  it('adjacent', () => {
    expect(parse('*a***b**')).toMatchInlineSnapshot(`
      "
      [0, 1] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 2] mdPack(key=italic,revealInFocus=true) + mdEm
      [2, 3] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [3, 5] mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      [5, 6] mdPack(key=bold,revealInFocus=true) + mdStrong
      [6, 8] mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      "
    `)
  })

  it('nested', () => {
    expect(parse('**bold *italic* bold**')).toMatchInlineSnapshot(`
      "
      [0, 2]   mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      [2, 7]   mdPack(key=bold,revealInFocus=true) + mdStrong
      [7, 8]   mdPack(key=bold,revealInFocus=true) + mdPack(key=italic,revealInFocus=true) + mdStrong + mdEm + mdMark
      [8, 14]  mdPack(key=bold,revealInFocus=true) + mdPack(key=italic,revealInFocus=true) + mdStrong + mdEm
      [14, 15] mdPack(key=bold,revealInFocus=true) + mdPack(key=italic,revealInFocus=true) + mdStrong + mdEm + mdMark
      [15, 20] mdPack(key=bold,revealInFocus=true) + mdStrong
      [20, 22] mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      "
    `)
  })
})

describe('inline code', () => {
  it('inline code', () => {
    expect(parse('a `c` b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 3] mdPack(key=code,revealInFocus=true) + mdCode + mdMark
      [3, 4] mdPack(key=code,revealInFocus=true) + mdCode
      [4, 5] mdPack(key=code,revealInFocus=true) + mdCode + mdMark
      [5, 7]
      "
    `)
  })
})

describe('strikethrough', () => {
  it('strikethrough', () => {
    expect(parse('a ~~b~~ c')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 4] mdPack(key=del,revealInFocus=true) + mdDel + mdMark
      [4, 5] mdPack(key=del,revealInFocus=true) + mdDel
      [5, 7] mdPack(key=del,revealInFocus=true) + mdDel + mdMark
      [7, 9]
      "
    `)
  })
})

describe('highlight', () => {
  it('highlight', () => {
    expect(parse('a ==b== c')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 4] mdPack(key=highlight,revealInFocus=true) + mdHighlight + mdMark
      [4, 5] mdPack(key=highlight,revealInFocus=true) + mdHighlight
      [5, 7] mdPack(key=highlight,revealInFocus=true) + mdHighlight + mdMark
      [7, 9]
      "
    `)
  })
})

describe('math', () => {
  it('math', () => {
    expect(parse('a $x$ b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 3] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x) + mdMark
      [3, 4] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x)
      [4, 5] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x) + mdMark
      [5, 7]
      "
    `)
  })

  it('double dollar', () => {
    expect(parse('$$x+y$$')).toMatchInlineSnapshot(`
      "
      [0, 2] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x+y) + mdMark
      [2, 5] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x+y)
      [5, 7] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x+y) + mdMark
      "
    `)
  })

  it('formula with backslashes', () => {
    expect(parse(String.raw`$\frac{1}{2}$`)).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=\\frac{1}{2}) + mdMark
      [1, 12]  mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=\\frac{1}{2})
      [12, 13] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=\\frac{1}{2}) + mdMark
      "
    `)
  })

  it('escaped dollar inside the formula', () => {
    expect(parse(String.raw`$a \$ b$`)).toMatchInlineSnapshot(`
      "
      [0, 1] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=a \\$ b) + mdMark
      [1, 7] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=a \\$ b)
      [7, 8] mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=a \\$ b) + mdMark
      "
    `)
  })

  it('inside bold', () => {
    expect(parse('**$x$**')).toMatchInlineSnapshot(`
      "
      [0, 2] mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      [2, 3] mdPack(key=bold,revealInFocus=true) + mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x) + mdStrong + mdMark
      [3, 4] mdPack(key=bold,revealInFocus=true) + mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x) + mdStrong
      [4, 5] mdPack(key=bold,revealInFocus=true) + mdPack(key=math,revealInFocus=true,revealInHide=true) + mdMath(formula=x) + mdStrong + mdMark
      [5, 7] mdPack(key=bold,revealInFocus=true) + mdStrong + mdMark
      "
    `)
  })

  it('currency stays plain text', () => {
    expect(parse('$20,000 and $30,000')).toMatchInlineSnapshot(`
      "
      [0, 19]
      "
    `)
  })
})

describe('link', () => {
  it('link', () => {
    expect(parse('[text](url)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdLinkText(href=url) + mdMark
      [1, 5]   mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdLinkText(href=url)
      [5, 7]   mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdMark
      [7, 10]  mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdLinkUri
      [10, 11] mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('adjacent and identical', () => {
    expect(parse('[a](x)[a](x)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdLinkText(href=x) + mdMark
      [1, 2]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdLinkText(href=x)
      [2, 4]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdMark
      [4, 5]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdLinkUri
      [5, 6]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdMark
      [6, 7]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true,slot=1) + mdLinkText(href=x) + mdMark
      [7, 8]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true,slot=1) + mdLinkText(href=x)
      [8, 10]  mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true,slot=1) + mdMark
      [10, 11] mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true,slot=1) + mdLinkUri
      [11, 12] mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true,slot=1) + mdMark
      "
    `)
  })

  it('title', () => {
    expect(parse('[docs](url "title")')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdLinkText(href=url) + mdMark
      [1, 5]   mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdLinkText(href=url)
      [5, 7]   mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdMark
      [7, 10]  mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdLinkUri
      [10, 11] mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdMark
      [11, 18] mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdLinkTitle
      [18, 19] mdPack(key=link-inline,data={"href":"url","title":"title"},revealInFocus=true) + mdMark
      "
    `)
  })

  it('spaces around the destination', () => {
    expect(parse('[docs]( url )')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdLinkText(href=url) + mdMark
      [1, 5]   mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdLinkText(href=url)
      [5, 8]   mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdMark
      [8, 11]  mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdLinkUri
      [11, 13] mdPack(key=link-inline,data={"href":"url","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('emphasis inside', () => {
    expect(parse('[*italic*](http://x)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdMark
      [1, 2]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdEm + mdMark
      [2, 8]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdEm
      [8, 9]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdEm + mdMark
      [9, 11]  mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      [11, 19] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkUri
      [19, 20] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('adjacent', () => {
    expect(parse('[a](x)[b](y)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdLinkText(href=x) + mdMark
      [1, 2]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdLinkText(href=x)
      [2, 4]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdMark
      [4, 5]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdLinkUri
      [5, 6]   mdPack(key=link-inline,data={"href":"x","title":""},revealInFocus=true) + mdMark
      [6, 7]   mdPack(key=link-inline,data={"href":"y","title":""},revealInFocus=true) + mdLinkText(href=y) + mdMark
      [7, 8]   mdPack(key=link-inline,data={"href":"y","title":""},revealInFocus=true) + mdLinkText(href=y)
      [8, 10]  mdPack(key=link-inline,data={"href":"y","title":""},revealInFocus=true) + mdMark
      [10, 11] mdPack(key=link-inline,data={"href":"y","title":""},revealInFocus=true) + mdLinkUri
      [11, 12] mdPack(key=link-inline,data={"href":"y","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('single brackets stay plain text', () => {
    // meowdown has no link reference definitions, so lezer's shortcut
    // reference link `[text]` must not render as a link.
    expect(parse('see [foo] end')).toMatchInlineSnapshot(`
      "
      [0, 13]
      "
    `)
  })

  it('full reference stays plain text', () => {
    expect(parse('[foo][bar]')).toMatchInlineSnapshot(`
      "
      [0, 10]
      "
    `)
  })

  it('nested syntax inside plain brackets still renders', () => {
    expect(parse('[*em*]')).toMatchInlineSnapshot(`
      "
      [0, 1]
      [1, 2] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [2, 4] mdPack(key=italic,revealInFocus=true) + mdEm
      [4, 5] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [5, 6]
      "
    `)
  })

  it('explicit empty destination keeps the link pack', () => {
    expect(parse('[a]()')).toMatchInlineSnapshot(`
      "
      [0, 1] mdPack(key=link-inline,data={"href":"","title":""},revealInFocus=true) + mdLinkText + mdMark
      [1, 2] mdPack(key=link-inline,data={"href":"","title":""},revealInFocus=true) + mdLinkText
      [2, 5] mdPack(key=link-inline,data={"href":"","title":""},revealInFocus=true) + mdMark
      "
    `)
  })
})

describe('reference link', () => {
  const definitions = references({
    documentation: { href: 'https://example.com/docs', title: 'Documentation' },
    café: { href: '/cafe', title: '' },
    empty: { href: '', title: '' },
  })

  it('resolves a full reference link', () => {
    expect(parse('[read this][documentation]', undefined, definitions)).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs) + mdMark
      [1, 10]  mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs)
      [10, 26] mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdMark
      "
    `)
    expect(parse('[read this][documentation]', undefined, definitions)).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs) + mdMark
      [1, 10]  mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs)
      [10, 26] mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdMark
      "
    `)
  })

  it('resolves a collapsed reference link', () => {
    expect(parse('[documentation][]', undefined, definitions)).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs) + mdMark
      [1, 14]  mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs)
      [14, 17] mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdMark
      "
    `)
  })

  it('resolves a shortcut reference link', () => {
    expect(parse('[documentation]', undefined, definitions)).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs) + mdMark
      [1, 14]  mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdLinkText(href=https://example.com/docs)
      [14, 15] mdPack(key=link-reference,data={"href":"https://example.com/docs","title":"Documentation"},revealInFocus=true) + mdMark
      "
    `)
  })

  it('normalizes case, whitespace, and Unicode labels', () => {
    expect(parse('[x][  CAFÉ  ]', undefined, definitions)).toMatchInlineSnapshot(`
      "
      [0, 1]  mdPack(key=link-reference,data={"href":"/cafe","title":""},revealInFocus=true) + mdLinkText(href=/cafe) + mdMark
      [1, 2]  mdPack(key=link-reference,data={"href":"/cafe","title":""},revealInFocus=true) + mdLinkText(href=/cafe)
      [2, 13] mdPack(key=link-reference,data={"href":"/cafe","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('keeps an empty resolved destination as a link', () => {
    const output = parse('[empty]', undefined, definitions)
    expect(output).toMatchInlineSnapshot(`
      "
      [0, 1] mdPack(key=link-reference,data={"href":"","title":""},revealInFocus=true) + mdLinkText + mdMark
      [1, 6] mdPack(key=link-reference,data={"href":"","title":""},revealInFocus=true) + mdLinkText
      [6, 7] mdPack(key=link-reference,data={"href":"","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('keeps unresolved syntax plain while preserving nested marks', () => {
    expect(parse('[*missing*]')).toMatchInlineSnapshot(`
      "
      [0, 1]
      [1, 2]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [2, 9]   mdPack(key=italic,revealInFocus=true) + mdEm
      [9, 10]  mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [10, 11]
      "
    `)
  })

  it('records an unresolved normalized key for invalidation', () => {
    const referencedKeys = new Set<string>()
    inlineTextToMarkChunksWithContext(getMarkBuilders(), '[Missing Label]', undefined, {
      referenceDefinitions: definitions,
      referencedKeys,
    })
    expect(referencedKeys).toEqual(new Set([normalizeReferenceLabel('Missing Label')]))
  })

  it('keeps the definition label unresolved while parsing other inline syntax', () => {
    const chunks = inlineTextToMarkChunksWithContext(
      getMarkBuilders(),
      '[plan]: /url "*Plan*"',
      undefined,
      { referenceDefinitions: definitions, isReferenceDefinition: true },
    )
    const formatted = chunks.map(formatMarkChunk)
    expect(formatted.some(([_range, marks]) => marks.includes('mdLinkText'))).toBe(false)
    expect(formatted.some(([_range, marks]) => marks.includes('mdEm'))).toBe(true)
  })

  it('autolinks a URL inside definition source', () => {
    const chunks = inlineTextToMarkChunksWithContext(
      getMarkBuilders(),
      '[plan]: https://example.com',
      undefined,
      { referenceDefinitions: definitions, isReferenceDefinition: true },
    )
    const formatted = chunks.map(formatMarkChunk)
    expect(
      formatted.some(([_range, marks]) => {
        return marks.includes('mdLinkText(href=https://example.com)')
      }),
    ).toBe(true)
  })

  it('distinguishes escaped labels during normalization', () => {
    const escapedLabel = String.raw`a\*b`
    const escaped = references({
      [escapedLabel]: { href: '/escaped', title: '' },
    })
    expect(parse(String.raw`[x][a\*b]`, undefined, escaped)).toContain('mdLinkText(href=/escaped)')
    expect(parse('[x][a*b]', undefined, escaped)).not.toContain('mdLinkText')
  })
})

describe('image', () => {
  it('image', () => {
    expect(parse('![ALT](URL "TITLE")')).toMatchInlineSnapshot(`
      "
      [0, 19] mdPack(key=image) + mdImage(src=URL,alt=ALT,title=TITLE)
      "
    `)
  })

  it('adjacent and identical', () => {
    expect(parse('![a](x.png)![a](x.png)')).toMatchInlineSnapshot(`
      "
      [0, 11]  mdPack(key=image) + mdImage(src=x.png,alt=a)
      [11, 22] mdPack(key=image,slot=1) + mdImage(src=x.png,alt=a)
      "
    `)
  })

  it('only URL', () => {
    expect(parse('![](image.png)')).toMatchInlineSnapshot(`
      "
      [0, 14] mdPack(key=image) + mdImage(src=image.png)
      "
    `)
  })

  it('empty title', () => {
    expect(parse('![a](http://x "")')).toMatchInlineSnapshot(`
      "
      [0, 17] mdPack(key=image) + mdImage(src=http://x,alt=a)
      "
    `)
  })

  it('formatted alt', () => {
    expect(parse('![a **b** c](http://x)')).toMatchInlineSnapshot(`
      "
      [0, 22] mdPack(key=image) + mdImage(src=http://x,alt=a **b** c)
      "
    `)
  })

  it('wrapped by text', () => {
    expect(parse('text ![a](url) text')).toMatchInlineSnapshot(`
      "
      [0, 5]
      [5, 14]  mdPack(key=image) + mdImage(src=url,alt=a)
      [14, 19]
      "
    `)
  })

  it('reference', () => {
    expect(parse('a ![b][id] c')).toMatchInlineSnapshot(`
      "
      [0, 12]
      "
    `)
  })

  it('resolves a full reference image', () => {
    expect(
      parse(
        'a ![diagram][asset] b',
        undefined,
        references({ asset: { href: '/diagram.png', title: 'Architecture' } }),
      ),
    ).toContain('mdImage(src=/diagram.png,alt=diagram,title=Architecture)')
  })

  it('resolves a collapsed reference image', () => {
    expect(
      parse('![asset][]', undefined, references({ asset: { href: '/diagram.png', title: '' } })),
    ).toContain('mdImage(src=/diagram.png,alt=asset)')
  })

  it('resolves a shortcut reference image', () => {
    expect(
      parse('![asset]', undefined, references({ asset: { href: '/diagram.png', title: '' } })),
    ).toContain('mdImage(src=/diagram.png,alt=asset)')
  })

  it('resolves a reference image nested inside an inline link', () => {
    const output = parse(
      '[![asset]](/target)',
      undefined,
      references({ asset: { href: '/diagram.png', title: '' } }),
    )
    expect(output).toContain('mdImage(src=/diagram.png,alt=asset)')
    expect(output).toContain('mdLinkText(href=/target)')
  })

  it('folds a trailing width comment into the image mark', () => {
    expect(parse('![a](u)<!-- {"width":320} -->')).toMatchInlineSnapshot(`
      "
      [0, 29] mdPack(key=image) + mdImage(src=u,alt=a,width=320)
      "
    `)
  })

  it('keeps a non-adjacent comment separate', () => {
    expect(parse('![a](u) <!-- {"width":320} -->')).toMatchInlineSnapshot(`
      "
      [0, 7]  mdPack(key=image) + mdImage(src=u,alt=a)
      [7, 30]
      "
    `)
  })

  it('folds the comment when the image is wrapped by text', () => {
    expect(parse('x ![a](u)<!-- {"width":50} --> y')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 30]  mdPack(key=image) + mdImage(src=u,alt=a,width=50)
      [30, 32]
      "
    `)
  })

  it('ignores a non-metadata comment after an image', () => {
    expect(parse('![a](u)<!-- note -->')).toMatchInlineSnapshot(`
      "
      [0, 7]  mdPack(key=image) + mdImage(src=u,alt=a)
      [7, 20]
      "
    `)
  })

  it('folds a trailing snapshot comment into the image attrs', () => {
    const snapshot = { kind: 'x-post', data: { text: 'a -- b' } }
    const text = `![](https://x.com/i/status/20)${formatMagicComment({ snapshot })}`
    const chunks = inlineTextToMarkChunks(getMarkBuilders(), text)
    const image = chunks
      .flatMap(([, , marks]) => marks)
      .find((mark) => isMarkOfType(mark, 'mdImage'))
    expect((image?.value as { snapshot?: unknown } | undefined)?.snapshot).toEqual(snapshot)
    expect(chunks.at(-1)?.[1]).toBe(text.length)
  })

  it('folds a trailing width comment on an image inside a link label', () => {
    expect(parse('[![a](u)<!-- {"width":320} -->](/target)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdLinkText(href=/target) + mdMark
      [1, 30]  mdPack(key=image) + mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdImage(src=u,alt=a,width=320) + mdLinkText(href=/target)
      [30, 32] mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdMark
      [32, 39] mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdLinkUri
      [39, 40] mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('folds a stacked run of size comments, first data winning', () => {
    expect(parse('![a](u)<!-- {"width":100} --><!-- {"width":320} -->')).toMatchInlineSnapshot(`
      "
      [0, 51] mdPack(key=image) + mdImage(src=u,alt=a,width=100)
      "
    `)
  })

  it('folds a stacked run of size comments inside a link label', () => {
    expect(parse('[![a](u)<!-- {"width":100} --><!-- {"width":320} -->](/target)'))
      .toMatchInlineSnapshot(`
        "
        [0, 1]   mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdLinkText(href=/target) + mdMark
        [1, 52]  mdPack(key=image) + mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdImage(src=u,alt=a,width=100) + mdLinkText(href=/target)
        [52, 54] mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdMark
        [54, 61] mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdLinkUri
        [61, 62] mdPack(key=link-inline,data={"href":"/target","title":""},revealInFocus=true) + mdMark
        "
      `)
  })

  it('stops the fold at a non-metadata comment', () => {
    expect(parse('![a](u)<!-- {"width":100} --><!-- note -->')).toMatchInlineSnapshot(`
      "
      [0, 29]  mdPack(key=image) + mdImage(src=u,alt=a,width=100)
      [29, 42]
      "
    `)
  })
})

describe('wiki embed', () => {
  it('stays literal without a host resolver', () => {
    expect(parse('before ![[image.png]] after')).toMatchInlineSnapshot(`
      "
      [0, 27]
      "
    `)
  })

  it('stays literal when the resolver cannot prove a target', () => {
    expect(parse('![[duplicate.png]]', { resolveWikiEmbed: noop })).toMatchInlineSnapshot(`
      "
      [0, 18]
      "
    `)
  })

  it('passes the parsed alias and dimensions to the resolver', () => {
    const resolveWikiEmbed = vi.fn(noop)
    parse('![[assets/photo.png|320x180]]', { resolveWikiEmbed })
    expect(resolveWikiEmbed).toHaveBeenCalledWith({
      target: 'assets/photo.png',
      display: '',
      width: 320,
      height: 180,
    })
  })

  it('renders a resolved image with width-only sizing', () => {
    expect(
      parse('![[assets/photo.png|320]]', {
        resolveWikiEmbed: () => ({ kind: 'image' }),
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 25] mdPack(key=image) + mdImage(src=assets/photo.png,alt=photo.png,width=320,syntax=wikiEmbed,wikiTarget=assets/photo.png)
      "
    `)
  })

  it('renders a resolved image with width and height', () => {
    expect(
      parse('![[assets/photo.png|320x180]]', {
        resolveWikiEmbed: () => ({ kind: 'image', src: 'asset://photo', alt: 'Photo' }),
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 29] mdPack(key=image) + mdImage(src=asset://photo,alt=Photo,width=320,height=180,syntax=wikiEmbed,wikiTarget=assets/photo.png)
      "
    `)
  })

  it('renders a resolved file through the file atom', () => {
    expect(
      parse('![[docs/report.pdf|Quarterly]]', {
        resolveWikiEmbed: () => ({ kind: 'file' }),
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 30] mdPack(key=file) + mdFile(href=docs/report.pdf,name=Quarterly)
      "
    `)
  })

  it('renders a resolved note through the wikilink atom', () => {
    expect(
      parse('![[Projects/Plan|Launch plan]]', {
        resolveWikiEmbed: () => ({ kind: 'note' }),
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 30] mdPack(key=wikilink) + mdWikilink(target=Projects/Plan,display=Launch plan)
      "
    `)
  })

  it('uses resolution overrides for file and note fallbacks', () => {
    expect(
      parse('![[missing]] ![[other]]', {
        resolveWikiEmbed: ({ target }) => {
          return target === 'missing'
            ? { kind: 'file', href: 'vault/file.pdf', name: 'File' }
            : { kind: 'note', target: 'notes/other', display: 'Other note' }
        },
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 12]  mdPack(key=file) + mdFile(href=vault/file.pdf,name=File)
      [12, 13]
      [13, 23] mdPack(key=wikilink) + mdWikilink(target=notes/other,display=Other note)
      "
    `)
  })
})

describe('wikilink resolver', () => {
  it('keeps a `|` inside the target without a resolver', () => {
    expect(parse('[[Note|My Note]]')).toMatchInlineSnapshot(`
      "
      [0, 16] mdPack(key=wikilink) + mdWikilink(target=Note|My Note)
      "
    `)
  })

  it('passes the trimmed bracketed text to the resolver', () => {
    const resolveWikilink = vi.fn(noop)
    parse('[[  Tim MacCaw // Dad|Dad  ]]', { resolveWikilink })
    expect(resolveWikilink).toHaveBeenCalledWith({ target: 'Tim MacCaw // Dad|Dad' })
  })

  it('writes the resolved target and display into the mark', () => {
    expect(
      parse('[[Note|My Note]]', {
        resolveWikilink: () => ({ target: 'Note', display: 'My Note' }),
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 16] mdPack(key=wikilink) + mdWikilink(target=Note,display=My Note)
      "
    `)
  })

  it('keeps the bracketed text as the target when only the display is resolved', () => {
    expect(parse('[[Tim MacCaw // Dad]]', { resolveWikilink: () => ({ display: 'Tim MacCaw' }) }))
      .toMatchInlineSnapshot(`
      "
      [0, 21] mdPack(key=wikilink) + mdWikilink(target=Tim MacCaw // Dad,display=Tim MacCaw)
      "
    `)
  })
})

describe('autolink', () => {
  it('https', () => {
    expect(parse('visit https://example.com now')).toMatchInlineSnapshot(`
      "
      [0, 6]
      [6, 25]  mdPack(key=link-bare,data={"href":"https://example.com"}) + mdLinkText(href=https://example.com)
      [25, 29]
      "
    `)
  })

  it('www', () => {
    expect(parse('see www.example.com here')).toMatchInlineSnapshot(`
      "
      [0, 4]
      [4, 19]  mdPack(key=link-bare,data={"href":"https://www.example.com"}) + mdLinkText(href=https://www.example.com)
      [19, 24]
      "
    `)
  })

  it('email', () => {
    expect(parse('mail me@example.com ok')).toMatchInlineSnapshot(`
      "
      [0, 5]
      [5, 19]  mdPack(key=link-bare,data={"href":"mailto:me@example.com"}) + mdLinkText(href=mailto:me@example.com)
      [19, 22]
      "
    `)
  })

  it('mailto', () => {
    expect(parse('a mailto:me@example.com b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 23]  mdPack(key=link-bare,data={"href":"mailto:me@example.com"}) + mdLinkText(href=mailto:me@example.com)
      [23, 25]
      "
    `)
  })

  it('trailing punctuation', () => {
    expect(parse('end https://example.com.')).toMatchInlineSnapshot(`
      "
      [0, 4]
      [4, 23]  mdPack(key=link-bare,data={"href":"https://example.com"}) + mdLinkText(href=https://example.com)
      [23, 24]
      "
    `)
  })

  it('inside emphasis', () => {
    expect(parse('*https://example.com*')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 20]  mdPack(key=italic,revealInFocus=true) + mdPack(key=link-bare,data={"href":"https://example.com"}) + mdLinkText(href=https://example.com) + mdEm
      [20, 21] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })

  it('non-http scheme', () => {
    expect(parse('a ftp://example.com b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 19]  mdPack(key=link-bare,data={"href":"ftp://example.com"}) + mdLinkText(href=ftp://example.com)
      [19, 21]
      "
    `)
  })

  it('custom app scheme', () => {
    expect(parse('a x-custom-schema://ABCD b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 24]  mdPack(key=link-bare,data={"href":"x-custom-schema://ABCD"}) + mdLinkText(href=x-custom-schema://ABCD)
      [24, 26]
      "
    `)
  })
})

describe('angle autolink', () => {
  it('https', () => {
    expect(parse('a <https://example.com> b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 3]   mdPack(key=link-angle,data={"href":"https://example.com"},revealInFocus=true) + mdMark
      [3, 22]  mdPack(key=link-angle,data={"href":"https://example.com"},revealInFocus=true) + mdLinkText(href=https://example.com)
      [22, 23] mdPack(key=link-angle,data={"href":"https://example.com"},revealInFocus=true) + mdMark
      [23, 25]
      "
    `)
  })

  it('ftp', () => {
    expect(parse('a <ftp://example.com> b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 3]   mdPack(key=link-angle,data={"href":"ftp://example.com"},revealInFocus=true) + mdMark
      [3, 20]  mdPack(key=link-angle,data={"href":"ftp://example.com"},revealInFocus=true) + mdLinkText(href=ftp://example.com)
      [20, 21] mdPack(key=link-angle,data={"href":"ftp://example.com"},revealInFocus=true) + mdMark
      [21, 23]
      "
    `)
  })

  it('ssh', () => {
    expect(parse('a <ssh://example.com> b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 3]   mdPack(key=link-angle,data={"href":"ssh://example.com"},revealInFocus=true) + mdMark
      [3, 20]  mdPack(key=link-angle,data={"href":"ssh://example.com"},revealInFocus=true) + mdLinkText(href=ssh://example.com)
      [20, 21] mdPack(key=link-angle,data={"href":"ssh://example.com"},revealInFocus=true) + mdMark
      [21, 23]
      "
    `)
  })
})

describe('bare autolink', () => {
  it('curated TLD', () => {
    expect(parse('a example.com b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 13]  mdPack(key=link-bare,data={"href":"https://example.com"}) + mdLinkText(href=https://example.com)
      [13, 15]
      "
    `)
  })

  it('off-list TLD', () => {
    expect(parse('a README.md b')).toMatchInlineSnapshot(`
      "
      [0, 13]
      "
    `)
  })

  it('starts text', () => {
    expect(parse('google.com')).toMatchInlineSnapshot(`
      "
      [0, 10] mdPack(key=link-bare,data={"href":"https://google.com"}) + mdLinkText(href=https://google.com)
      "
    `)
  })

  it('with path', () => {
    expect(parse('sub.domain.com/path?q=1')).toMatchInlineSnapshot(`
      "
      [0, 23] mdPack(key=link-bare,data={"href":"https://sub.domain.com/path?q=1"}) + mdLinkText(href=https://sub.domain.com/path?q=1)
      "
    `)
  })

  it('preserves case', () => {
    expect(parse('GOOGLE.COM')).toMatchInlineSnapshot(`
      "
      [0, 10] mdPack(key=link-bare,data={"href":"https://GOOGLE.COM"}) + mdLinkText(href=https://GOOGLE.COM)
      "
    `)
  })

  it('trailing period', () => {
    expect(parse('Visit google.com.')).toMatchInlineSnapshot(`
      "
      [0, 6]
      [6, 16]  mdPack(key=link-bare,data={"href":"https://google.com"}) + mdLinkText(href=https://google.com)
      [16, 17]
      "
    `)
  })

  it('code-file name', () => {
    expect(parse('edit node.js then')).toMatchInlineSnapshot(`
      "
      [0, 17]
      "
    `)
  })

  it('www prefix', () => {
    expect(parse('www.example.com')).toMatchInlineSnapshot(`
      "
      [0, 15] mdPack(key=link-bare,data={"href":"https://www.example.com"}) + mdLinkText(href=https://www.example.com)
      "
    `)
  })

  it('explicit link label', () => {
    expect(parse('[google.com](http://x)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdMark
      [1, 11]  mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x)
      [11, 13] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      [13, 21] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkUri
      [21, 22] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('inside link label', () => {
    expect(parse('[see www.example.com](http://x)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdMark
      [1, 20]  mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x)
      [20, 22] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      [22, 30] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkUri
      [30, 31] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('inside inline code', () => {
    expect(parse('`see google.com`')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=code,revealInFocus=true) + mdCode + mdMark
      [1, 15]  mdPack(key=code,revealInFocus=true) + mdCode
      [15, 16] mdPack(key=code,revealInFocus=true) + mdCode + mdMark
      "
    `)
  })

  it('email after @', () => {
    expect(parse('mail a@google.com here')).toMatchInlineSnapshot(`
      "
      [0, 5]
      [5, 17]  mdPack(key=link-bare,data={"href":"mailto:a@google.com"}) + mdLinkText(href=mailto:a@google.com)
      [17, 22]
      "
    `)
  })
})

describe('tag', () => {
  it('tag', () => {
    expect(parse('a #meow b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 7] mdTag
      [7, 9]
      "
    `)
  })

  it('twice', () => {
    expect(parse('#a #b')).toMatchInlineSnapshot(`
      "
      [0, 2] mdTag
      [2, 3]
      [3, 5] mdTag
      "
    `)
  })

  it('inside emphasis', () => {
    expect(parse('*x #tag y*')).toMatchInlineSnapshot(`
      "
      [0, 1]  mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 3]  mdPack(key=italic,revealInFocus=true) + mdEm
      [3, 7]  mdPack(key=italic,revealInFocus=true) + mdTag + mdEm
      [7, 9]  mdPack(key=italic,revealInFocus=true) + mdEm
      [9, 10] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })

  it('inside link label', () => {
    expect(parse('[see #tag](http://x)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x) + mdMark
      [1, 5]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkText(href=http://x)
      [5, 9]   mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdTag + mdLinkText(href=http://x)
      [9, 11]  mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      [11, 19] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdLinkUri
      [19, 20] mdPack(key=link-inline,data={"href":"http://x","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('heading-like', () => {
    expect(parse('# heading text')).toMatchInlineSnapshot(`
      "
      [0, 14]
      "
    `)
  })

  it('all-digit', () => {
    expect(parse("we're #1")).toMatchInlineSnapshot(`
      "
      [0, 8]
      "
    `)
  })
})

describe('wikilink', () => {
  it('wikilink', () => {
    expect(parse('a [[note]] b')).toMatchInlineSnapshot(`
      "
      [0, 2]
      [2, 10]  mdPack(key=wikilink) + mdWikilink(target=note)
      [10, 12]
      "
    `)
  })

  it('adjacent', () => {
    expect(parse('[[a]][[b]]')).toMatchInlineSnapshot(`
      "
      [0, 5]  mdPack(key=wikilink) + mdWikilink(target=a)
      [5, 10] mdPack(key=wikilink,slot=1) + mdWikilink(target=b)
      "
    `)
  })

  it('adjacent and identical', () => {
    expect(parse('[[a]][[a]]')).toMatchInlineSnapshot(`
      "
      [0, 5]  mdPack(key=wikilink) + mdWikilink(target=a)
      [5, 10] mdPack(key=wikilink,slot=1) + mdWikilink(target=a)
      "
    `)
  })

  it('three adjacent and identical', () => {
    expect(parse('[[a]][[a]][[a]]')).toMatchInlineSnapshot(`
      "
      [0, 5]   mdPack(key=wikilink) + mdWikilink(target=a)
      [5, 10]  mdPack(key=wikilink,slot=1) + mdWikilink(target=a)
      [10, 15] mdPack(key=wikilink) + mdWikilink(target=a)
      "
    `)
  })

  it('identical but separated by text', () => {
    expect(parse('[[a]] [[a]]')).toMatchInlineSnapshot(`
      "
      [0, 5]  mdPack(key=wikilink) + mdWikilink(target=a)
      [5, 6]
      [6, 11] mdPack(key=wikilink) + mdWikilink(target=a)
      "
    `)
  })

  it('inside emphasis', () => {
    expect(parse('*x [[n]] y*')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      [1, 3]   mdPack(key=italic,revealInFocus=true) + mdEm
      [3, 8]   mdPack(key=italic,revealInFocus=true) + mdPack(key=wikilink) + mdWikilink(target=n) + mdEm
      [8, 10]  mdPack(key=italic,revealInFocus=true) + mdEm
      [10, 11] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
      "
    `)
  })

  it('inside link label', () => {
    expect(parse('[see [[x]]](http://y)')).toMatchInlineSnapshot(`
      "
      [0, 1]   mdPack(key=link-inline,data={"href":"http://y","title":""},revealInFocus=true) + mdLinkText(href=http://y) + mdMark
      [1, 5]   mdPack(key=link-inline,data={"href":"http://y","title":""},revealInFocus=true) + mdLinkText(href=http://y)
      [5, 10]  mdPack(key=link-inline,data={"href":"http://y","title":""},revealInFocus=true) + mdPack(key=wikilink) + mdWikilink(target=x) + mdLinkText(href=http://y)
      [10, 12] mdPack(key=link-inline,data={"href":"http://y","title":""},revealInFocus=true) + mdMark
      [12, 20] mdPack(key=link-inline,data={"href":"http://y","title":""},revealInFocus=true) + mdLinkUri
      [20, 21] mdPack(key=link-inline,data={"href":"http://y","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('tag inside target', () => {
    expect(parse('[[note #tag]]')).toMatchInlineSnapshot(`
      "
      [0, 13] mdPack(key=wikilink) + mdWikilink(target=note #tag)
      "
    `)
  })

  it('unclosed', () => {
    // Lezer parses the inner `[a]` as a shortcut reference link, which
    // meowdown renders as plain text.
    expect(parse('[[a]')).toMatchInlineSnapshot(`
      "
      [0, 4]
      "
    `)
  })
})

describe('file link', () => {
  const claimAssets: FileLinkResolver = ({ href }) => href.startsWith('assets/')

  it('claims a link as a file', () => {
    expect(parse('see [report.pdf](assets/report.pdf) end', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 4]
        [4, 35]  mdPack(key=file) + mdFile(href=assets/report.pdf,name=report.pdf)
        [35, 39]
        "
      `)
  })

  it('leaves a declined link as a regular link', () => {
    expect(parse('[report.pdf](assets/report.pdf)', { resolveFileLink: returnFalse }))
      .toMatchInlineSnapshot(`
        "
        [0, 1]   mdPack(key=link-inline,data={"href":"assets/report.pdf","title":""},revealInFocus=true) + mdLinkText(href=assets/report.pdf) + mdMark
        [1, 11]  mdPack(key=link-inline,data={"href":"assets/report.pdf","title":""},revealInFocus=true) + mdLinkText(href=assets/report.pdf)
        [11, 13] mdPack(key=link-inline,data={"href":"assets/report.pdf","title":""},revealInFocus=true) + mdMark
        [13, 30] mdPack(key=link-inline,data={"href":"assets/report.pdf","title":""},revealInFocus=true) + mdLinkUri
        [30, 31] mdPack(key=link-inline,data={"href":"assets/report.pdf","title":""},revealInFocus=true) + mdMark
        "
      `)
  })

  it('names an empty label after the href basename', () => {
    expect(parse('[](assets/q3%20report.pdf)', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 26] mdPack(key=file) + mdFile(href=assets/q3%20report.pdf,name=q3 report.pdf)
        "
      `)
  })

  it('strips query and hash from the basename', () => {
    expect(parse('[](assets/report.pdf?v=2#page)', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 30] mdPack(key=file) + mdFile(href=assets/report.pdf?v=2#page,name=report.pdf)
        "
      `)
  })

  it('keeps the raw segment when decoding fails', () => {
    expect(parse('[](assets/%E0%A4%A.pdf)', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 23] mdPack(key=file) + mdFile(href=assets/%E0%A4%A.pdf,name=%E0%A4%A.pdf)
        "
      `)
  })

  it('keeps a nested label as its raw slice', () => {
    expect(parse('[**final** report.pdf](assets/report.pdf)', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 41] mdPack(key=file) + mdFile(href=assets/report.pdf,name=**final** report.pdf)
        "
      `)
  })

  it('passes the title through', () => {
    expect(parse('[report.pdf](assets/report.pdf "Quarterly")', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 43] mdPack(key=file) + mdFile(href=assets/report.pdf,name=report.pdf,title=Quarterly)
        "
      `)
  })

  it('claims only what the resolver claims in mixed content', () => {
    expect(
      parse('see [report.pdf](assets/report.pdf) and [docs](https://example.com)', {
        resolveFileLink: claimAssets,
      }),
    ).toMatchInlineSnapshot(`
      "
      [0, 4]
      [4, 35]  mdPack(key=file) + mdFile(href=assets/report.pdf,name=report.pdf)
      [35, 40]
      [40, 41] mdPack(key=link-inline,data={"href":"https://example.com","title":""},revealInFocus=true) + mdLinkText(href=https://example.com) + mdMark
      [41, 45] mdPack(key=link-inline,data={"href":"https://example.com","title":""},revealInFocus=true) + mdLinkText(href=https://example.com)
      [45, 47] mdPack(key=link-inline,data={"href":"https://example.com","title":""},revealInFocus=true) + mdMark
      [47, 66] mdPack(key=link-inline,data={"href":"https://example.com","title":""},revealInFocus=true) + mdLinkUri
      [66, 67] mdPack(key=link-inline,data={"href":"https://example.com","title":""},revealInFocus=true) + mdMark
      "
    `)
  })

  it('keeps parent marks inside emphasis', () => {
    expect(parse('*[report.pdf](assets/report.pdf)*', { resolveFileLink: claimAssets }))
      .toMatchInlineSnapshot(`
        "
        [0, 1]   mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
        [1, 32]  mdPack(key=file) + mdPack(key=italic,revealInFocus=true) + mdFile(href=assets/report.pdf,name=report.pdf) + mdEm
        [32, 33] mdPack(key=italic,revealInFocus=true) + mdEm + mdMark
        "
      `)
  })

  it('never consults the resolver for images, autolinks, or linkless shapes', () => {
    const resolveFileLink = vi.fn(returnTrue)
    parse('![img](assets/img.pdf)', { resolveFileLink })
    parse('www.example.com/file.pdf', { resolveFileLink })
    parse('[shortcut]', { resolveFileLink })
    parse('[empty]()', { resolveFileLink })
    expect(resolveFileLink).not.toHaveBeenCalled()
  })

  it('can claim a resolved reference link', () => {
    expect(
      parse(
        '[report][asset]',
        { resolveFileLink: claimAssets },
        references({ asset: { href: 'assets/report.pdf', title: 'Quarterly' } }),
      ),
    ).toContain('mdFile(href=assets/report.pdf,name=report,title=Quarterly)')
  })
})
