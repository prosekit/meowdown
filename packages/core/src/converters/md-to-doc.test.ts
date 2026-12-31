import dedent from 'dedent'
import { describe, expect, it } from 'vitest'
import type { Node, Plot } from 'wordgard/doc'

import {
  getNodeAttrs,
  getNodeName,
  nodeToJSON,
  type NodeJSONAttrs,
} from '../extensions/doc-json.ts'
import { isNodeOfType } from '../extensions/node-names.ts'

import { markdownToDoc } from './md-to-doc.ts'
import { sampleContent, sampleContentMarkdown } from './sample-content.ts'

function getTableCells(markdown: string): Node[][] {
  const table = markdownToDoc(markdown).content[0] as Plot
  return table.content.map((row) => [...(row as Plot).content])
}

function tableAligns(markdown: string): Array<Array<NodeJSONAttrs[string]>> {
  return getTableCells(markdown).map((cells) => cells.map((cell) => getNodeAttrs(cell).align))
}

function tableShape(
  markdown: string,
): Array<Array<{ type: string | undefined; text: string | undefined }>> {
  return getTableCells(markdown).map((cells) => {
    return cells.map((cell) => ({
      type: getNodeName(cell),
      text: cell.isPlot ? cell.textContent() : undefined,
    }))
  })
}

