import type { MarkdownNode } from '@meowdown/markdown'
import dedent from 'dedent'
import { describe, expect, it } from 'vitest'

import { docToAst, markdownToDoc } from '../wordgard/converters.ts'
import type { MarkdownToDocOptions } from '../wordgard/converters.ts'

import { sampleContent, sampleContentMarkdown } from './sample-content.ts'

function shape(node: MarkdownNode): {
  type: string
  attrs?: Record<string, unknown>
  content?: ReturnType<typeof shape>[]
  text?: string
} {
  const content =
    'children' in node
      ? node.children?.map(shape)
      : 'value' in node && node.value
        ? [{ type: 'text', text: node.value }]
        : undefined
  const children = content?.length ? { content } : {}
  switch (node.type) {
    case 'document':
      return {
        type: 'doc',
        attrs: {
          frontmatter: node.frontmatter ?? null,
          frontmatterTight: node.frontmatterTight ?? false,
        },
        ...children,
      }
    case 'listItem':
      return {
        type: 'list',
        attrs: {
          kind: node.kind,
          marker: node.marker ?? null,
          taskMarker: node.taskMarker ?? null,
          order: node.order ?? null,
          markerGap: node.markerGap ?? 1,
          collapsed: node.collapsed,
          checked: node.checked,
        },
        ...children,
      }
    case 'heading':
      return {
        type: node.type,
        attrs: {
          level: node.level,
          setextUnderline: node.setextUnderline ?? null,
          closingHashes: node.closingHashes ?? null,
        },
        ...children,
      }
    case 'horizontalRule':
      return { type: node.type, attrs: { marker: node.marker ?? null } }
    case 'htmlComment':
      return { type: node.type, attrs: { content: node.value } }
    case 'codeBlock':
      return {
        type: node.type,
        attrs: {
          language: node.language,
          fenceStyle: node.fenceStyle ?? null,
          fenceLength: node.fenceLength ?? null,
        },
        ...children,
      }
    case 'tableCell':
      return {
        type: node.header ? 'tableHeaderCell' : 'tableCell',
        attrs: { align: node.align ?? null },
        ...children,
      }
    default:
      return { type: node.type, ...children }
  }
}

function markdownShape(source: string, options?: MarkdownToDocOptions) {
  return shape(docToAst(markdownToDoc(source, options)))
}

function tableRows(markdown: string) {
  const table = docToAst(markdownToDoc(markdown)).children[0]
  if (table.type !== 'table') throw new Error('Expected table')
  return table.children.map((row) => row.children)
}
function tableAligns(markdown: string) {
  return tableRows(markdown).map((row) => row.map((cell) => cell.align ?? null))
}
function tableShape(markdown: string) {
  return tableRows(markdown).map((row) => {
    return row.map((cell) => ({
      type: cell.header ? 'tableHeaderCell' : 'tableCell',
      text: cell.children.map((p) => ('value' in p ? p.value : '')).join(''),
    }))
  })
}

