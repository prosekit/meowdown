import { describe, expect, it } from 'vitest'
import type { Plot } from 'wordgard/doc'
import { CellSelection } from 'wordgard/table'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { Cell, getTableCellAlign, TableCellAlign } from '../schema/index.ts'
import { setupFixture } from '../testing/index.ts'

import { isNodeOfType } from './node-names.ts'
import { getTableColumnAlign, type TableColumnAlign } from './table-column-align.ts'

type Builders = ReturnType<typeof setupFixture>['n']

/**
 * An unaligned table with the caret in the first data cell.
 */
function plainTable(n: Builders): Plot.Doc {
  return n.doc(
    n.table(
      n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
      n.tableRow(n.tableCell(n.paragraph('<a>1')), n.tableCell(n.paragraph('2'))),
    ),
  )
}

/**
 * A table whose first column is centered, with the caret in the first data cell.
 */
function alignedTable(n: Builders): Plot.Doc {
  return n.doc(
    n.table(
      n.tableRow(
        n.tableHeaderCell({ align: 'center' }, n.paragraph('a')),
        n.tableHeaderCell(n.paragraph('b')),
      ),
      n.tableRow(
        n.tableCell({ align: 'center' }, n.paragraph('<a>1')),
        n.tableCell(n.paragraph('2')),
      ),
    ),
  )
}

function getCellAligns(doc: Plot.Doc): Array<Array<TableColumnAlign | null>> {
  const rows: Array<Array<TableColumnAlign | null>> = []
  doc.iterate((node) => {
    if (!isNodeOfType(node, 'tableRow') || !node.isPlot) return true
    const cells: Array<TableColumnAlign | null> = []
    for (const cell of node.content) {
      cells.push(getTableCellAlign(cell as Plot))
    }
    rows.push(cells)
    return false
  })
  return rows
}

function getFirstDataCellPos(doc: Plot.Doc): number {
  let found = -1
  doc.iterate((node, pos) => {
    if (found >= 0) return false
    if (isNodeOfType(node, 'tableCell')) {
      found = pos
      return false
    }
    return true
  })
  return found
}

function getCellPositions(doc: Plot.Doc): number[] {
  const positions: number[] = []
  doc.iterate((node, pos) => {
    if (isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) {
      positions.push(pos)
      return false
    }
    return true
  })
  return positions
}

describe('table align sync', () => {
  it('inherits column alignment when a row is inserted', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(alignedTable(n))

    editor.commands.addTableRowBelow()

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null],
      ['center', null],
      ['center', null],
    ])
  })

  it('leaves an inserted column unaligned', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(alignedTable(n))

    editor.commands.addTableColumnAfter()

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null, null],
      ['center', null, null],
    ])
  })

  it('restores a data cell align that drifts from the alignment row', () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(alignedTable(n))

    const cellPos = getFirstDataCellPos(view.state.doc)
    if (cellPos < 0) throw new Error('missing data cell')
    view.dispatch({
      changes: {
        from: cellPos,
        to: cellPos + 1,
        insert: [Cell.withMarks([TableCellAlign.of('right')])],
      },
    })

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null],
      ['center', null],
    ])
  })
})

describe('setTableColumnAlign', () => {
  it('aligns the column at the caret', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(plainTable(n))

    editor.commands.setTableColumnAlign('center')

    expect(getCellAligns(fixture.doc)).toEqual([
      ['center', null],
      ['center', null],
    ])
    expect(docToMarkdown(fixture.doc)).toBe('| a | b |\n| :-: | --- |\n| 1 | 2 |\n')
  })

  it('aligns every column a cell selection touches', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(plainTable(n))

    const [headerA, headerB] = getCellPositions(fixture.doc)
    fixture.wg.dispatch({ selection: CellSelection.create(fixture.doc, headerA, headerB)! })
    editor.commands.setTableColumnAlign('right')

    expect(getCellAligns(fixture.doc)).toEqual([
      ['right', 'right'],
      ['right', 'right'],
    ])
  })

  it('clears alignment with null', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(alignedTable(n))

    editor.commands.setTableColumnAlign(null)

    expect(getCellAligns(fixture.doc)).toEqual([
      [null, null],
      [null, null],
    ])
    expect(docToMarkdown(fixture.doc)).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |\n')
  })

  it('cannot exec outside a table', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>outside')))

    expect(editor.commands.setTableColumnAlign.canExec('left')).toBe(false)
  })

  it('undoes the alignment and its sync in one step', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(plainTable(n))

    editor.commands.setTableColumnAlign('center')
    editor.commands.undo()

    expect(getCellAligns(fixture.doc)).toEqual([
      [null, null],
      [null, null],
    ])
  })
})

describe('getTableColumnAlign', () => {
  it('reads the alignment of the caret column', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(alignedTable(n))

    expect(getTableColumnAlign(editor.state)).toBe('center')
  })

  it('returns undefined for an unaligned column', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(plainTable(n))

    expect(getTableColumnAlign(editor.state)).toBeUndefined()
  })

  it('returns undefined outside a table', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>outside')))

    expect(getTableColumnAlign(editor.state)).toBeUndefined()
  })
})
