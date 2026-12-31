import type { Command } from 'wordgard/command'
import type { ChangeSet, Plot, Pos } from 'wordgard/doc'
import { Correction, GardState } from 'wordgard/state'
import { CellSelection, TableMap } from 'wordgard/table'

import { union } from '../editor.ts'
import {
  Cell,
  HeaderCell,
  Table,
  TableCellAlign,
  getTableCellAlign,
  type TableColumnAlign,
} from '../schema/index.ts'

export type { TableColumnAlign }

export interface MeowdownTableCellAttrs {
  /**
   * The column alignment this cell renders with. Defaults to null, which
   * renders with the default left alignment and serializes the delimiter
   * column as `---`.
   */
  align?: TableColumnAlign | null | undefined
}

function isTableCellPlot(plot: Plot): boolean {
  return plot.type === Cell.type || plot.type === HeaderCell.type
}

/**
 * The row whose `TableCellAlign` marks define the column alignment of the whole
 * table: the header row, or the first row of a headerless table.
 */
function findAlignmentRowIndex(table: Plot): number {
  for (let rowIndex = 0; rowIndex < table.content.length; rowIndex++) {
    const row = table.content[rowIndex]
    if (!row.isPlot) continue
    for (let col = 0; col < row.content.length; col++) {
      const cell = row.content[col]
      if (cell.isPlot && cell.type === HeaderCell.type) return rowIndex
    }
  }
  return 0
}

function getRowCellAlign(row: Plot, column: number): TableColumnAlign | null {
  const cell = row.content[column]
  if (!cell || !cell.isPlot) return null
  return getTableCellAlign(cell)
}

function buildCellAlignChange(
  cell: Plot,
  cellPos: number,
  align: TableColumnAlign | null,
): ChangeSet.Change | null {
  const existing = TableCellAlign.isInSet(cell.tag.marks)
  const current = existing ? existing.value : null
  if (current === align) return null
  if (align == null) {
    return existing ? { from: cellPos, to: cellPos + 1, remove: existing } : null
  }
  return { from: cellPos, to: cellPos + 1, add: TableCellAlign.of(align) }
}

function collectTableAlignSyncChanges(tablePlot: Pos.Plot): ChangeSet.Change[] | null {
  const table = tablePlot.node
  if (table.content.length === 0) return null
  const alignRowNode = table.content[findAlignmentRowIndex(table)]
  if (!alignRowNode || !alignRowNode.isPlot) return null

  const changes: ChangeSet.Change[] = []
  let rowPos = tablePlot.start
  for (const row of table.content) {
    if (row.isPlot) {
      let cellPos = rowPos + 1
      for (let col = 0; col < row.content.length; col++) {
        const cell = row.content[col]
        if (cell.isPlot) {
          const targetAlign = getRowCellAlign(alignRowNode, col)
          const change = buildCellAlignChange(cell, cellPos, targetAlign)
          if (change) changes.push(change)
        }
        cellPos += cell.length
      }
    }
    rowPos += row.length
  }
  return changes.length > 0 ? changes : null
}

const tableAlignSyncCorrection = Correction.onChildList(Table, (tablePlot) =>
  collectTableAlignSyncChanges(tablePlot),
)

interface SelectedColumns {
  tablePlot: Pos.Plot
  firstColumn: number
  lastColumn: number
}

function findSelectedColumns(state: GardState): SelectedColumns | undefined {
  const { selection } = state
  if (selection instanceof CellSelection) {
    const cellPlot = state.doc.resolvePlot(selection.anchorCell)
    const tablePlot = cellPlot?.nthParent(1)
    if (!tablePlot || tablePlot.type !== Table.type) return undefined
    const map = TableMap.get(tablePlot.node, tablePlot.start)
    const rect = map.rectBetween(selection.anchorCell, selection.headCell)
    return {
      tablePlot,
      firstColumn: rect.startCol,
      lastColumn: rect.endCol - 1,
    }
  }

  const cellPlot = state.sel.from.matchingParent(isTableCellPlot)
  if (!cellPlot) return undefined
  const tablePlot = cellPlot.nthParent(1)
  if (!tablePlot || tablePlot.type !== Table.type) return undefined
  return {
    tablePlot,
    firstColumn: cellPlot.index,
    lastColumn: cellPlot.index,
  }
}

/**
 * Set the column alignment of every column the selection touches. Pass `null` to
 * reset a column to the unaligned `---` delimiter.
 */
export function setTableColumnAlign(align: TableColumnAlign | null): Command {
  return ({ state }) => {
    const selected = findSelectedColumns(state)
    if (!selected || selected.tablePlot.node.content.length === 0) return false
    const { tablePlot, firstColumn, lastColumn } = selected
    const changes: ChangeSet.Change[] = []
    let rowPos = tablePlot.start
    for (const row of tablePlot.node.content) {
      if (row.isPlot) {
        let cellPos = rowPos + 1
        for (let col = 0; col < row.content.length; col++) {
          const cell = row.content[col]
          if (cell.isPlot && col >= firstColumn && col <= lastColumn) {
            const change = buildCellAlignChange(cell, cellPos, align)
            if (change) changes.push(change)
          }
          cellPos += cell.length
        }
      }
      rowPos += row.length
    }
    if (changes.length === 0) return true
    return {
      changes,
      userEvent: 'mark',
    }
  }
}

/**
 * The column alignment of the table column the selection sits in, or `undefined`
 * when the selection is outside a table or the column has no alignment.
 */
export function getTableColumnAlign(state: GardState): TableColumnAlign | undefined {
  const selected = findSelectedColumns(state)
  if (!selected || selected.tablePlot.node.content.length === 0) return undefined
  const table = selected.tablePlot.node
  const alignRow = table.content[findAlignmentRowIndex(table)]
  if (!alignRow || !alignRow.isPlot) return undefined
  return getRowCellAlign(alignRow, selected.lastColumn) ?? undefined
}

export function defineTableColumnAlign(): GardState.Extension {
  return union(GardState.schemaElement.of(TableCellAlign), tableAlignSyncCorrection.extension)
}
