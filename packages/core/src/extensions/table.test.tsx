import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import type { Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'
import { CellSelection } from 'wordgard/table'

import { Cell, getPlotText, HeaderCell, MeowdownList, Table } from '../schema/index.ts'
import { setupFixture } from '../testing/index.ts'

import { isNodeOfType, type NodeName } from './node-names.ts'

describe('table', () => {
  it('deletes the whole selected table when Backspace', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    const doc = n.doc(
      n.paragraph('before'),
      n.table(
        n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
        n.tableRow(n.tableCell(n.paragraph('1')), n.tableCell(n.paragraph('2'))),
      ),
    )
    fixture.set(doc)

    const tablePos = getTablePos(fixture.doc)
    const selection = GardSelection.node(tablePos, view.state.doc.resolve(tablePos).nodeAfter!)
    view.dispatch({ selection })

    view.focus()
    expect(hasTable(fixture.doc)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(hasTable(fixture.doc)).toBe(false)
  })

  it('clears only the selected cells when Backspace over a partial cell selection', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    const doc = n.doc(
      n.paragraph('before'),
      n.table(
        n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
        n.tableRow(n.tableCell(n.paragraph('1')), n.tableCell(n.paragraph('2'))),
      ),
    )
    fixture.set(doc)

    const [headerA, headerB] = getCellPositions(fixture.doc)
    view.dispatch({ selection: CellSelection.create(fixture.doc, headerA, headerB)! })

    view.focus()
    await userEvent.keyboard('{Backspace}')

    expect(hasTable(fixture.doc)).toBe(true)
    expect(getCellTexts(fixture.doc)).toEqual(['', '', '1', '2'])
  })

  it('deletes the whole table when Backspace over a full cell selection', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    const doc = n.doc(
      n.paragraph('before'),
      n.table(
        n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
        n.tableRow(n.tableCell(n.paragraph('1')), n.tableCell(n.paragraph('2'))),
      ),
    )
    fixture.set(doc)

    const cells = getCellPositions(fixture.doc)
    view.dispatch({
      selection: CellSelection.create(fixture.doc, cells[0], cells[cells.length - 1])!,
    })

    view.focus()
    expect(hasTable(fixture.doc)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(hasTable(fixture.doc)).toBe(false)
  })
})

describe('Tab and Shift-Tab in a table', () => {
  function setupCaretInCell(index: number) {
    const fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
          n.tableRow(n.tableCell(n.paragraph('1')), n.tableCell(n.paragraph('2'))),
        ),
      ),
    )
    const pos = getCellHitPositions(fixture.doc)[index]
    view.dispatch({ selection: (cx) => GardSelection.near(cx, pos) })
    view.focus()
    return fixture
  }

  it('Tab selects the next cell', async () => {
    using fixture = setupCaretInCell(0)
    await userEvent.keyboard('{Tab}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'X', '1', '2'])
  })

  it('Tab at the end of a row selects the first cell of the next row', async () => {
    using fixture = setupCaretInCell(1)
    await userEvent.keyboard('{Tab}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', 'X', '2'])
  })

  it('Shift-Tab selects the previous cell', async () => {
    using fixture = setupCaretInCell(1)
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['X', 'b', '1', '2'])
  })

  it('Shift-Tab at the start of a row selects the last cell of the previous row', async () => {
    using fixture = setupCaretInCell(2)
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'X', '1', '2'])
  })
})

describe('Shift-Tab in a table inside a list item', () => {
  function setupCaretInFirstCell() {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet' },
          n.table(
            n.tableRow(n.tableHeaderCell(n.paragraph('<a>a')), n.tableHeaderCell(n.paragraph('b'))),
            n.tableRow(n.tableCell(n.paragraph('1')), n.tableCell(n.paragraph('2'))),
          ),
        ),
      ),
    )
    fixture.view.focus()
    return fixture
  }

  it('Shift-Tab in the first cell keeps the table inside its list item', async () => {
    using fixture = setupCaretInFirstCell()
    const before = fixture.doc
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
    expect(fixture.doc.eq(before)).toBe(true)
  })
})

