import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Leaf } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { toggleBlockquote, toggleHeading } from '../wordgard/blocks.ts'
import { setCodeBlock } from '../wordgard/code.ts'
import {
  cycleCheckableList,
  wrapInCircleTask,
  wrapInList,
  wrapInSquareTask,
} from '../wordgard/list.ts'
import {
  BlockCell,
  BlockHeaderCell,
  HorizontalRule,
  ListItem,
  Paragraph,
  Table,
} from '../wordgard/schema.ts'
import { plainTable, setupTable } from '../wordgard/table-fixture.ts'
import {
  addTableColumnBefore,
  addTableColumnAfter,
  addTableRowAbove,
  addTableRowBelow,
  deleteCellSelection,
  deleteTableColumn,
  deleteTableRow,
  insertTable,
  selectTableColumn,
  selectTableRow,
  selectTable,
} from '../wordgard/table-ui.ts'
import { deleteTable, setTableColumnAlign } from '../wordgard/table.ts'

const afterText = 'before\n\n' + plainTable

describe('table', () => {
  it('deletes the whole selected table when Backspace', async () => {
    using fixture = setupTable(afterText, null)
    const table = fixture.table
    if (!table) throw new Error('Missing table')
    fixture.editor.dispatch({ selection: GardSelection.node(fixture.doc.content[0].length, table) })
    await userEvent.keyboard('{Backspace}')
    expect(fixture.table).toBeUndefined()
    expect(fixture.doc.textContent()).toBe('before')
  })
  it('clears only the selected cells when Backspace over a partial cell selection', async () => {
    using fixture = setupTable(afterText, null)
    Command.dispatch(fixture.editor, selectTableRow, fixture.cells[0].pos)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.texts).toEqual(['', '', '1', '2'])
  })
  it('deletes the whole table when Backspace over a full cell selection', async () => {
    using fixture = setupTable(afterText, null)
    Command.dispatch(fixture.editor, selectTable, fixture.cells[0].pos)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.table).toBeUndefined()
    expect(fixture.doc.textContent()).toBe('before')
  })
})

describe('Tab and Shift-Tab in a table', () => {
  const shiftTab = '{Shift>}{Tab}{/Shift}'
  it.each([
    ['Tab selects the next cell', 0, '{Tab}', ['a', 'X', '1', '2']],
    [
      'Tab at the end of a row selects the first cell of the next row',
      1,
      '{Tab}',
      ['a', 'b', 'X', '2'],
    ],
    ['Shift-Tab selects the previous cell', 1, shiftTab, ['X', 'b', '1', '2']],
    [
      'Shift-Tab at the start of a row selects the last cell of the previous row',
      2,
      shiftTab,
      ['a', 'X', '1', '2'],
    ],
  ] as const)('%s', async (_name, index, keys, texts) => {
    using fixture = setupTable(plainTable, index)
    await userEvent.keyboard(keys + 'X')
    expect(fixture.texts).toEqual(texts)
  })
  it('Shift-Tab in the first cell keeps the table inside its list item', async () => {
    using fixture = setupTable('- ' + plainTable.replaceAll('\n', '\n  '), 0)
    const before = fixture.doc
    expect(before.content[0].type).toBe(ListItem)
    await userEvent.keyboard(shiftTab)
    expect(fixture.doc.eq(before)).toBe(true)
  })
})

describe('table commands outside a table', () => {
  const align: Command.Pure = (target) => setTableColumnAlign(target, 'left')
  it.each([
    ['addTableColumnBefore', addTableColumnBefore, selectTableColumn],
    ['addTableColumnAfter', addTableColumnAfter, selectTableColumn],
    ['setTableColumnAlign', align, selectTableColumn],
    ['deleteCellSelection', deleteCellSelection, selectTableColumn],
    ['deleteTableColumn', deleteTableColumn, selectTableColumn],
    ['addTableRowAbove', addTableRowAbove, selectTableRow],
    ['addTableRowBelow', addTableRowBelow, selectTableRow],
    ['deleteTableRow', deleteTableRow, selectTableRow],
    ['deleteTable', deleteTable, selectTableColumn],
  ] as const)('%s', (_name, command, select) => {
    using fixture = setupTable(afterText, null)
    expect(command(fixture.editor, null)).toBe(false)
    expect(Command.dispatch(fixture.editor, select, fixture.cells[2].pos)).toBe(true)
    expect(command(fixture.editor, null)).toBeTruthy()
  })
})

