import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Leaf, type Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { setupFixture } from '../testing/index.ts'

import { getNodeName } from './doc-json.ts'
import { isNodeOfType, type NodeName } from './node-names.ts'
import { Cell, HeaderCell, List, Paragraph, Table } from './schema.ts'

describe('table', () => {
  it('deletes the whole selected table when Backspace', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(
      n.paragraph('before'),
      n.table(
        n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
        n.tableRow(n.tableCell('1'), n.tableCell('2')),
      ),
    )
    fixture.set(doc)

    const tablePos = getTablePos(fixture.doc)
    const table = fixture.doc.nodeAt(tablePos)
    if (table == null) throw new Error('missing table')
    fixture.view.dispatch({ selection: GardSelection.node(tablePos, table) })

    fixture.view.focus()
    expect(hasTable(fixture.doc)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(hasTable(fixture.doc)).toBe(false)
  })

  it('clears only the selected cells when Backspace over a partial cell selection', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    const doc = n.doc(
      n.paragraph('before'),
      n.table(
        n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
        n.tableRow(n.tableCell('1'), n.tableCell('2')),
      ),
    )
    fixture.set(doc)

    const [headerA, headerB] = getCellHitPositions(fixture.doc)
    editor.commands.selectTableRow({ anchor: headerA, head: headerB })

    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')

    expect(hasTable(fixture.doc)).toBe(true)
    expect(getCellTexts(fixture.doc)).toEqual(['', '', '1', '2'])
  })

  it('deletes the whole table when Backspace over a full cell selection', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    const doc = n.doc(
      n.paragraph('before'),
      n.table(
        n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
        n.tableRow(n.tableCell('1'), n.tableCell('2')),
      ),
    )
    fixture.set(doc)

    const [headerA] = getCellHitPositions(fixture.doc)
    editor.commands.selectTable({ pos: headerA })

    fixture.view.focus()
    expect(hasTable(fixture.doc)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(hasTable(fixture.doc)).toBe(false)
  })
})

describe('Tab and Shift-Tab in a table', () => {
  function setupCaretInCell(index: number) {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
          n.tableRow(n.tableCell('1'), n.tableCell('2')),
        ),
      ),
    )
    const pos = getCellHitPositions(fixture.doc)[index]
    fixture.view.dispatch({ selection: GardSelection.cursor(pos) })
    fixture.view.focus()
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
            n.tableRow(n.tableHeaderCell('<a>a'), n.tableHeaderCell('b')),
            n.tableRow(n.tableCell('1'), n.tableCell('2')),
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
          n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
          n.tableRow(n.tableCell('1'), n.tableCell('2')),
        ),
      ),
    )
    fixture.view.focus()
    return fixture
  }

  function selectFirstDataColumn(fixture: ReturnType<typeof setupFixture>) {
    fixture.editor.commands.selectTableColumn({ head: getFirstDataCellPos(fixture.doc) })
  }

  function selectFirstDataRow(fixture: ReturnType<typeof setupFixture>) {
    fixture.editor.commands.selectTableRow({ head: getFirstDataCellPos(fixture.doc) })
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
    const { schema } = fixture

    for (const cell of [Cell, HeaderCell]) {
      expect(schema.canContain(cell.type, List)).toBe(false)
      expect(schema.canContain(cell.type, Table.type)).toBe(false)
      expect(schema.canContain(cell.type, Paragraph.type)).toBe(false)
      expect(schema.canContain(cell.type, Leaf.Text)).toBe(true)
    }
  })

  it('block-creating commands add nothing inside a cell', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(cellCaretTable(n))
    fixture.view.focus()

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

    expect(cellChildTypeNames(fixture.doc)).toEqual(['text'])
    expect(maxCellChildCount(fixture.doc)).toBe(1)
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', '', '2'])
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
    expect(commands.insertTable.canExec({ row: 2, col: 2, header: true })).toBe(true)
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

  it('Enter does not split a cell', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
          n.tableRow(n.tableCell('x<a>y'), n.tableCell('2')),
        ),
      ),
    )
    fixture.view.focus()

    await userEvent.keyboard('{Enter}')
    expect(maxCellChildCount(fixture.doc)).toBe(1)
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', 'xy', '2'])
  })
})

/**
 * A header row plus a data row whose first cell holds the caret.
 */
function cellCaretTable(n: ReturnType<typeof setupFixture>['n']): Plot.Doc {
  return n.doc(
    n.table(
      n.tableRow(n.tableHeaderCell('a'), n.tableHeaderCell('b')),
      n.tableRow(n.tableCell('<a>'), n.tableCell('2')),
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

function isCell(node: Plot): boolean {
  return isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')
}

function cellChildTypeNames(doc: Plot.Doc): string[] {
  const names = new Set<string>()
  doc.iterate((node) => {
    if (node.isPlot && isCell(node)) {
      for (const child of node.content) names.add(getNodeName(child) ?? '')
      return false
    }
    return true
  })
  return [...names].sort()
}

function maxCellChildCount(doc: Plot.Doc): number {
  let max = 0
  doc.iterate((node) => {
    if (node.isPlot && isCell(node)) {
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
    if (node.isPlot && isCell(node)) {
      texts.push(node.textContent())
      return false
    }
    return true
  })
  return texts
}

function getCellHitPositions(doc: Plot.Doc): number[] {
  const positions: number[] = []
  doc.iterate((node, pos) => {
    if (node.isPlot && isCell(node)) {
      positions.push(pos + 1)
      return false
    }
    return true
  })
  return positions
}

function hasTable(doc: Plot.Doc): boolean {
  return getTablePos(doc) > -1
}

function getTablePos(doc: Plot.Doc): number {
  let tablePos = -1
  doc.iterate((node, pos) => {
    if (isNodeOfType(node, 'table')) tablePos = pos
  })
  return tablePos
}

function getFirstDataCellPos(doc: Plot.Doc): number {
  let cellPos = -1
  doc.iterate((node, pos) => {
    if (cellPos > -1) return false
    if (isNodeOfType(node, 'tableCell')) {
      cellPos = pos
      return false
    }
    return true
  })
  return cellPos
}
