import { writeClipboard } from '@meowdown/vitest/clipboard'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Leaf, type Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { findText } from '../testing/find-text.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { getNodeName } from './doc-json.ts'
import { isNodeOfType, type NodeName } from './node-names.ts'
import { Cell, HeaderCell, List, Paragraph, Table } from './schema.ts'
import { isCellSelection } from './table-utils.ts'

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

describe('deleteTableColumn', () => {
  function setupColumns() {
    const fixture = setupFixture()
    fixture.set(markdownToDoc('| a | b | c |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n'))
    return fixture
  }

  it('selects the next column', async () => {
    using fixture = setupColumns()
    const { editor } = fixture
    editor.commands.selectTableColumn({ anchor: findText(fixture.doc, 'b') })
    expect(editor.commands.deleteTableColumn()).toBe(true)
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(getCellTexts(fixture.doc)).toEqual(['a', '', '1', ''])
  })

  it('puts the caret in the previous column after the last one', async () => {
    using fixture = setupColumns()
    const { editor } = fixture
    editor.commands.selectTableColumn({ anchor: findText(fixture.doc, 'c') })
    expect(editor.commands.deleteTableColumn()).toBe(true)
    expect(isCellSelection(fixture.state.selection)).toBe(false)
    fixture.view.focus()
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'bX', '1', '2'])
  })
})