describe('table commands outside a table', () => {
  // Each command is unavailable with the caret outside a table and available
  // once a column or row of the table is selected.
  function setupCaretOutsideTable() {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.paragraph('<a>before'),
        n.table(
          n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
          n.tableRow(n.tableCell(n.paragraph('1')), n.tableCell(n.paragraph('2'))),
        ),
      ),
    )
    fixture.view.focus()
    return fixture
  }

  function selectFirstDataColumn(fixture: ReturnType<typeof setupFixture>) {
    const cells = getCellPositions(fixture.doc)
    fixture.wg.dispatch({ selection: CellSelection.create(fixture.doc, cells[0], cells[2])! })
  }

  function selectFirstDataRow(fixture: ReturnType<typeof setupFixture>) {
    const cells = getCellPositions(fixture.doc)
    fixture.wg.dispatch({ selection: CellSelection.create(fixture.doc, cells[2], cells[3])! })
  }

  it('addTableColumnBefore', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.addTableColumnBefore.canExec()).toBe(false)
    selectFirstDataColumn(fixture)
    expect(commands.addTableColumnBefore.canExec()).toBe(true)
  })

  it('addTableColumnAfter', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.addTableColumnAfter.canExec()).toBe(false)
    selectFirstDataColumn(fixture)
    expect(commands.addTableColumnAfter.canExec()).toBe(true)
  })

  it('setTableColumnAlign', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.setTableColumnAlign.canExec('left')).toBe(false)
    selectFirstDataColumn(fixture)
    expect(commands.setTableColumnAlign.canExec('left')).toBe(true)
  })

  it('deleteCellSelection', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.deleteCellSelection.canExec()).toBe(false)
    selectFirstDataColumn(fixture)
    expect(commands.deleteCellSelection.canExec()).toBe(true)
  })

  it('deleteTableColumn', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.deleteTableColumn.canExec()).toBe(false)
    selectFirstDataColumn(fixture)
    expect(commands.deleteTableColumn.canExec()).toBe(true)
  })

  it('addTableRowAbove', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.addTableRowAbove.canExec()).toBe(false)
    selectFirstDataRow(fixture)
    expect(commands.addTableRowAbove.canExec()).toBe(true)
  })

  it('addTableRowBelow', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.addTableRowBelow.canExec()).toBe(false)
    selectFirstDataRow(fixture)
    expect(commands.addTableRowBelow.canExec()).toBe(true)
  })

  it('deleteTableRow', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.deleteTableRow.canExec()).toBe(false)
    selectFirstDataRow(fixture)
    expect(commands.deleteTableRow.canExec()).toBe(true)
  })

  it('deleteTable', () => {
    using fixture = setupCaretOutsideTable()
    const { commands } = fixture.editor
    expect(commands.deleteTable.canExec()).toBe(false)
    selectFirstDataColumn(fixture)
    expect(commands.deleteTable.canExec()).toBe(true)
  })
})

