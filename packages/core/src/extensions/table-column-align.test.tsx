import { describe, expect, it } from 'vitest'
import type { Plot } from 'wordgard/doc'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupFixture } from '../testing/index.ts'

import { isNodeOfType } from './node-names.ts'
import { CellAlign } from './schema.ts'
import { getTableColumnAlign, type TableColumnAlign } from './table-column-align.ts'

type Builders = ReturnType<typeof setupFixture>['n']

/**
 * An unaligned table with the caret in the first data cell.
 */
function plainTable(n: Builders): Plot.Doc {
  return n.doc(
    n.table(
      n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
      n.tableRow(n.tableCell('<a>1'), n.tableCell('2')),
    ),
  )
}

/**
 * A table whose first column is centered, with the caret in the first data cell.
 */
function alignedTable(n: Builders): Plot.Doc {
  return n.doc(
    n.table(
      n.tableRow(n.tableHeaderCell({ align: 'center' }, 'a'), n.tableHeaderCell('b')),
      n.tableRow(n.tableCell({ align: 'center' }, '<a>1'), n.tableCell('2')),
    ),
  )
}

function getCellAligns(doc: Plot.Doc): Array<Array<TableColumnAlign | null>> {
  const rows: Array<Array<TableColumnAlign | null>> = []
  doc.iterate((node) => {
    if (!node.isPlot || !isNodeOfType(node, 'tableRow')) return true
    rows.push(node.content.map((cell) => cell.mark(CellAlign) ?? null))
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

function getCellHitPositions(doc: Plot.Doc): number[] {
  const positions: number[] = []
  doc.iterate((node, pos) => {
    if (isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) {
      positions.push(pos + 1)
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
    const { n } = fixture
    fixture.set(alignedTable(n))

    const cellPos = getFirstDataCellPos(fixture.view.state.doc)
    fixture.view.dispatch({ changes: { from: cellPos, add: CellAlign.of('right') } })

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

    const [headerA, headerB] = getCellHitPositions(fixture.doc)
    editor.commands.selectTableRow({ anchor: headerA, head: headerB })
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