describe('arrow keys in a table', () => {
  it('ArrowRight at the end of a cell goes to the next cell', async () => {
    using fixture = setupCaretTable('a<a>', 'b')
    await userEvent.keyboard('{ArrowRight}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'Xb', '1', '2'])
  })

  it('ArrowLeft at the start of a cell goes to the previous cell', async () => {
    using fixture = setupCaretTable('a', '<a>b')
    await userEvent.keyboard('{ArrowLeft}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['aX', 'b', '1', '2'])
  })

  it('ArrowDown goes to the cell below', async () => {
    using fixture = setupCaretTable('a', 'b<a>')
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', '1', 'X2'])
  })

  it('ArrowUp goes to the cell above', async () => {
    using fixture = setupCaretTable('a', 'b', '1', '2<a>')
    await userEvent.keyboard('{ArrowUp}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'Xb', '1', '2'])
  })

  it('Shift-ArrowRight at the end of a cell selects both cells', async () => {
    using fixture = setupCaretTable('a<a>', 'b')
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}')
    expect(isCellSelection(fixture.state.selection)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(getCellTexts(fixture.doc)).toEqual(['', '', '1', '2'])
  })

  it('Shift-ArrowDown selects the cell and the cell below', async () => {
    using fixture = setupCaretTable('a<a>', 'b')
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(isCellSelection(fixture.state.selection)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(getCellTexts(fixture.doc)).toEqual(['', 'b', '', '2'])
  })
})

describe('Tab at the edges of a table', () => {
  it('Tab in the last cell changes nothing', async () => {
    using fixture = setupCaretTable('a', 'b', '1', '2<a>')
    await userEvent.keyboard('{Tab}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', '1', '2X'])
  })
})

describe('copy and paste of cells', () => {
  it('pastes a copied row over another row', async () => {
    using fixture = setupCaretTable('a<a>', 'b')
    const { commands } = fixture.editor
    commands.selectTableRow()
    await userEvent.copy()
    commands.selectText(getCellHitPositions(fixture.doc)[2])
    await userEvent.paste()
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', 'a', 'b'])
  })

  it('pastes a copied row as a table below an empty paragraph', async () => {
    using fixture = setupCaretTable('a<a>', 'b')
    const { commands } = fixture.editor
    commands.selectTableRow()
    await userEvent.copy()
    fixture.set(fixture.n.doc(fixture.n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.paste()
    expect(docToMarkdown(fixture.doc)).toBe('\n| a | b |\n| --- | --- |\n')
  })

  it('adds the columns that a wider paste needs', async () => {
    using fixture = setupCaretTable('a<a>', 'b')
    const { commands } = fixture.editor
    commands.selectTableRow()
    await userEvent.copy()
    commands.selectText(getCellHitPositions(fixture.doc)[3])
    await userEvent.paste()
    expect(docToMarkdown(fixture.doc)).toBe('| a | b |  |\n| --- | --- | --- |\n| 1 | a | b |\n')
  })
})

describe('Backspace and Delete near a table', () => {
  function setupAround(before: string, after: string) {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.paragraph(before), n.table(n.tableRow(n.tableHeaderCell('a'))), n.paragraph(after)),
    )
    fixture.view.focus()
    return fixture
  }

  it('Backspace after a table selects the table, then deletes it', async () => {
    using fixture = setupAround('before', '<a>after')
    await userEvent.keyboard('{Backspace}')
    expect(hasTable(fixture.doc)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('before\n\nafter\n')
  })

  it('Delete before a table selects the table, then deletes it', async () => {
    using fixture = setupAround('before<a>', 'after')
    await userEvent.keyboard('{Delete}')
    expect(hasTable(fixture.doc)).toBe(true)
    await userEvent.keyboard('{Delete}')
    expect(docToMarkdown(fixture.doc)).toBe('before\n\nafter\n')
  })

  it('Backspace in an empty cell changes nothing', async () => {
    using fixture = setupCaretTable('a', 'b', '<a>', '2')
    await userEvent.keyboard('{Backspace}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', 'X', '2'])
  })

  it('Delete in an empty cell changes nothing', async () => {
    using fixture = setupCaretTable('a', 'b', '<a>', '2')
    await userEvent.keyboard('{Delete}')
    await userEvent.keyboard('X')
    expect(getCellTexts(fixture.doc)).toEqual(['a', 'b', 'X', '2'])
  })
})

describe('a selection that crosses the edge of a table', () => {
  const MARKDOWN = [
    'top\n',
    '| a1 | b1 | c1 |',
    '| --- | --- | --- |',
    '| a2 | b2 | c2 |',
    '| a3 | b3 | c3 |\n',
    'end',
  ].join('\n')

  function setupMarkdown() {
    const fixture = setupFixture()
    fixture.set(markdownToDoc(MARKDOWN))
    fixture.view.focus()
    return fixture
  }

  function getMarkdown(fixture: Fixture): string {
    return docToMarkdown(fixture.doc)
  }

  /**
   * Drag the mouse from a character of one block to a character of another one.
   */
  async function drag(fixture: Fixture, start: [string, number], end: [string, number]) {
    const root = page.locate('.ProseMirror')
    const [source, target] = [start, end].map(([text, offset]) => {
      const block = root.getByText(text, { exact: true })
      const box = block.element().getBoundingClientRect()
      const coords = fixture.view.coordsAtPos(findText(fixture.doc, text) + offset)
      const position = { x: coords.left - box.left, y: (coords.top + coords.bottom) / 2 - box.top }
      return { block, position }
    })
    await userEvent.dragAndDrop(source.block, target.block, {
      sourcePosition: source.position,
      targetPosition: target.position,
      steps: 8,
    })
  }

  it('Backspace after a drag into the table clears only the covered cells', async () => {
    using fixture = setupMarkdown()
    await drag(fixture, ['top', 0], ['b2', 1])
    await userEvent.keyboard('{Backspace}')
    expect(getMarkdown(fixture)).toBe(
      '|  |  |  |\n| --- | --- | --- |\n|  | 2 | c2 |\n| a3 | b3 | c3 |\n\nend\n',
    )
  })

  it.each([
    ['{Backspace}', 't2'],
    ['X', 'tX2'],
    ['{ControlOrMeta>}x{/ControlOrMeta}', 't2'],
    ['{Enter}', 't\n\n2'],
  ])('%s after a drag into the table keeps the rows and columns', async (keys, first) => {
    using fixture = setupMarkdown()
    await drag(fixture, ['top', 1], ['b2', 1])
    await userEvent.keyboard(keys)
    expect(getMarkdown(fixture)).toBe(
      `${first}\n\n|  |  |  |\n| --- | --- | --- |\n|  |  | c2 |\n| a3 | b3 | c3 |\n\nend\n`,
    )
  })

  it('a paste after a drag into the table keeps the rows and columns', async () => {
    await writeClipboard({ 'text/plain': 'zz' })
    using fixture = setupMarkdown()
    await drag(fixture, ['top', 1], ['b2', 1])
    await userEvent.paste()
    await userEvent.keyboard('X')
    expect(getMarkdown(fixture)).toBe(
      'tzzX2\n\n|  |  |  |\n| --- | --- | --- |\n|  |  | c2 |\n| a3 | b3 | c3 |\n\nend\n',
    )
  })

  it.each(['{Backspace}', '{ControlOrMeta>}x{/ControlOrMeta}'])(
    '%s after a drag out of the table clears the cells on the way',
    async (keys) => {
      using fixture = setupMarkdown()
      await drag(fixture, ['b2', 1], ['end', 2])
      expect(isCellSelection(fixture.state.selection)).toBe(true)
      await userEvent.keyboard(keys)
      expect(getMarkdown(fixture)).toBe(
        'top\n\n| a1 | b1 | c1 |\n| --- | --- | --- |\n|  |  | c2 |\n|  |  | c3 |\n\nend\n',
      )
    },
  )

  it('Backspace after an upward drag into the table joins the text to the cell', async () => {
    using fixture = setupMarkdown()
    await drag(fixture, ['end', 2], ['b2', 1])
    await userEvent.keyboard('{Backspace}X')
    expect(getMarkdown(fixture)).toBe(
      'top\n\n| a1 | b1 | c1 |\n| --- | --- | --- |\n| a2 | bXd |  |\n|  |  |  |\n',
    )
  })

  it('one undo restores the cells', async () => {
    using fixture = setupMarkdown()
    const before = getMarkdown(fixture)
    await drag(fixture, ['top', 1], ['b2', 1])
    await userEvent.keyboard('X')
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    expect(getMarkdown(fixture)).toBe(before)
  })

  it.each([
    ['ArrowLeft', 'a1', 0],
    ['ArrowRight', 'c3', 2],
    ['ArrowRight', 'top', 3],
  ])('Shift-%s at the edge next to %s keeps the caret', async (key, text, offset) => {
    using fixture = setupMarkdown()
    const position = findText(fixture.doc, text) + offset
    fixture.view.dispatch({ selection: GardSelection.cursor(position) })
    await userEvent.keyboard(`{Shift>}{${key}}{${key}}{/Shift}`)
    const { anchor, head } = fixture.state.selection
    expect([anchor, head]).toEqual([position, position])
  })

  it('Shift-ArrowDown out of the last row selects text up to the next block', async () => {
    using fixture = setupMarkdown()
    fixture.view.dispatch({ selection: GardSelection.cursor(findText(fixture.doc, 'c3') + 2) })
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}{Backspace}')
    expect(getMarkdown(fixture)).toBe(MARKDOWN.replace(/\n\nend$/, '\n'))
  })
})

/**
 * A focused 2x2 table. One of the texts holds the caret.
 */
function setupCaretTable(a: string, b: string, c = '1', d = '2') {
  const fixture = setupFixture()
  const { n } = fixture
  fixture.set(
    n.doc(
      n.table(
        n.tableRow(n.tableHeaderCell(a), n.tableHeaderCell(b)),
        n.tableRow(n.tableCell(c), n.tableCell(d)),
      ),
    ),
  )
  fixture.view.focus()
  return fixture
}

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