describe('table cell is inline-only', () => {
  it('cell schema forbids block children', () => {
    using fixture = setupFixture()
    const { editor } = fixture
    expect(editor.schema.canContain(Cell.type, MeowdownList)).toBe(false)
    expect(editor.schema.canContain(HeaderCell.type, MeowdownList)).toBe(false)
    expect(editor.schema.canContain(Cell.type, Table.type)).toBe(false)
  })

  it('block-creating commands add nothing inside a cell', () => {
    using fixture = setupFixture()
    const { editor, n, view } = fixture
    fixture.set(cellCaretTable(n))
    view.focus()

    // setBlockType/wrapIn commands gate on the schema, while flat-list's
    // wrapInList optimistically reports canExec but guards the actual wrap with
    // findWrapping. Either way, executing each must not nest a block in the cell.
    const commands = editor.commands
    commands.wrapInList({ kind: 'bullet' })
    commands.wrapInList({ kind: 'ordered' })
    commands.wrapInCircleTask()
    commands.wrapInSquareTask()
    commands.cycleCheckableList()
    commands.setBlockquote()
    commands.setHeading({ level: 1 })
    commands.setCodeBlock()

    expect(cellChildTypeNames(fixture.doc)).toEqual(['Text'])
    expect(maxCellChildCount(fixture.doc)).toBe(1)
  })

  it('keeps block-creating commands enabled outside a cell', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>hello')))
    fixture.view.focus()

    const commands = editor.commands
    expect(commands.wrapInList.canExec({ kind: 'bullet' })).toBe(true)
    expect(commands.setBlockquote.canExec()).toBe(true)
    expect(commands.setHeading.canExec({ level: 1 })).toBe(true)
    expect(commands.setCodeBlock.canExec()).toBe(true)
    expect(commands.insertTable.canExec({ row: 2, column: 2, header: true })).toBe(true)
  })

  it('bullet list input rule is inert inside a cell', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(cellCaretTable(n))
    fixture.view.focus()

    await userEvent.keyboard('- ')
    expect(hasNodeType(fixture.doc, 'list')).toBe(false)
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', '- ', '2'])
  })

  it('horizontal rule input rule is inert inside a cell', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(cellCaretTable(n))
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(hasNodeType(fixture.doc, 'horizontalRule')).toBe(false)
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', '---', '2'])
  })

  it('horizontal rule input rule still fires outside a cell', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(hasNodeType(fixture.doc, 'horizontalRule')).toBe(true)
  })

  it('Enter does not split a cell into two paragraphs', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
          n.tableRow(n.tableCell(n.paragraph('x<a>y')), n.tableCell(n.paragraph('2'))),
        ),
      ),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}')
    expect(maxCellChildCount(fixture.doc)).toBe(1)
  })
})

/**
 * A header row plus a data row whose first cell holds the caret.
 */
function cellCaretTable(n: ReturnType<typeof setupFixture>['n']): Plot.Doc {
  return n.doc(
    n.table(
      n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
      n.tableRow(n.tableCell(n.paragraph('<a>')), n.tableCell(n.paragraph('2'))),
    ),
  )
}

function hasNodeType(doc: Plot.Doc, name: NodeName): boolean {
  return countNodeType(doc, name) > 0
}

function countNodeType(doc: Plot.Doc, name: NodeName): number {
  let count = 0
  doc.iterate((node) => {
    if (isNodeOfType(node, name)) count++
    return true
  })
  return count
}

function cellChildTypeNames(doc: Plot.Doc): string[] {
  const names = new Set<string>()
  doc.iterate((node) => {
    if ((isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) && node.isPlot) {
      for (const child of node.content) {
        names.add(child.type.name)
      }
      return false
    }
    return true
  })
  return [...names].sort()
}

function maxCellChildCount(doc: Plot.Doc): number {
  let max = 0
  doc.iterate((node) => {
    if ((isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) && node.isPlot) {
      max = Math.max(max, node.content.length)
      return false
    }
    return true
  })
  return max
}

function getCellTexts(doc: Plot.Doc): string[] {
  const texts: string[] = []
  doc.iterate((node) => {
    if ((isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) && node.isPlot) {
      texts.push(getPlotText(node))
      return false
    }
    return true
  })
  return texts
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

function getCellHitPositions(doc: Plot.Doc): number[] {
  return getCellPositions(doc).map((pos) => pos + 1)
}

function hasTable(doc: Plot.Doc): boolean {
  return getTablePos(doc) > -1
}

function getTablePos(doc: Plot.Doc): number {
  let tablePos = -1
  let offset = 0
  for (const node of doc.content) {
    if (isNodeOfType(node, 'table')) {
      tablePos = offset
      break
    }
    offset += node.length
  }
  return tablePos
}
