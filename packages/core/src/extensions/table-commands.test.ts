import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import { getNodeName } from './doc-json.ts'
import { isNodeOfType } from './node-names.ts'

const TABLE = '| a | b |\n| --- | --- |\n| 1 | 2 |\n'
const EMPTY_TABLE = '|  |  |\n| --- | --- |\n|  |  |\n'

/**
 * A 2x2 table with the caret in its first cell, above a paragraph.
 */
function setupTable() {
  const fixture = setupHeadlessFixture()
  const { n } = fixture
  fixture.set(
    n.doc(
      n.table(
        n.tableRow(n.tableHeaderCell('a<a>'), n.tableHeaderCell('b')),
        n.tableRow(n.tableCell('1'), n.tableCell('2')),
      ),
      n.paragraph('after'),
    ),
  )
  return fixture
}

function getCellTypes(fixture: ReturnType<typeof setupHeadlessFixture>): string[][] {
  const rows: string[][] = []
  fixture.doc.iterate((node) => {
    if (!node.isPlot || !isNodeOfType(node, 'tableRow')) return true
    rows.push(node.content.map((cell) => getNodeName(cell) ?? ''))
    return false
  })
  return rows
}

describe('insertTable', () => {
  it('inserts below the paragraph and puts the caret in the block after the table', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.paragraph('bar')))
    expect(editor.commands.insertTable({ row: 2, col: 2, header: true })).toBe(true)
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(fixture.doc)).toBe(`foo\n\n${EMPTY_TABLE}\nxbar\n`)
    expect(getCellTypes(fixture)).toEqual([
      ['tableHeaderCell', 'tableHeaderCell'],
      ['tableCell', 'tableCell'],
    ])
  })

  it('goes above an empty last paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.paragraph('<a>')))
    expect(editor.commands.insertTable({ row: 2, col: 2, header: true })).toBe(true)
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(fixture.doc)).toBe(`foo\n\n${EMPTY_TABLE}\nx\n`)
  })
})

describe('exitTable', () => {
  it('opens a paragraph after the table', () => {
    const fixture = setupTable()
    const { editor } = fixture
    expect(editor.commands.exitTable()).toBe(true)
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(fixture.doc)).toBe(`${TABLE}\nx\n\nafter\n`)
  })

  it('does not apply outside a table', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>')))
    expect(editor.commands.exitTable()).toBe(false)
  })
})

describe('moveTableRow', () => {
  it('moves the header row down and keeps the header cells in the first row', () => {
    const fixture = setupTable()
    const { editor } = fixture
    expect(editor.commands.moveTableRow({ from: 0, to: 1 })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('| 1 | 2 |\n| --- | --- |\n| a | b |\n\nafter\n')
    expect(getCellTypes(fixture)).toEqual([
      ['tableHeaderCell', 'tableHeaderCell'],
      ['tableCell', 'tableCell'],
    ])
  })

  it('selects the moved row', () => {
    const fixture = setupTable()
    const { editor } = fixture
    editor.commands.moveTableRow({ from: 0, to: 1 })
    editor.commands.deleteCellSelection()
    expect(docToMarkdown(fixture.doc)).toBe('| 1 | 2 |\n| --- | --- |\n|  |  |\n\nafter\n')
  })
})

describe('moveTableColumn', () => {
  it('moves a column to the right', () => {
    const fixture = setupTable()
    const { editor } = fixture
    expect(editor.commands.moveTableColumn({ from: 0, to: 1 })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('| b | a |\n| --- | --- |\n| 2 | 1 |\n\nafter\n')
  })

  it('selects the moved column', () => {
    const fixture = setupTable()
    const { editor } = fixture
    editor.commands.moveTableColumn({ from: 0, to: 1 })
    editor.commands.deleteCellSelection()
    expect(docToMarkdown(fixture.doc)).toBe('| b |  |\n| --- | --- |\n| 2 |  |\n\nafter\n')
  })
})

describe('addTableColumnBefore and addTableColumnAfter', () => {
  it('gives the new column a header cell in the header row', () => {
    const fixture = setupTable()
    const { editor } = fixture
    editor.commands.addTableColumnBefore()
    editor.commands.addTableColumnAfter()
    expect(docToMarkdown(fixture.doc)).toBe(
      '|  | a |  | b |\n| --- | --- | --- | --- |\n|  | 1 |  | 2 |\n\nafter\n',
    )
    expect(getCellTypes(fixture)).toEqual([
      ['tableHeaderCell', 'tableHeaderCell', 'tableHeaderCell', 'tableHeaderCell'],
      ['tableCell', 'tableCell', 'tableCell', 'tableCell'],
    ])
  })
})

describe('deleteTableRow and deleteTableColumn', () => {
  it('keeps the table when every cell is selected', () => {
    const fixture = setupTable()
    const { editor } = fixture
    editor.commands.selectTable()
    expect(editor.commands.deleteTableRow()).toBe(false)
    expect(editor.commands.deleteTableColumn()).toBe(false)
    expect(docToMarkdown(fixture.doc)).toBe(`${TABLE}\nafter\n`)
  })

  it('keeps the last row', () => {
    const fixture = setupTable()
    const { editor } = fixture
    expect(editor.commands.deleteTableRow()).toBe(true)
    expect(editor.commands.deleteTableRow()).toBe(false)
    expect(docToMarkdown(fixture.doc)).toBe('|  |  |\n| --- | --- |\n| 1 | 2 |\n\nafter\n')
  })

  it('keeps the last column', () => {
    const fixture = setupTable()
    const { editor } = fixture
    expect(editor.commands.deleteTableColumn()).toBe(true)
    expect(editor.commands.deleteTableColumn()).toBe(false)
    expect(docToMarkdown(fixture.doc)).toBe('| b |\n| --- |\n| 2 |\n\nafter\n')
  })
})
