import { expect, it } from 'vitest'
import { GardState } from 'wordgard/state'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import { schema } from './schema.ts'
import {
  insertTable,
  exitTable,
  moveTableAxis,
  selectTableRow,
  selectTableColumn,
  deleteCellSelection,
} from './table-ui.ts'
import { tableEditing, selectedTable } from './table.ts'

function setupTable() {
  return GardState.create({
    config: [schema, tableEditing],
    selection: { anchor: 4 },
    doc: markdownToDoc('| A | B |\n| :-: | --: |\n| a | b |\n| c | d |'),
  })
}

it('moves a column with its alignment and keeps the column selected', () => {
  let state = setupTable()
  const selection = selectTableColumn({ state }, 2)
  if (!selection) throw new Error('Cannot select column')
  state = state.update(selection).state
  const move = moveTableAxis({ state }, { axis: 'column', to: 1 })
  if (!move) throw new Error('Cannot move column')
  state = state.update(move).state
  expect(docToMarkdown(state.doc)).toBe('| B | A |\n| --: | :-: |\n| b | a |\n| d | c |\n')
  expect(selectedTable(state)?.rect.startCol).toBe(1)
  const clear = deleteCellSelection({ state }, null)
  if (!clear) throw new Error('Cannot clear column')
  expect(docToMarkdown(state.update(clear).state.doc)).toBe(
    '| B |  |\n| --: | :-: |\n| b |  |\n| d |  |\n',
  )
})

it('moves a body row to the top and preserves header semantics', () => {
  let state = setupTable()
  const pos = selectedTable(state)?.map.cellAt(0, 2)
  if (pos == null) throw new Error('Missing cell')
  const selection = selectTableRow({ state }, pos)
  if (!selection) throw new Error('Cannot select row')
  state = state.update(selection).state
  const move = moveTableAxis({ state }, { axis: 'row', to: 0 })
  if (!move) throw new Error('Cannot move row')
  state = state.update(move).state
  expect(docToMarkdown(state.doc)).toBe('| c | d |\n| :-: | --: |\n| A | B |\n| a | b |\n')
  expect(selectedTable(state)?.rect.startRow).toBe(0)
})

it('inserts a table, selects its first cell and exits into a new paragraph', () => {
  let state = GardState.create({ config: [schema, tableEditing], doc: markdownToDoc('') })
  const insert = insertTable({ state }, { row: 2, col: 3, header: true })
  if (!insert) throw new Error('Cannot insert table')
  state = state.update(insert).state
  expect(selectedTable(state)?.map.width).toBe(3)
  expect(selectedTable(state)?.map.height).toBe(2)
  expect(state.selection.head).toBe(4)
  const exit = exitTable({ state }, null)
  if (!exit) throw new Error('Cannot exit table')
  state = state.update(exit).state
  expect(selectedTable(state)).toBeUndefined()
  expect(state.selection.head).toBe(state.doc.length - 1)
})
