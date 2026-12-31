import type { Command } from 'wordgard/command'
import type { Node, Plot } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'
import { CellSelection, TableMap, addRow, deleteColumn, deleteRow } from 'wordgard/table'

import { BlockHeaderCell, BlockCell, CellAlign, Paragraph, Table, TableRow } from './schema.ts'
import { selectedTable } from './table.ts'

export { CellSelection, TableMap, deleteColumn as deleteTableColumn, deleteRow as deleteTableRow }

export type TableAxis = 'row' | 'column'

export function tableAtCell(doc: Plot.Doc, pos: number) {
  const resolved = doc.resolve(pos)
  if (resolved.depth < 2) return
  const table = resolved.parentAt(resolved.depth - 1)
  if (table.type !== Table.type) return
  const map = TableMap.get(table.node, table.start)
  const rect = map.cellRect(pos, false)
  if (rect) return { map, rect, table }
}

function selectAxis(axis: TableAxis | 'table'): Command.Pure<number> {
  return ({ state }, pos) => {
    const target = tableAtCell(state.doc, pos)
    if (!target) return false
    const { map, rect } = target
    const start = map.cellAt(
      axis === 'column' ? rect.startCol : 0,
      axis === 'row' ? rect.startRow : 0,
    )
    const end = map.cellAt(
      axis === 'column' ? rect.startCol : map.width - 1,
      axis === 'row' ? rect.startRow : map.height - 1,
    )
    if (start == null || end == null) return false
    const selection = CellSelection.create(state.doc, start, end)
    return selection ? { selection, userEvent: 'select.table' } : false
  }
}

export const selectTableColumn = selectAxis('column')
export const selectTableRow = selectAxis('row')
export const selectTable = selectAxis('table')

export function getTableColumnAlign(state: GardState) {
  const selected = selectedTable(state)
  if (!selected) return
  const { map, rect } = selected
  const pos = map.cellAt(rect.endCol - 1, 0)
  return pos == null ? undefined : map.getCell(pos).mark(CellAlign)
}

export const deleteCellSelection: Command.Pure = ({ state }) => {
  const selected = selectedTable(state)
  if (!selected || state.readOnly || !(state.selection instanceof CellSelection)) return false
  const { map, rect } = selected
  return {
    changes: map
      .cellsInRect(rect)
      .map((pos) => ({ from: pos + 1, to: map.cellEnd(pos) - 1, insert: [Paragraph.create()] })),
  }
}

function insertColumn(after: boolean): Command.Pure {
  return ({ state }) => {
    const selected = selectedTable(state)
    if (!selected || state.readOnly) return false
    const { map, rect } = selected
    const column = after ? rect.endCol : rect.startCol
    const changes = []
    for (let row = 0; row < map.height; row++) {
      const pos = map.cellAt(rect.startCol, row)
      if (pos == null) return false
      const tag = map.getCell(pos).type === BlockHeaderCell.type ? BlockHeaderCell : BlockCell
      changes.push({
        from: map.cellInsertionPos(column, row),
        insert: [tag.create([Paragraph.create()])],
      })
    }
    return { changes, scrollIntoView: true }
  }
}

export const addTableColumnBefore = insertColumn(false)
export const addTableColumnAfter = insertColumn(true)
export const addTableRowAbove: Command.Pure = (target) => addRow(target, 'before')
export const addTableRowBelow: Command.Pure = (target) => addRow(target, 'after')

function reorder(nodes: readonly Node[], from: number, to: number) {
  const result = nodes.slice()
  result.splice(to, 0, ...result.splice(from, 1))
  return result
}

export const moveTableAxis: Command.Pure<{ axis: TableAxis; to: number }> = (
  { state },
  { axis, to },
) => {
  const selected = selectedTable(state)
  if (!selected || state.readOnly) return false
  const { map, rect, table } = selected
  const row = axis === 'row'
  const from = row ? rect.startRow : rect.startCol
  if (to === from || !Number.isSafeInteger(to) || to < 0 || to >= (row ? map.height : map.width))
    return false
  const rows = row ? reorder(table.content, from, to) : table.content
  const content = rows.map((item, index) => {
    if (!item.isPlot) throw new Error('Expected table row')
    const cells = row ? item.content : reorder(item.content, from, to)
    return TableRow.create(
      cells.map((cell) => {
        if (!cell.isPlot) throw new Error('Expected table cell')
        const type = index === 0 ? BlockHeaderCell : BlockCell
        return cell.type === type.type ? cell : type.withMarks(cell.marks).create(cell.content)
      }),
    )
  })
  const next = Table.create(content)
  const moved = TableMap.get(next, table.start)
  const anchor = moved.cellAt(row ? 0 : to, row ? to : 0)
  const head = moved.cellAt(row ? map.width - 1 : to, row ? to : map.height - 1)
  if (anchor == null || head == null) return false
  return {
    changes: { from: table.before, to: table.after, insert: [next] },
    selection: (context) => {
      return CellSelection.create(context.doc, anchor, head) ?? GardSelection.near(context, anchor)
    },
    scrollIntoView: true,
  }
}

export interface InsertTableOptions {
  row: number
  col: number
  header?: boolean
}

export const insertTable: Command.Pure<InsertTableOptions> = (
  { state },
  { row, col, header = false },
) => {
  if (
    state.readOnly ||
    selectedTable(state) ||
    !Number.isSafeInteger(row) ||
    !Number.isSafeInteger(col) ||
    row < 1 ||
    col < 1
  )
    return false
  const rows = Array.from({ length: row }, (_, index) => {
    const tag = header && index === 0 ? BlockHeaderCell : BlockCell
    return TableRow.create(Array.from({ length: col }, () => tag.create([Paragraph.create()])))
  })
  const table = Table.create(rows)
  const { from, to } = state.selection
  return {
    changes: { from, to, fit: [table] },
    selection: (context, changes) => {
      const start = changes.mapPos(from, -1)
      const end = changes.mapPos(to, 1)
      let cell: number | undefined
      context.doc.iterate(start, end, (node, pos) => {
        if (node.type === Table.type && cell == null) cell = pos + 4
        return node.type !== Table.type
      })
      return cell == null ? GardSelection.near(context, end) : GardSelection.cursor(cell)
    },
    scrollIntoView: true,
  }
}

export const exitTable: Command.Pure = ({ state }) => {
  const selected = selectedTable(state)
  if (!selected || state.readOnly || state.selection instanceof CellSelection) return false
  const from = selected.table.after
  return {
    changes: { from, insert: [Paragraph.create()] },
    selection: GardSelection.cursor(from + 1),
    scrollIntoView: true,
  }
}

export const selectTableCell: Command.Pure<{ anchor: number; head?: number }> = (
  { state },
  { anchor, head },
) => {
  const selection = CellSelection.create(state.doc, anchor, head)
  return selection ? { selection, userEvent: 'select.table' } : false
}