describe('markdownToDoc', () => {
  it('materializes empty paragraphs from a blank-line run', () => {
    expect(markdownShape('a\n\n\n\nb')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
        { type: 'paragraph' },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
      ],
    })
  })

  it('materializes empty paragraphs from leading and trailing blank lines', () => {
    expect(markdownShape('\n\na\n\n\n')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        { type: 'paragraph' },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
        { type: 'paragraph' },
        { type: 'paragraph' },
      ],
    })
  })

  it('reads a document of blank lines as empty paragraphs', () => {
    const empty = {
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    }
    expect(markdownShape('')).toEqual(empty)
    expect(markdownShape('\n')).toEqual(empty)
    expect(markdownShape('\n\n')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph' }, { type: 'paragraph' }],
    })
  })

  it('reads the blank line after frontmatter as a separator', () => {
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }
    expect(markdownShape('---\nt: x\n---\n\na', { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: false },
      content: [paragraph],
    })
    expect(markdownShape('---\nt: x\n---\n\n\n\na', { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: false },
      content: [{ type: 'paragraph' }, { type: 'paragraph' }, paragraph],
    })
  })

  it('reads a block right under frontmatter as tight', () => {
    expect(markdownShape('---\nt: x\n---\na', { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: true },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
    })
  })

  it('materializes empty paragraphs from a blank-line run inside a list item', () => {
    const doc = markdownShape('- a\n\n\n\n  b')
    expect(doc.content?.length).toBe(1)
    expect(doc.content?.[0]).toMatchObject({
      type: 'list',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
        { type: 'paragraph' },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'b' }] },
      ],
    })
  })

  it('splits a list at a blank-line run between items', () => {
    const doc = markdownShape('- a\n\n\n- b')
    expect(doc.content?.length).toBe(3)
    expect(doc.content?.[0].type).toBe('list')
    expect(doc.content?.[1]).toEqual({ type: 'paragraph' })
    expect(doc.content?.[2].type).toBe('list')
  })

  it('keeps a loose list together', () => {
    const doc = markdownShape('- a\n\n- b')
    expect(doc.content?.length).toBe(2)
    expect(doc.content?.[0].type).toBe('list')
    expect(doc.content?.[1].type).toBe('list')
  })

  it('materializes empty paragraphs from blank quote lines at the edges', () => {
    expect(markdownShape('>\n>\n> a\n>')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'blockquote',
          content: [
            { type: 'paragraph' },
            { type: 'paragraph' },
            { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
            { type: 'paragraph' },
          ],
        },
      ],
    })
  })

  it('keeps a heading', () => {
    expect(markdownShape('# Hello')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'heading',
          attrs: { level: 1, setextUnderline: null, closingHashes: null },
          content: [{ type: 'text', text: 'Hello' }],
        },
      ],
    })
  })

  it('keeps a paragraph', () => {
    expect(markdownShape('hello world')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'hello world' }],
        },
      ],
    })
  })

  it('keeps a blockquote', () => {
    expect(markdownShape('> quoted text')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'blockquote',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'quoted text' }],
            },
          ],
        },
      ],
    })
  })

  it('keeps a bullet list', () => {
    const md = dedent`
      - one
      - two
    `
    expect(markdownShape(md)).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'bullet',
            order: null,
            checked: false,
            collapsed: false,
            marker: '-',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }],
        },
        {
          type: 'list',
          attrs: {
            kind: 'bullet',
            order: null,
            checked: false,
            collapsed: false,
            marker: '-',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two' }] }],
        },
      ],
    })
  })

  it('marks a `+` bullet collapsed and clears the marker', () => {
    const md = dedent`
      + parent
        - child
    `
    expect(markdownShape(md).content?.[0].attrs).toMatchObject({
      kind: 'bullet',
      collapsed: true,
      marker: null,
    })
  })

  it('keeps `-` and `*` bullets expanded', () => {
    expect(markdownShape('- a').content?.[0].attrs).toMatchObject({ collapsed: false, marker: '-' })
    expect(markdownShape('* a').content?.[0].attrs).toMatchObject({ collapsed: false, marker: '*' })
  })

  it('keeps `+ [ ]` as an expanded circle task', () => {
    expect(markdownShape('+ [ ] a').content?.[0].attrs).toMatchObject({
      kind: 'task',
      marker: '+',
      collapsed: false,
    })
  })

  it('keeps the start number of an ordered list', () => {
    const md = dedent`
      5. five
      6. six
    `
    expect(markdownShape(md)).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'ordered',
            order: 5,
            checked: false,
            collapsed: false,
            marker: '.',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'five' }] }],
        },
        {
          type: 'list',
          attrs: {
            kind: 'ordered',
            order: null,
            checked: false,
            collapsed: false,
            marker: '.',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'six' }] }],
        },
      ],
    })
  })

  it('keeps a task item', () => {
    expect(markdownShape('- [ ] todo')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'task',
            order: null,
            checked: false,
            collapsed: false,
            marker: '-',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'todo' }] }],
        },
      ],
    })
  })

  it('keeps a checked task', () => {
    expect(markdownShape('- [x] done')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'task',
            order: null,
            checked: true,
            collapsed: false,
            marker: '-',
            taskMarker: 'x',
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'done' }] }],
        },
      ],
    })
  })

  it('keeps different markers for tasks', () => {
    // `-` parses as a square checkbox task, `+` as a circle checkbox task.
    expect(markdownShape('- [x] Square Task\n\n+ [ ] Circle Task')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'task',
            order: null,
            checked: true,
            collapsed: false,
            marker: '-',
            taskMarker: 'x',
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Square Task' }] }],
        },
        {
          type: 'list',
          attrs: {
            kind: 'task',
            order: null,
            checked: false,
            collapsed: false,
            marker: '+',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Circle Task' }] }],
        },
      ],
    })
  })

  it('keeps mixed task and plain items', () => {
    const md = dedent`
      - [x] done
      - plain
    `
    const doc = markdownShape(md)
    expect(doc.content?.map((item) => item.attrs?.kind)).toEqual(['task', 'bullet'])
    expect(doc.content?.map((item) => item.attrs?.checked)).toEqual([true, false])
  })

  it('keeps a literal task marker in an ordered item', () => {
    // The flat-list schema has a single `kind`, so an ordered item cannot
    // also be a task; the marker stays in the text and round-trips verbatim.
    expect(markdownShape('1. [x] done')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'ordered',
            order: 1,
            checked: false,
            collapsed: false,
            marker: '.',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '[x] done' }] }],
        },
      ],
    })
  })

  it('keeps a fenced block with language', () => {
    const md = [
      // A code block
      '```js',
      'console.log(1)',
      '```',
    ].join('\n')

    expect(markdownShape(md)).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'js', fenceStyle: null, fenceLength: null },
          content: [{ type: 'text', text: 'console.log(1)' }],
        },
      ],
    })
  })

  it('keeps a multiple-line fenced block nested in a list item', () => {
    const md = [
      // A code block inside a list item
      '- x',
      '',
      '  ```',
      '  line1',
      '  line2',
      '  line3',
      '  ```',
    ].join('\n')
    expect(markdownShape(md)).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'bullet',
            order: null,
            checked: false,
            collapsed: false,
            marker: '-',
            taskMarker: null,
            markerGap: 1,
          },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'x' }] },
            {
              type: 'codeBlock',
              attrs: { language: '', fenceStyle: null, fenceLength: null },
              content: [{ type: 'text', text: 'line1\nline2\nline3' }],
            },
          ],
        },
      ],
    })
  })

  it('keeps a horizontal rule', () => {
    expect(markdownShape('---')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'horizontalRule', attrs: { marker: null } }],
    })
  })

  it('wraps each table cell text in a single paragraph', () => {
    const md = dedent`
      | a | b |
      |---|---|
      | 1 | 2 |
    `
    for (const row of tableRows(md))
      for (const cell of row) {
        expect(cell.children).toHaveLength(1)
        expect(cell.children[0].type).toBe('paragraph')
      }
  })

  it('keeps a table with a header', () => {
    const md = dedent`
      | a | b |
      |---|---|
      | 1 | 2 |
    `
    expect(markdownShape(md)).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeaderCell',
                  attrs: { align: null },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'a' }],
                    },
                  ],
                },
                {
                  type: 'tableHeaderCell',
                  attrs: { align: null },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'b' }],
                    },
                  ],
                },
              ],
            },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: { align: null },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: '1' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  attrs: { align: null },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: '2' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    })
  })

  it('parses column alignment from the delimiter row', () => {
    const md = dedent`
      | a | b | c | d |
      | :-- | :-: | --: | --- |
      | 1 |  | 3 | 4 |
    `
    expect(tableAligns(md)).toEqual([
      ['left', 'center', 'right', null],
      ['left', 'center', 'right', null],
    ])
  })

  it('parses alignment regardless of delimiter width', () => {
    const md = dedent`
      | a | b |
      | :----: | -----: |
      | 1 | 2 |
    `
    expect(tableAligns(md)).toEqual([
      ['center', 'right'],
      ['center', 'right'],
    ])
  })

  it('keeps empty table cells', () => {
    const md = dedent`
      |     |     |     |
      | --- | --- | --- |
      |     |     |     |
    `
    expect(tableShape(md)).toEqual([
      [
        { type: 'tableHeaderCell', text: '' },
        { type: 'tableHeaderCell', text: '' },
        { type: 'tableHeaderCell', text: '' },
      ],
      [
        { type: 'tableCell', text: '' },
        { type: 'tableCell', text: '' },
        { type: 'tableCell', text: '' },
      ],
    ])
  })

  it('keeps cells in their columns', () => {
    const md = dedent`
      | a   |     | c   |
      | --- | --- | --- |
      |     | b   |     |
    `
    expect(tableShape(md)).toEqual([
      [
        { type: 'tableHeaderCell', text: 'a' },
        { type: 'tableHeaderCell', text: '' },
        { type: 'tableHeaderCell', text: 'c' },
      ],
      [
        { type: 'tableCell', text: '' },
        { type: 'tableCell', text: 'b' },
        { type: 'tableCell', text: '' },
      ],
    ])
  })

  it('unescapes an escaped pipe in a cell', () => {
    const md = dedent`
      | a \| b | c   |
      | ------- | --- |
      | 1       | 2   |
    `
    expect(tableShape(md)).toEqual([
      [
        { type: 'tableHeaderCell', text: 'a | b' },
        { type: 'tableHeaderCell', text: 'c' },
      ],
      [
        { type: 'tableCell', text: '1' },
        { type: 'tableCell', text: '2' },
      ],
    ])
  })

  it('keeps a short row padded', () => {
    const md = dedent`
      | a   | b   | c   |
      | --- | --- | --- |
      | 1   |
    `
    expect(tableShape(md)).toEqual([
      [
        { type: 'tableHeaderCell', text: 'a' },
        { type: 'tableHeaderCell', text: 'b' },
        { type: 'tableHeaderCell', text: 'c' },
      ],
      [
        { type: 'tableCell', text: '1' },
        { type: 'tableCell', text: '' },
        { type: 'tableCell', text: '' },
      ],
    ])
  })

  it('keeps the sample document', () => {
    expect(markdownShape(sampleContentMarkdown)).toEqual(sampleContent)
  })

  it('keeps an asterisk bullet', () => {
    expect(markdownShape('* star')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'bullet',
            order: null,
            checked: false,
            collapsed: false,
            marker: '*',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'star' }] }],
        },
      ],
    })
  })

  it('keeps a paren ordered delimiter', () => {
    expect(markdownShape('1) paren')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'ordered',
            order: 1,
            checked: false,
            collapsed: false,
            marker: ')',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'paren' }] }],
        },
      ],
    })
  })

  it('keeps a zero start', () => {
    expect(markdownShape('0. zero')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'ordered',
            order: 0,
            checked: false,
            collapsed: false,
            marker: '.',
            taskMarker: null,
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'zero' }] }],
        },
      ],
    })
  })

  it('keeps an uppercase task marker', () => {
    expect(markdownShape('- [X] upper')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'task',
            order: null,
            checked: true,
            collapsed: false,
            marker: '-',
            taskMarker: 'X',
            markerGap: 1,
          },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'upper' }] }],
        },
      ],
    })
  })

  it('keeps an indented code block', () => {
    expect(markdownShape('    indented')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: '', fenceStyle: 'indented', fenceLength: null },
          content: [{ type: 'text', text: 'indented' }],
        },
      ],
    })
  })

  it('keeps a dollar math block', () => {
    expect(markdownShape('$$\nE=mc^2\n$$')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'math', fenceStyle: 'dollar', fenceLength: null },
          content: [{ type: 'text', text: 'E=mc^2' }],
        },
      ],
    })
  })

  it('keeps a math fence as a plain code block', () => {
    expect(markdownShape('```math\nE=mc^2\n```')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'math', fenceStyle: null, fenceLength: null },
          content: [{ type: 'text', text: 'E=mc^2' }],
        },
      ],
    })
  })

  it('keeps an unclosed dollar math block', () => {
    expect(markdownShape('$$\nE=mc^2')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'math', fenceStyle: 'dollar', fenceLength: null },
          content: [{ type: 'text', text: 'E=mc^2' }],
        },
      ],
    })
  })

  it('keeps a tilde fence', () => {
    expect(markdownShape('~~~\ntilde\n~~~')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: '', fenceStyle: 'tilde', fenceLength: null },
          content: [{ type: 'text', text: 'tilde' }],
        },
      ],
    })
  })

  it('keeps a four-character fence length', () => {
    expect(markdownShape('````\ncode\n````')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'codeBlock',
          attrs: { language: '', fenceStyle: null, fenceLength: 4 },
          content: [{ type: 'text', text: 'code' }],
        },
      ],
    })
  })

  it('keeps a spaceless hash as text', () => {
    expect(markdownShape('#nospace')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '#nospace' }] }],
    })
  })

  it('keeps seven hashes as text', () => {
    expect(markdownShape('####### seven')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '####### seven' }] }],
    })
  })

  it('keeps an empty heading', () => {
    expect(markdownShape('# ')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        { type: 'heading', attrs: { level: 1, setextUnderline: null, closingHashes: null } },
      ],
    })
  })

  it('keeps a nested quote', () => {
    expect(markdownShape('> a\n>> b')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'blockquote',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
            {
              type: 'blockquote',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }],
            },
          ],
        },
      ],
    })
  })

  it('keeps setext text', () => {
    expect(markdownShape('Setext1\n===')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'heading',
          attrs: { level: 1, setextUnderline: 3, closingHashes: null },
          content: [{ type: 'text', text: 'Setext1' }],
        },
      ],
    })
  })

  it('keeps setext text (level 2)', () => {
    expect(markdownShape('Setext2\n---')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'heading',
          attrs: { level: 2, setextUnderline: 3, closingHashes: null },
          content: [{ type: 'text', text: 'Setext2' }],
        },
      ],
    })
  })

  it('keeps a raw HTML block', () => {
    expect(markdownShape('<div>html</div>')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<div>html</div>' }] }],
    })
  })

  it('keeps a processing instruction', () => {
    expect(markdownShape('<?php echo 1; ?>')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<?php echo 1; ?>' }] }],
    })
  })

  it('maps an HTML comment onto an invisible htmlComment node', () => {
    expect(markdownShape('<!-- a comment -->')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'htmlComment', attrs: { content: '<!-- a comment -->' } }],
    })
  })

  it('keeps a multi-line HTML comment verbatim on the node', () => {
    expect(markdownShape('<!-- line one\nline two -->')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'htmlComment', attrs: { content: '<!-- line one\nline two -->' } }],
    })
  })

  it('separates a comment from adjacent paragraph text', () => {
    // The shape tools rely on: a sentinel comment, body text, and a closing
    // sentinel, with no blank lines between them.
    expect(markdownShape('<!-- start -->\nbody text\n<!-- end -->')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        { type: 'htmlComment', attrs: { content: '<!-- start -->' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'body text' }] },
        { type: 'htmlComment', attrs: { content: '<!-- end -->' } },
      ],
    })
  })

  it('keeps a two-line quote clean', () => {
    expect(markdownShape('> l1\n> l2')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'blockquote',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'l1\nl2' }] }],
        },
      ],
    })
  })

  it('keeps a list item soft break as a dedented single text node', () => {
    expect(markdownShape('- x\n\n  line one\n  line two')).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        {
          type: 'list',
          attrs: {
            kind: 'bullet',
            order: null,
            checked: false,
            collapsed: false,
            marker: '-',
            taskMarker: null,
            markerGap: 1,
          },
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'x' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'line one\nline two' }] },
          ],
        },
      ],
    })
  })

  it('keeps YAML frontmatter as a doc attribute', () => {
    // The whole input is the frontmatter block, so the only content is the
    // empty paragraph the schema fills in (it serializes back to nothing).
    expect(markdownShape('---\ntitle: x\n---', { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: 'title: x', frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    })
  })

  it('keeps a multi-line frontmatter body literal before content', () => {
    const md = '---\ntitle: x\ntags: [a, b]\n---\n\n# heading'
    expect(markdownShape(md, { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: 'title: x\ntags: [a, b]', frontmatterTight: false },
      content: [
        {
          type: 'heading',
          attrs: { level: 1, setextUnderline: null, closingHashes: null },
          content: [{ type: 'text', text: 'heading' }],
        },
      ],
    })
  })

  it('keeps an empty frontmatter block as an empty string', () => {
    expect(markdownShape('---\n---', { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: '', frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    })
  })

  it('keeps a lone dashes line as a thematic break, not frontmatter', () => {
    expect(markdownShape('---', { frontmatter: true })).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'horizontalRule', attrs: { marker: null } }],
    })
  })

  it('leaves a frontmatter block as content when frontmatter is off (default)', () => {
    expect(markdownShape('---\ntitle: x\n---').attrs?.frontmatter).toBe(null)
  })
})
