import { expect, it } from 'vitest'
import { GardSelection, GardState } from 'wordgard/state'
import { addRow, CellSelection } from 'wordgard/table'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import { CellAlign, schema } from './schema.ts'
import { deleteTable, selectedTable, setTableColumnAlign, tableEditing } from './table.ts'

function setupTable() {
  return GardState.create({
    config: [schema, tableEditing],
    doc: markdownToDoc('| A | B |\n| --- | --- |\n| x | y |'),
    selection: GardSelection.cursor(4),
  })
}

it('applies column alignment to inserted rows', () => {
  const state = setupTable()
  const align = setTableColumnAlign({ state }, 'right')
  if (!align) throw new Error('Cannot align')
  const aligned = state.update(align).state
  const insert = addRow({ state: aligned }, 'after')
  if (!insert) throw new Error('Cannot add row')
  const next = aligned.update(insert).state
  const selected = selectedTable(next)
  if (!selected) throw new Error('Missing table')
  const { map } = selected
  expect(map.height).toBe(3)
  for (let row = 0; row < map.height; row++) {
    const pos = map.cellAt(0, row)
    if (pos == null) throw new Error('Missing cell')
    expect(map.getCell(pos).mark(CellAlign)).toBe('right')
  }
  expect(docToMarkdown(next.doc)).toContain('--:')
})

it('deletes a selected table and leaves a usable paragraph', () => {
  const state = setupTable()
  const map = selectedTable(state)?.map
  const end = map?.cellAt(1, 1)
  if (end == null) throw new Error('Missing last cell')
  const selection = CellSelection.create(state.doc, 2, end)
  if (!selection) throw new Error('Missing cell selection')
  const selected = state.update({ selection }).state
  const spec = deleteTable({ state: selected }, null)
  if (!spec) throw new Error('Cannot delete table')
  const next = selected.update(spec).state
  expect(next.doc.content[0].isPlot).toBe(true)
  expect(next.doc.content[0].type.name).toBe('Paragraph')
})
