import type { ChangeSet, Node, Plot } from 'wordgard/doc'
import { Transaction, type GardState } from 'wordgard/state'
import type { TableMap } from 'wordgard/table'

import type { EditorCommand } from '../editor/command.ts'
import { guardExtender } from '../utils/guard-extension.ts'

import type { TableColumnAlign } from './node-attrs.ts'
import { CellAlign, HeaderCell, Table } from './schema.ts'
import { findTable, getSelectedRect } from './table-utils.ts'

export type { MeowdownTableCellAttrs, TableColumnAlign } from './node-attrs.ts'

function getChildren(node: Node | undefined): readonly Node[] {
  return node?.isPlot ? node.content : []
}

/**
 * The row whose cell alignment defines the column alignment of the whole table:
 * the header row, or the first row of a headerless table. Matches the row the
 * serializer reads when it writes the delimiter row.
 */
function findAlignmentRowIndex(table: Plot): number {
  const index = table.content.findIndex((row) => {
    return getChildren(row).some((cell) => cell.type === HeaderCell.type)
  })
  return Math.max(0, index)
}

function getCellAlign(cell: Node | undefined): TableColumnAlign | undefined {
  return cell?.mark(CellAlign) ?? undefined
}

function createAlignChange(
  cellPos: number,
  current: TableColumnAlign | undefined,
  align: TableColumnAlign | undefined,
): ChangeSet.Change | undefined {
  if (current === align) return undefined
  if (align) return { from: cellPos, add: CellAlign.of(align) }
  return current ? { from: cellPos, remove: CellAlign.of(current) } : undefined
}

function getAlignSyncChanges(table: Plot, tablePos: number): ChangeSet.Change[] {
  const alignmentCells = getChildren(table.content[findAlignmentRowIndex(table)])
  const changes: ChangeSet.Change[] = []
  let rowPos = tablePos + 1
  for (const row of table.content) {
    let cellPos = rowPos + 1
    for (const [column, cell] of getChildren(row).entries()) {
      const align = getCellAlign(alignmentCells.at(column))
      const change = createAlignChange(cellPos, getCellAlign(cell), align)
      if (change) changes.push(change)
      cellPos += cell.length
    }
    rowPos += row.length
  }
  return changes
}

/**
 * The tables that `transaction` changes, by their position in the new document.
 */
function findChangedTables(transaction: Transaction): Map<number, Plot> {
  const doc = transaction.newDoc
  const tables = new Map<number, Plot>()
  transaction.changes.iterChangedRanges((_fromA, _toA, from, to) => {
    const parent = findTable(doc.resolve(from))
    if (parent) tables.set(parent.before, parent.node)
    doc.iterate(from, to, (node, pos) => {
      if (!node.isPlot || node.type !== Table.type) return true
      tables.set(pos, node)
      return false
    })
  })
  return tables
}

function syncTableAlign(transaction: Transaction): Transaction.Spec | null {
  if (!transaction.docChanged || transaction.annotation(Transaction.remote)) return null
  const changes: ChangeSet.Change[] = []
  for (const [tablePos, table] of findChangedTables(transaction)) {
    changes.push(...getAlignSyncChanges(table, tablePos))
  }
  return changes.length > 0 ? { changes, sequential: true } : null
}

/**
 * Rendering needs the alignment on every cell, but the alignment row is the
 * semantic source (GFM alignment is a column property). Copy it to the data
 * cells in every transaction that changes a table, so inserted rows and pasted
 * cells inherit their column's alignment.
 */
export function defineTableAlignSync(): GardState.Extension {
  return Transaction.extender.of(guardExtender('sync the table column alignment', syncTableAlign))
}

function getAlignmentCell(map: TableMap, column: number): number | undefined {
  return map.cellAt(column, findAlignmentRowIndex(map.table)) ?? undefined
}

/**
 * Set the column alignment of every column the selection touches. Writes only
 * the alignment row's cells; the align sync copies the value to the data cells
 * in the same transaction. Pass null to reset a column to the unaligned `---`
 * delimiter.
 */
export function setTableColumnAlign(align: TableColumnAlign | null): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly) return false
    const selected = getSelectedRect(state)
    if (!selected) return false
    const { map, rect } = selected
    const changes: ChangeSet.Change[] = []
    for (let column = rect.startCol; column < rect.endCol; column++) {
      const cellPos = getAlignmentCell(map, column)
      if (cellPos == null) continue
      const current = getCellAlign(map.getCell(cellPos))
      const change = createAlignChange(cellPos, current, align ?? undefined)
      if (change) changes.push(change)
    }
    dispatch?.({ changes, userEvent: 'mark.set.align' })
    return true
  }
}

/**
 * The column alignment of the table column the selection sits in, or
 * undefined when the selection is outside a table or the column has no
 * alignment.
 */
export function getTableColumnAlign(state: GardState): TableColumnAlign | undefined {
  const selected = getSelectedRect(state)
  if (!selected) return undefined
  const { map, rect } = selected
  const cellPos = getAlignmentCell(map, rect.endCol - 1)
  return cellPos == null ? undefined : getCellAlign(map.getCell(cellPos))
}
