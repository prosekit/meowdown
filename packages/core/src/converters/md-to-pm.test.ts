import dedent from 'dedent'
import { describe, expect, it } from 'vitest'
import type { Node, Plot } from 'wordgard/doc'

import { isNodeOfType } from '../extensions/node-names.ts'
import type { TableColumnAlign } from '../extensions/table-column-align.ts'
import {
  getDocFrontmatter,
  getPlotText,
  getTableCellAlign,
  MeowdownFrontmatter,
  type MeowdownListParam,
} from '../schema/index.ts'

import { markdownToDoc } from './md-to-pm.ts'
import { sampleContent, sampleContentMarkdown } from './sample-content.ts'

function nodeToTestJSON(node: Node): Record<string, unknown> {
  if (isNodeOfType(node, 'doc')) {
    const doc = node as Plot.Doc
    const attrs = getDocFrontmatter(doc)
    const first = doc.content[0]
    const children =
      first && first.isLeaf && first.type === MeowdownFrontmatter
        ? doc.content.slice(1)
        : doc.content
    return {
      type: 'doc',
      attrs,
      content: children.map(nodeToTestJSON),
    }
  }
  if (isNodeOfType(node, 'paragraph')) {
    const text = getPlotText(node as Plot)
    return text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' }
  }
  if (isNodeOfType(node, 'heading')) {
    const plot = node as Plot
    const text = getPlotText(plot)
    return text
      ? { type: 'heading', attrs: plot.tag.param, content: [{ type: 'text', text }] }
      : { type: 'heading', attrs: plot.tag.param }
  }
  if (isNodeOfType(node, 'blockquote')) {
    return { type: 'blockquote', content: (node as Plot).content.map(nodeToTestJSON) }
  }
  if (isNodeOfType(node, 'list')) {
    const plot = node as Plot
    return {
      type: 'list',
      attrs: plot.tag.param,
      content: plot.content.map(nodeToTestJSON),
    }
  }
  if (isNodeOfType(node, 'codeBlock')) {
    const plot = node as Plot
    const text = getPlotText(plot)
    return text
      ? { type: 'codeBlock', attrs: plot.tag.param, content: [{ type: 'text', text }] }
      : { type: 'codeBlock', attrs: plot.tag.param }
  }
  if (isNodeOfType(node, 'horizontalRule') && node.isLeaf) {
    return { type: 'horizontalRule', attrs: node.param }
  }
  if (isNodeOfType(node, 'htmlComment') && node.isLeaf) {
    return { type: 'htmlComment', attrs: node.param }
  }
  if (isNodeOfType(node, 'table')) {
    return { type: 'table', content: (node as Plot).content.map(nodeToTestJSON) }
  }
  if (isNodeOfType(node, 'tableRow')) {
    return { type: 'tableRow', content: (node as Plot).content.map(nodeToTestJSON) }
  }
  if (isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) {
    const cell = node as Plot
    const text = getPlotText(cell)
    return {
      type: isNodeOfType(node, 'tableHeaderCell') ? 'tableHeaderCell' : 'tableCell',
      attrs: { colspan: 1, rowspan: 1, colwidth: null, align: getTableCellAlign(cell) },
      content: [
        text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' },
      ],
    }
  }
  return node.toJSON() as unknown as Record<string, unknown>
}

function tableAligns(markdown: string): Array<Array<TableColumnAlign | null | undefined>> {
  const table = markdownToDoc(markdown).content[0] as Plot
  const rows: Array<Array<TableColumnAlign | null | undefined>> = []
  for (const rowNode of table.content) {
    const row = rowNode as Plot
    const cells: Array<TableColumnAlign | null | undefined> = []
    for (const cellNode of row.content) {
      cells.push(getTableCellAlign(cellNode as Plot))
    }
    rows.push(cells)
  }
  return rows
}

function tableShape(markdown: string): Array<Array<{ type: string; text: string }>> {
  const table = markdownToDoc(markdown).content[0] as Plot
  const rows: Array<Array<{ type: string; text: string }>> = []
  for (const rowNode of table.content) {
    const row = rowNode as Plot
    const cells: Array<{ type: string; text: string }> = []
    for (const cellNode of row.content) {
      const cell = cellNode as Plot
      const type = isNodeOfType(cell, 'tableHeaderCell') ? 'tableHeaderCell' : 'tableCell'
      cells.push({ type, text: getPlotText(cell) })
    }
    rows.push(cells)
  }
  return rows
}