describe('markdownToDoc', () => {
  it('materializes empty paragraphs from a blank-line run', () => {
    expect(nodeToJSON(markdownToDoc('a\n\n\n\nb'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('\n\na\n\n\n'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc(''))).toEqual(empty)
    expect(nodeToJSON(markdownToDoc('\n'))).toEqual(empty)
    expect(nodeToJSON(markdownToDoc('\n\n'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph' }, { type: 'paragraph' }],
    })
  })

  it('reads the blank line after frontmatter as a separator', () => {
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }
    expect(nodeToJSON(markdownToDoc('---\nt: x\n---\n\na', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: false },
      content: [paragraph],
    })
    expect(nodeToJSON(markdownToDoc('---\nt: x\n---\n\n\n\na', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: false },
      content: [{ type: 'paragraph' }, { type: 'paragraph' }, paragraph],
    })
  })

  it('reads a block right under frontmatter as tight', () => {
    expect(nodeToJSON(markdownToDoc('---\nt: x\n---\na', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: true },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
    })
  })

  it('materializes empty paragraphs from a blank-line run inside a list item', () => {
    const doc = markdownToDoc('- a\n\n\n\n  b')
    expect(doc.content.length).toBe(1)
    expect(nodeToJSON(doc.content[0])).toMatchObject({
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
    const doc = markdownToDoc('- a\n\n\n- b')
    expect(doc.content.length).toBe(3)
    expect(getNodeName(doc.content[0])).toBe('list')
    expect(nodeToJSON(doc.content[1])).toEqual({ type: 'paragraph' })
    expect(getNodeName(doc.content[2])).toBe('list')
  })

  it('keeps a loose list together', () => {
    const doc = markdownToDoc('- a\n\n- b')
    expect(doc.content.length).toBe(2)
    expect(getNodeName(doc.content[0])).toBe('list')
    expect(getNodeName(doc.content[1])).toBe('list')
  })

  it('materializes empty paragraphs from blank quote lines at the edges', () => {
    expect(nodeToJSON(markdownToDoc('>\n>\n> a\n>'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('# Hello'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('hello world'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('> quoted text'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc(md))).toEqual({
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
    expect(getNodeAttrs(markdownToDoc(md).content[0])).toMatchObject({
      kind: 'bullet',
      collapsed: true,
      marker: null,
    })
  })

  it('keeps `-` and `*` bullets expanded', () => {
    expect(getNodeAttrs(markdownToDoc('- a').content[0])).toMatchObject({
      collapsed: false,
      marker: '-',
    })
    expect(getNodeAttrs(markdownToDoc('* a').content[0])).toMatchObject({
      collapsed: false,
      marker: '*',
    })
  })

  it('keeps `+ [ ]` as an expanded circle task', () => {
    expect(getNodeAttrs(markdownToDoc('+ [ ] a').content[0])).toMatchObject({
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
    expect(nodeToJSON(markdownToDoc(md))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('- [ ] todo'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('- [x] done'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('- [x] Square Task\n\n+ [ ] Circle Task'))).toEqual({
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
    const doc = nodeToJSON(markdownToDoc(md))
    expect(doc.content?.map((item) => item.attrs?.kind)).toEqual(['task', 'bullet'])
    expect(doc.content?.map((item) => item.attrs?.checked)).toEqual([true, false])
  })

  it('keeps a literal task marker in an ordered item', () => {
    // The flat-list schema has a single `kind`, so an ordered item cannot
    // also be a task; the marker stays in the text and round-trips verbatim.
    expect(nodeToJSON(markdownToDoc('1. [x] done'))).toEqual({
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

    expect(nodeToJSON(markdownToDoc(md))).toEqual({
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
    expect(nodeToJSON(markdownToDoc(md))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('---'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'horizontalRule', attrs: { marker: null } }],
    })
  })

  it('puts each table cell text directly in the cell', () => {
    const md = dedent`
      | a | b |
      |---|---|
      | 1 | 2 |
    `
    const cells = getTableCells(md).flat()
    expect(cells).toHaveLength(4)
    for (const cell of cells) {
      expect(isNodeOfType(cell, 'tableCell') || isNodeOfType(cell, 'tableHeaderCell')).toBe(true)
      const { content } = cell as Plot
      expect(content.map(getNodeName)).toEqual(['text'])
    }
  })

  it('keeps a table with a header', () => {
    const md = dedent`
      | a | b |
      |---|---|
      | 1 | 2 |
    `
    expect(nodeToJSON(markdownToDoc(md))).toEqual({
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
                  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'a' }],
                    },
                  ],
                },
                {
                  type: 'tableHeaderCell',
                  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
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
                  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: '1' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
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
    expect(nodeToJSON(markdownToDoc(sampleContentMarkdown))).toEqual(sampleContent)
  })

  it('keeps an asterisk bullet', () => {
    expect(nodeToJSON(markdownToDoc('* star'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('1) paren'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('0. zero'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('- [X] upper'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('    indented'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('$$\nE=mc^2\n$$'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('```math\nE=mc^2\n```'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('$$\nE=mc^2'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('~~~\ntilde\n~~~'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('````\ncode\n````'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('#nospace'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '#nospace' }] }],
    })
  })

  it('keeps seven hashes as text', () => {
    expect(nodeToJSON(markdownToDoc('####### seven'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '####### seven' }] }],
    })
  })

  it('keeps an empty heading', () => {
    expect(nodeToJSON(markdownToDoc('# '))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        { type: 'heading', attrs: { level: 1, setextUnderline: null, closingHashes: null } },
      ],
    })
  })

  it('keeps a nested quote', () => {
    expect(nodeToJSON(markdownToDoc('> a\n>> b'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('Setext1\n==='))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('Setext2\n---'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('<div>html</div>'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<div>html</div>' }] }],
    })
  })

  it('keeps a processing instruction', () => {
    expect(nodeToJSON(markdownToDoc('<?php echo 1; ?>'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<?php echo 1; ?>' }] }],
    })
  })

  it('maps an HTML comment onto an invisible htmlComment node', () => {
    expect(nodeToJSON(markdownToDoc('<!-- a comment -->'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'htmlComment', attrs: { content: '<!-- a comment -->' } }],
    })
  })

  it('keeps a multi-line HTML comment verbatim on the node', () => {
    expect(nodeToJSON(markdownToDoc('<!-- line one\nline two -->'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'htmlComment', attrs: { content: '<!-- line one\nline two -->' } }],
    })
  })

  it('separates a comment from adjacent paragraph text', () => {
    // The shape tools rely on: a sentinel comment, body text, and a closing
    // sentinel, with no blank lines between them.
    expect(nodeToJSON(markdownToDoc('<!-- start -->\nbody text\n<!-- end -->'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('> l1\n> l2'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('- x\n\n  line one\n  line two'))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('---\ntitle: x\n---', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 'title: x', frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    })
  })

  it('keeps a multi-line frontmatter body literal before content', () => {
    const md = '---\ntitle: x\ntags: [a, b]\n---\n\n# heading'
    expect(nodeToJSON(markdownToDoc(md, { frontmatter: true }))).toEqual({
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
    expect(nodeToJSON(markdownToDoc('---\n---', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: '', frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    })
  })

  it('keeps a lone dashes line as a thematic break, not frontmatter', () => {
    expect(nodeToJSON(markdownToDoc('---', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'horizontalRule', attrs: { marker: null } }],
    })
  })

  it('leaves a frontmatter block as content when frontmatter is off (default)', () => {
    expect(getNodeAttrs(markdownToDoc('---\ntitle: x\n---')).frontmatter).toBe(null)
  })
})
