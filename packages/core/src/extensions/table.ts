import type { Command } from 'wordgard/command'
import type { ChangeSet, Plot, Pos } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'
import {
  CellSelection,
  TableMap,
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  tables,
} from 'wordgard/table'

import { defineKeymap, Priority, union, withPriority } from '../editor.ts'
import { Cell, HeaderCell, MeowdownParagraph, Table, TableRow } from '../schema/index.ts'

import { defineTableColumnAlign, setTableColumnAlign } from './table-column-align.ts'

export { setTableColumnAlign }

function isTableCellPlot(plot: Plot): boolean {
  return plot.type === Cell.type || plot.type === HeaderCell.type
}

function findEnclosingTable(state: GardState): Pos.Plot | null {
  const { selection } = state
  if (selection instanceof CellSelection) {
    const cellPlot = state.doc.resolvePlot(selection.anchorCell)
    const tablePlot = cellPlot?.nthParent(1)
    return tablePlot && tablePlot.type === Table.type ? tablePlot : null
  }
  return state.sel.from.matchingParent((plot) => plot.type === Table.type)
}

/**
 * Whether the selection sits inside a table cell (data or header). Useful for
 * gating block-creating UI, since cells hold inline content only.
 */
export function isSelectionInTableCell(state: GardState): boolean {
  if (state.selection instanceof CellSelection) return true
  return state.sel.from.matchingParent(isTableCellPlot) != null
}

export interface InsertTableOptions {
  row?: number | undefined
  column?: number | undefined
  header?: boolean | undefined
}

export function insertTable(options: InsertTableOptions = {}): Command.Pure {
  return ({ state }) => {
    const rowCount = Math.max(1, options.row ?? 3)
    const colCount = Math.max(1, options.column ?? 3)
    const hasHeader = options.header ?? true

    const rows: Plot[] = []
    for (let r = 0; r < rowCount; r++) {
      const cellTag = hasHeader && r === 0 ? HeaderCell : Cell
      const cells: Plot[] = []
      for (let c = 0; c < colCount; c++) {
        cells.push(cellTag.create())
      }
      rows.push(TableRow.create(cells))
    }
    const table = Table.create(rows)

    const block = state.sel.from.textblockParent
    if (block && block.parent && state.schema.canContain(block.parent.type, Table.type)) {
      if (block.node.contentLength === 0) {
        const at = block.before
        // +1 table open, +1 row open, +1 cell open
        return {
          changes: { from: block.before, to: block.after, insert: [table] },
          selection: GardSelection.cursor(at + 3),
          scrollIntoView: true,
          userEvent: 'insert',
        }
      }
      const at = block.after
      return {
        changes: { from: at, to: at, insert: [table] },
        selection: GardSelection.cursor(at + 3),
        scrollIntoView: true,
        userEvent: 'insert',
      }
    }

    const pos = state.sel.to.pos
    return {
      changes: { from: pos, to: pos, fit: [table] },
      selection: (cx, changes) => {
        const inserted = changes.findInserted((tag) => tag.isPlot && isTableCellPlot(tag.create()))
        return inserted != null ? GardSelection.cursor(inserted + 1) : GardSelection.near(cx, pos)
      },
      scrollIntoView: true,
      userEvent: 'insert',
    }
  }
}

export const addTableRowBefore: Command.Pure = (target) => addRow(target, 'before')
export const addTableRowAfter: Command.Pure = (target) => addRow(target, 'after')
export const deleteTableRow: Command.Pure = (target) => deleteRow(target, null)
export const addTableColumnBefore: Command.Pure = (target) => addColumn(target, 'before')
export const addTableColumnAfter: Command.Pure = (target) => addColumn(target, 'after')
export const deleteTableColumn: Command.Pure = (target) => deleteColumn(target, null)