describe('markdownToDoc', () => {
  it('materializes empty paragraphs from a blank-line run', () => {
    expect(nodeToTestJSON(markdownToDoc('a\n\n\n\nb'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('\n\na\n\n\n'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc(''))).toEqual(empty)
    expect(nodeToTestJSON(markdownToDoc('\n'))).toEqual(empty)
    expect(nodeToTestJSON(markdownToDoc('\n\n'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph' }, { type: 'paragraph' }],
    })
  })

  it('reads the blank line after frontmatter as a separator', () => {
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }
    expect(nodeToTestJSON(markdownToDoc('---\nt: x\n---\n\na', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: false },
      content: [paragraph],
    })
    expect(nodeToTestJSON(markdownToDoc('---\nt: x\n---\n\n\n\na', { frontmatter: true }))).toEqual(
      {
        type: 'doc',
        attrs: { frontmatter: 't: x', frontmatterTight: false },
        content: [{ type: 'paragraph' }, { type: 'paragraph' }, paragraph],
      },
    )
  })

  it('reads a block right under frontmatter as tight', () => {
    expect(nodeToTestJSON(markdownToDoc('---\nt: x\n---\na', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 't: x', frontmatterTight: true },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }],
    })
  })

  it('materializes empty paragraphs from a blank-line run inside a list item', () => {
    const doc = markdownToDoc('- a\n\n\n\n  b')
    expect(doc.content.length).toBe(1)
    expect(nodeToTestJSON(doc.content[0])).toMatchObject({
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
    expect(doc.content[0].type.name).toBe('list')
    expect(nodeToTestJSON(doc.content[1])).toEqual({ type: 'paragraph' })
    expect(doc.content[2].type.name).toBe('list')
  })

  it('keeps a loose list together', () => {
    const doc = markdownToDoc('- a\n\n- b')
    expect(doc.content.length).toBe(2)
    expect(doc.content[0].type.name).toBe('list')
    expect(doc.content[1].type.name).toBe('list')
  })

  it('materializes empty paragraphs from blank quote lines at the edges', () => {
    expect(nodeToTestJSON(markdownToDoc('>\n>\n> a\n>'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('# Hello'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('hello world'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('> quoted text'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc(md))).toEqual({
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
    expect((markdownToDoc(md).content[0] as Plot).tag.param as MeowdownListParam).toMatchObject({
      kind: 'bullet',
      collapsed: true,
      marker: null,
    })
  })

  it('keeps `-` and `*` bullets expanded', () => {
    expect((markdownToDoc('- a').content[0] as Plot).tag.param as MeowdownListParam).toMatchObject({
      collapsed: false,
      marker: '-',
    })
    expect((markdownToDoc('* a').content[0] as Plot).tag.param as MeowdownListParam).toMatchObject({
      collapsed: false,
      marker: '*',
    })
  })

  it('keeps `+ [ ]` as an expanded circle task', () => {
    expect(
      (markdownToDoc('+ [ ] a').content[0] as Plot).tag.param as MeowdownListParam,
    ).toMatchObject({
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
    expect(nodeToTestJSON(markdownToDoc(md))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('- [ ] todo'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('- [x] done'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('- [x] Square Task\n\n+ [ ] Circle Task'))).toEqual({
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
    const doc = nodeToTestJSON(markdownToDoc(md)) as {
      content: Array<{ attrs: { kind: string; checked: boolean } }>
    }
    expect(doc.content.map((item) => item.attrs.kind)).toEqual(['task', 'bullet'])
    expect(doc.content.map((item) => item.attrs.checked)).toEqual([true, false])
  })

  it('keeps a literal task marker in an ordered item', () => {
    // The flat-list schema has a single `kind`, so an ordered item cannot
    // also be a task; the marker stays in the text and round-trips verbatim.
    expect(nodeToTestJSON(markdownToDoc('1. [x] done'))).toEqual({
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

    expect(nodeToTestJSON(markdownToDoc(md))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc(md))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('---'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'horizontalRule', attrs: { marker: null } }],
    })
  })

  it('stores table cell text directly inside each cell', () => {
    const md = dedent`
      | a | b |
      |---|---|
      | 1 | 2 |
    `
    const table = markdownToDoc(md).content[0] as Plot
    table.iterate((node) => {
      if (!isNodeOfType(node, 'tableCell') && !isNodeOfType(node, 'tableHeaderCell')) return true
      expect((node as Plot).isTextblock).toBe(true)
      return false
    })
  })

  it('keeps a table with a header', () => {
    const md = dedent`
      | a | b |
      |---|---|
      | 1 | 2 |
    `
    expect(nodeToTestJSON(markdownToDoc(md))).toEqual({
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
    expect(markdownToDoc(sampleContentMarkdown).toJSON()).toEqual(sampleContent)
  })

  it('keeps an asterisk bullet', () => {
    expect(nodeToTestJSON(markdownToDoc('* star'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('1) paren'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('0. zero'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('- [X] upper'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('    indented'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('$$\nE=mc^2\n$$'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('```math\nE=mc^2\n```'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('$$\nE=mc^2'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('~~~\ntilde\n~~~'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('````\ncode\n````'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('#nospace'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '#nospace' }] }],
    })
  })

  it('keeps seven hashes as text', () => {
    expect(nodeToTestJSON(markdownToDoc('####### seven'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '####### seven' }] }],
    })
  })

  it('keeps an empty heading', () => {
    expect(nodeToTestJSON(markdownToDoc('# '))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [
        { type: 'heading', attrs: { level: 1, setextUnderline: null, closingHashes: null } },
      ],
    })
  })

  it('keeps a nested quote', () => {
    expect(nodeToTestJSON(markdownToDoc('> a\n>> b'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('Setext1\n==='))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('Setext2\n---'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('<div>html</div>'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<div>html</div>' }] }],
    })
  })

  it('keeps a processing instruction', () => {
    expect(nodeToTestJSON(markdownToDoc('<?php echo 1; ?>'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '<?php echo 1; ?>' }] }],
    })
  })

  it('maps an HTML comment onto an invisible htmlComment node', () => {
    expect(nodeToTestJSON(markdownToDoc('<!-- a comment -->'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'htmlComment', attrs: { content: '<!-- a comment -->' } }],
    })
  })

  it('keeps a multi-line HTML comment verbatim on the node', () => {
    expect(nodeToTestJSON(markdownToDoc('<!-- line one\nline two -->'))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'htmlComment', attrs: { content: '<!-- line one\nline two -->' } }],
    })
  })

  it('separates a comment from adjacent paragraph text', () => {
    // The shape tools rely on: a sentinel comment, body text, and a closing
    // sentinel, with no blank lines between them.
    expect(nodeToTestJSON(markdownToDoc('<!-- start -->\nbody text\n<!-- end -->'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('> l1\n> l2'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('- x\n\n  line one\n  line two'))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('---\ntitle: x\n---', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: 'title: x', frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    })
  })

  it('keeps a multi-line frontmatter body literal before content', () => {
    const md = '---\ntitle: x\ntags: [a, b]\n---\n\n# heading'
    expect(nodeToTestJSON(markdownToDoc(md, { frontmatter: true }))).toEqual({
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
    expect(nodeToTestJSON(markdownToDoc('---\n---', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: '', frontmatterTight: false },
      content: [{ type: 'paragraph' }],
    })
  })

  it('keeps a lone dashes line as a thematic break, not frontmatter', () => {
    expect(nodeToTestJSON(markdownToDoc('---', { frontmatter: true }))).toEqual({
      type: 'doc',
      attrs: { frontmatter: null, frontmatterTight: false },
      content: [{ type: 'horizontalRule', attrs: { marker: null } }],
    })
  })

  it('leaves a frontmatter block as content when frontmatter is off (default)', () => {
    expect(getDocFrontmatter(markdownToDoc('---\ntitle: x\n---')).frontmatter).toBe(null)
  })
})
