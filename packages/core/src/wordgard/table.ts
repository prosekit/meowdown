import type { Command } from 'wordgard/command'
import { Leaf, Node, type ChangeSet, type Pos } from 'wordgard/doc'
import { KeyBinding, Wordgard } from 'wordgard/editor'
import { Correction, GardSelection, type GardState } from 'wordgard/state'
import { CellSelection, TableMap, tables } from 'wordgard/table'

import { BlockCell, BlockHeaderCell, CellAlign, Paragraph, Table } from './schema.ts'

export type TableColumnAlign = 'left' | 'center' | 'right'

export function selectedTable(state: GardState) {
  const { selection, doc } = state
  const pos = doc.resolve(
    selection instanceof CellSelection ? selection.headCell + 1 : selection.head,
  )
  for (let depth = pos.depth; depth >= 2; depth--) {
    const cell = pos.parentAt(depth)
    if (cell.type !== BlockCell.type && cell.type !== BlockHeaderCell.type) continue
    const table = pos.parentAt(depth - 2)
    if (table.type !== Table.type) return
    const map = TableMap.get(table.node, table.start)
    const rect =
      selection instanceof CellSelection
        ? map.rectBetween(selection.anchorCell, selection.headCell)
        : map.cellRect(cell.before)
    return { table, map, rect, cell }
  }
}

export function isSelectionInTableCell(state: GardState) {
  return !!selectedTable(state)
}

function navigateCell(direction: 1 | -1): Command.Pure {
  return ({ state }) => {
    const selected = selectedTable(state)
    if (!selected) return false
    const { map, cell } = selected
    const { startCol, startRow } = map.cellRect(cell.before)
    const index = startRow * map.width + startCol + direction
    if (index < 0 || index >= map.width * map.height) return {}
    const next = map.cellAt(index % map.width, Math.floor(index / map.width))
    if (next == null) return {}
    return { selection: GardSelection.range(next + 2, map.cellEnd(next) - 2), scrollIntoView: true }
  }
}

export const deleteTable: Command.Pure = ({ state }) => {
  const selected = selectedTable(state)
  if (!selected || state.readOnly) return false
  return { changes: { correct: { from: selected.table.before, to: selected.table.after } } }
}

const deleteFullTable: Command.Pure = (target) => {
  if (!(target.state.selection instanceof CellSelection)) return false
  const selected = selectedTable(target.state)
  if (!selected) return false
  const { rect, map } = selected
  return (
    rect.startCol === 0 &&
    rect.startRow === 0 &&
    rect.endCol === map.width &&
    rect.endRow === map.height &&
    deleteTable(target, null)
  )
}

function alignCell(
  map: TableMap,
  column: number,
  row: number,
  align: TableColumnAlign | null,
  changes: ChangeSet.Change[],
) {
  const from = map.cellAt(column, row)
  if (from == null) return
  const current = map.getCell(from).mark(CellAlign)
  if (current === align) return
  if (align) changes.push({ from, add: CellAlign.of(align) })
  else if (current) changes.push({ from, remove: CellAlign.of(current) })
}

export const setTableColumnAlign: Command.Pure<TableColumnAlign | null> = ({ state }, align) => {
  const selected = selectedTable(state)
  if (!selected || state.readOnly) return false
  const { map, rect } = selected
  const changes: ChangeSet.Change[] = []
  for (let row = 0; row < map.height; row++) {
    for (let column = rect.startCol; column < rect.endCol; column++)
      alignCell(map, column, row, align, changes)
  }
  return { changes }
}

function syncAlignment(table: Pos.Plot, cell?: Pos.Node) {
  const map = TableMap.get(table.node, table.start)
  const changes: ChangeSet.Change[] = []
  const header = Math.max(
    0,
    table.content.findIndex(
      (row) => row.isPlot && row.content.some((child) => child.type === BlockHeaderCell.type),
    ),
  )
  const rect = cell && map.cellRect(cell.before)
  for (let column = rect?.startCol ?? 0; column < (rect?.endCol ?? map.width); column++) {
    const source = map.cellAt(column, header)
    if (source == null) continue
    const align = map.getCell(source).mark(CellAlign) ?? null
    if (rect && rect.startRow !== header) {
      alignCell(map, column, rect.startRow, align, changes)
    } else {
      for (let row = 0; row < map.height; row++) alignCell(map, column, row, align, changes)
    }
  }
  return changes.length > 0 ? changes.sort((left, right) => left.from - right.from) : null
}

function syncCellAlignment(cell: Pos.Node) {
  const table = cell.parent?.parent
  return table?.type === Table.type ? syncAlignment(table, cell) : null
}

function singleParagraph(cell: Pos.Plot) {
  if (cell.content.length <= 1) return null
  const text = cell.node.textContent({ blockSeparator: ' ' })
  return {
    from: cell.start,
    to: cell.end,
    insert: [Paragraph.create(text ? [Leaf.text(text)] : [])],
  }
}

export const tableEditing = [
  KeyBinding.of({ key: 'Enter', run: ({ state }) => isSelectionInTableCell(state) }),
  Correction.onChildList(Node.Group.TableCell, singleParagraph),
  Correction.onMarks(Node.Group.TableCell, syncCellAlignment),
  KeyBinding.of({ key: 'Tab', run: navigateCell(1), shift: navigateCell(-1) }),
  KeyBinding.of({ key: 'Backspace', run: deleteFullTable }),
  KeyBinding.of({ key: 'Delete', run: deleteFullTable }),
  tables({ cellSpanning: false, cellContent: 'block' }),
  Correction.onContent(Table, syncAlignment),
  Wordgard.theme({
    '[data-align="left"]': { textAlign: 'left' },
    '[data-align="right"]': { textAlign: 'right' },
    '[data-align="center"]': { textAlign: 'center' },
  }),
]