export const deleteTable: Command.Pure = ({ state }) => {
  const tablePlot = findEnclosingTable(state)
  if (!tablePlot || !tablePlot.parent) return false

  const parent = tablePlot.parent
  if (parent.node.content.length === 1) {
    const para = MeowdownParagraph.create()
    return {
      changes: { from: tablePlot.before, to: tablePlot.after, insert: [para] },
      selection: GardSelection.cursor(tablePlot.before + 1),
      scrollIntoView: true,
      userEvent: 'delete',
    }
  }

  return {
    changes: { from: tablePlot.before, to: tablePlot.after },
    selection: (cx) => GardSelection.near(cx, Math.min(tablePlot.before, cx.doc.length)),
    scrollIntoView: true,
    userEvent: 'delete',
  }
}

export const clearTableCells: Command.Pure = ({ state }) => {
  const { selection } = state
  if (selection instanceof CellSelection) {
    const changes: ChangeSet.Change[] = []
    for (const range of selection.ranges) {
      if (range.from < range.to) {
        changes.push({ from: range.from, to: range.to })
      }
    }
    if (changes.length === 0) return false
    return {
      changes,
      scrollIntoView: true,
      userEvent: 'delete',
    }
  }

  const cellPlot = state.sel.from.matchingParent(isTableCellPlot)
  if (!cellPlot || cellPlot.node.contentLength === 0) return false
  return {
    changes: { from: cellPlot.start, to: cellPlot.end },
    selection: GardSelection.cursor(cellPlot.start),
    scrollIntoView: true,
    userEvent: 'delete',
  }
}

export function goToNextCell(direction: 1 | -1): Command.Pure {
  return ({ state }) => {
    const { selection } = state
    let cellPos: number
    let tablePlot: Pos.Plot | null

    if (selection instanceof CellSelection) {
      cellPos = selection.headCell
      const cellPlot = state.doc.resolvePlot(cellPos)
      tablePlot = cellPlot?.nthParent(1) ?? null
    } else {
      const cellPlot = state.sel.from.matchingParent(isTableCellPlot)
      if (!cellPlot) return false
      cellPos = cellPlot.before
      tablePlot = cellPlot.nthParent(1)
    }

    if (!tablePlot || tablePlot.type !== Table.type) return false
    const map = TableMap.get(tablePlot.node, tablePlot.start)
    const rect = map.cellRect(cellPos, false)
    if (!rect) return false

    let col = rect.startCol + direction
    let row = rect.startRow
    if (col >= map.width) {
      col = 0
      row += 1
    } else if (col < 0) {
      col = map.width - 1
      row -= 1
    }

    if (row < 0 || row >= map.height) return false
    const nextCellPos = map.cellAt(col, row)
    if (nextCellPos == null) return false
    const nextCell = map.getCell(nextCellPos)
    const start = nextCellPos + 1
    const end = start + nextCell.contentLength
    return {
      selection: GardSelection.range(start, end),
      scrollIntoView: true,
      userEvent: 'select',
    }
  }
}

// When a cell selection covers the whole table, Backspace and Delete remove the
// entire table instead of only clearing the cell contents.
const deleteTableOnFullCellSelection: Command.Pure = (target) => {
  const { state } = target
  const { selection } = state
  if (!(selection instanceof CellSelection)) return false
  const tablePlot = findEnclosingTable(state)
  if (!tablePlot) return false
  const map = TableMap.get(tablePlot.node, tablePlot.start)
  const rect = map.rectBetween(selection.anchorCell, selection.headCell)
  const isFullTable =
    rect.startCol === 0 &&
    rect.endCol === map.width &&
    rect.startRow === 0 &&
    rect.endRow === map.height
  if (!isFullTable) return false
  return deleteTable(target, null)
}

function defineTableKeymap(): GardState.Extension {
  return withPriority(
    defineKeymap({
      Backspace: (wg) => deleteTableOnFullCellSelection(wg, null),
      Delete: (wg) => deleteTableOnFullCellSelection(wg, null),
      Tab: (wg) => goToNextCell(1)(wg, null) || isSelectionInTableCell(wg.state),
      'Shift-Tab': (wg) => goToNextCell(-1)(wg, null) || isSelectionInTableCell(wg.state),
    }),
    Priority.high,
  )
}

export function defineTable(): GardState.Extension {
  return union(
    tables({ headerCells: true, cellSpanning: false, cellContent: 'inline' }),
    defineTableColumnAlign(),
    defineTableKeymap(),
  )
}