describe('table cell is inline-only', () => {
  const emptyCell = plainTable.replace('1', '')
  it('cell schema forbids block children', () => {
    using fixture = setupTable()
    const { schema } = fixture.editor.state
    for (const cell of [BlockCell, BlockHeaderCell]) {
      expect(schema.canContain(cell.type, ListItem)).toBe(false)
      expect(schema.canContain(cell.type, Table.type)).toBe(false)
      expect(schema.canContain(cell.type, Paragraph.type)).toBe(true)
    }
  })
  it('keeps a single paragraph after inserting multiple paragraphs', () => {
    using fixture = setupTable()
    const from = fixture.cells[2].pos + 1
    fixture.editor.dispatch({
      changes: {
        from,
        to: from + 3,
        insert: [Paragraph.create([Leaf.text('a')]), Paragraph.create([Leaf.text('b')])],
      },
    })
    const cell = fixture.cells[2].node
    expect(cell.content).toHaveLength(1)
    expect(cell.textContent()).toMatch(/a.*b/s)
  })
  it('pastes multiline text into a single cell paragraph', () => {
    using fixture = setupTable(emptyCell)
    fixture.editor.paste('', 'first\n\nsecond')
    expect(fixture.cells[2].node.content).toHaveLength(1)
    expect(fixture.texts).toEqual(['a', 'b', 'first\nsecond', '2'])
  })

  it('block-creating commands add nothing inside a cell', () => {
    using fixture = setupTable(emptyCell)
    const { editor, doc } = fixture
    Command.dispatch(editor, wrapInList, { kind: 'bullet' })
    Command.dispatch(editor, wrapInList, { kind: 'ordered' })
    Command.dispatch(editor, wrapInCircleTask)
    Command.dispatch(editor, wrapInSquareTask)
    Command.dispatch(editor, cycleCheckableList)
    Command.dispatch(editor, toggleBlockquote)
    Command.dispatch(editor, toggleHeading, 1)
    Command.dispatch(editor, setCodeBlock, '')
    Command.dispatch(editor, insertTable, { row: 2, col: 2, header: true })
    expect(fixture.doc.eq(doc)).toBe(true)
  })
  it('keeps block-creating commands enabled outside a cell', () => {
    using fixture = setupTable('hello', null)
    const { editor } = fixture
    expect(wrapInList(editor, { kind: 'bullet' })).toBeTruthy()
    expect(toggleBlockquote(editor, null)).toBeTruthy()
    expect(toggleHeading(editor, 1)).toBeTruthy()
    expect(setCodeBlock(editor, '')).toBeTruthy()
    expect(insertTable(editor, { row: 2, col: 2, header: true })).toBeTruthy()
  })
  it.each([
    ['bullet list', '- '],
    ['horizontal rule', '---'],
  ])('%s input rule is inert inside a cell', async (_name, keys) => {
    using fixture = setupTable(emptyCell)
    await userEvent.keyboard(keys)
    expect(fixture.texts).toEqual(['a', 'b', keys, '2'])
    expect(fixture.cells[2].node.content[0].type).toBe(Paragraph.type)
  })
  it('horizontal rule input rule still fires outside a cell', async () => {
    using fixture = setupTable('', null)
    await userEvent.keyboard('---')
    expect(fixture.doc.content[0].type).toBe(HorizontalRule.type)
  })
  it('Enter does not split a cell into two paragraphs', async () => {
    using fixture = setupTable(plainTable.replace('1', 'xy'), 2, 1)
    await userEvent.keyboard('{Enter}')
    expect(fixture.cells[2].node.content).toHaveLength(1)
    expect(fixture.cells[2].node.textContent()).toBe('xy')
  })
})
