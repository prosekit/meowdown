import { describe, expect, it } from 'vitest'
import { Command } from 'wordgard/command'
import { parse, serialize, type Plot } from 'wordgard/doc'
import { undo } from 'wordgard/history'

import { docToMarkdown } from '../wordgard/converters.ts'
import { CellAlign, TableRow } from '../wordgard/schema.ts'
import { alignedTable, plainTable, setupTable } from '../wordgard/table-fixture.ts'
import {
  addTableColumnAfter,
  addTableRowBelow,
  getTableColumnAlign,
  selectTableRow,
} from '../wordgard/table-ui.ts'
import { setTableColumnAlign, type TableColumnAlign } from '../wordgard/table.ts'

function getCellAligns(doc: Plot.Doc) {
  const rows: (TableColumnAlign | null)[][] = []
  doc.iterate((node) => {
    if (node.isPlot && node.type === TableRow.type) {
      rows.push(node.content.map((cell) => cell.mark(CellAlign) ?? null))
      return false
    }
  })
  return rows
}

describe('table align sync', () => {
  it('updates the data cells when the header mark changes', () => {
    using fixture = setupTable(alignedTable)
    fixture.editor.dispatch({ changes: { from: fixture.cells[0].pos, add: CellAlign.of('left') } })
    expect(getCellAligns(fixture.doc)).toEqual([
      ['left', null],
      ['left', null],
    ])
  })

  it('ignores invalid DOM alignment values', () => {
    using fixture = setupTable(alignedTable)
    const dom = serialize(fixture.doc).toDOM()
    dom.querySelector('td')!.setAttribute('data-align', 'unknown')
    const parsed = parse(fixture.doc.schema, dom)
    expect(getCellAligns(parsed)).toEqual([
      ['center', null],
      [null, null],
    ])
  })

  it('inherits column alignment when a row is inserted', () => {
    using fixture = setupTable(alignedTable)
    const { editor } = fixture

    Command.dispatch(editor, addTableRowBelow)

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null],
      ['center', null],
      ['center', null],
    ])
  })

  it('leaves an inserted column unaligned', () => {
    using fixture = setupTable(alignedTable)
    const { editor } = fixture

    Command.dispatch(editor, addTableColumnAfter)

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null, null],
      ['center', null, null],
    ])
  })

  it('restores a data cell align that drifts from the alignment row', () => {
    using fixture = setupTable(alignedTable)
    const { editor } = fixture

    editor.dispatch({ changes: { from: fixture.cells[2].pos, add: CellAlign.of('right') } })

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null],
      ['center', null],
    ])
  })
})

describe('setTableColumnAlign', () => {
  it('aligns the column at the caret', () => {
    using fixture = setupTable(plainTable)
    const { editor } = fixture

    Command.dispatch(editor, setTableColumnAlign, 'center')

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null],
      ['center', null],
    ])
    expect(docToMarkdown(fixture.doc)).toBe('| a | b |\n| :-: | --- |\n| 1 | 2 |\n')
  })

  it('aligns every column a cell selection touches', () => {
    using fixture = setupTable(plainTable)
    const { editor } = fixture

    Command.dispatch(editor, selectTableRow, fixture.cells[0].pos)
    Command.dispatch(editor, setTableColumnAlign, 'right')

    expect(getCellAligns(fixture.doc)).toEqual([
      ['right', 'right'],
      ['right', 'right'],
    ])
  })

  it('clears alignment with null', () => {
    using fixture = setupTable(alignedTable)
    const { editor } = fixture

    Command.dispatch(editor, setTableColumnAlign, null)

    expect(getCellAligns(fixture.doc)).toEqual([
      [null, null],
      [null, null],
    ])
    expect(docToMarkdown(fixture.doc)).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n')
  })

  it('cannot exec outside a table', () => {
    using fixture = setupTable('outside', null)
    const { editor } = fixture

    expect(setTableColumnAlign(editor, 'left')).toBe(false)
  })

  it('undoes the alignment and its sync in one step', () => {
    using fixture = setupTable(plainTable)
    const { editor } = fixture

    Command.dispatch(editor, setTableColumnAlign, 'center')
    Command.dispatch(editor, undo)

    expect(getCellAligns(fixture.doc)).toEqual([
      [null, null],
      [null, null],
    ])
  })
})

describe('getTableColumnAlign', () => {
  it('reads the alignment of the caret column', () => {
    using fixture = setupTable(alignedTable)
    const { editor } = fixture

    expect(getTableColumnAlign(editor.state)).toBe('center')
  })

  it('returns undefined for an unaligned column', () => {
    using fixture = setupTable(plainTable)
    const { editor } = fixture

    expect(getTableColumnAlign(editor.state)).toBeUndefined()
  })

  it('returns undefined outside a table', () => {
    using fixture = setupTable('outside', null)
    const { editor } = fixture

    expect(getTableColumnAlign(editor.state)).toBeUndefined()
  })
})
