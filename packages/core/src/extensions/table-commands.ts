import { returnFalse } from '@ocavue/utils'
import type { Plot, Pos } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'
import { addRow, CellSelection, deleteColumn, deleteRow, type TableMap } from 'wordgard/table'

import type { EditorCommand } from '../editor/command.ts'

import { Cell, HeaderCell, Paragraph, Table, TableRow } from './schema.ts'
import {
  coversAllColumns,
  coversAllRows,
  findCellPos,
  findTable,
  getSelectedRect,
  getTableMap,
  isCellSelection,
  type TableRect,
} from './table-utils.ts'

export interface InsertTableOptions {
  /**
   * The number of rows in the table.
   */
  row: number

  /**
   * The number of columns in the table.
   */
  col: number

  /**
   * Whether the table has a header row.
   *
   * @default false
   */
  header?: boolean
}

export interface SelectTableOptions {
  /**
   * A hit position of the table to select from. By default, the selection
   * anchor will be used.
   */
  pos?: number
}

export interface SelectTableCellOptions {
  /**
   * A hit position of the table cell to select from. By default, the selection
   * anchor will be used.
   */
  pos?: number
}

export interface SelectTableColumnOptions {
  /**
   * A hit position of the table cell to select from. By default, the selection
   * anchor will be used.
   */
  anchor?: number

  /**
   * A hit position of the table cell to select to. By default, the selection
   * head will be used.
   */
  head?: number
}

export type SelectTableRowOptions = SelectTableColumnOptions

export interface MoveTableColumnOptions {
  /**
   * The source column index to move from.
   */
  from: number

  /**
   * The destination column index to move to.
   */
  to: number

  /**
   * Whether to select the moved column after the operation.
   *
   * @default true
   */
  select?: boolean

  /**
   * A position inside the table. By default, the start of the selection will be
   * used.
   */
  pos?: number
}

export interface MoveTableRowOptions {
  /**
   * The source row index to move from.
   */
  from: number

  /**
   * The destination row index to move to.
   */
  to: number

  /**
   * Whether to select the moved row after the operation.
   *
   * @default true
   */
  select?: boolean

  /**
   * A position inside the table. By default, the start of the selection will be
   * used.
   */
  pos?: number
}

function createRow(cellTag: Plot.Tag<null>, columnCount: number): Plot {
  return TableRow.create(Array.from({ length: columnCount }, () => cellTag.create([])))
}

function createEmptyTable(rowCount: number, columnCount: number, header: boolean): Plot {
  return Table.create(
    Array.from({ length: rowCount }, (_, i) => {
      return createRow(header && i === 0 ? HeaderCell : Cell, columnCount)
    }),
  )
}

/**
 * The block boundary nearest to `position` where a table can go.
 */
function findTableInsertPos(state: GardState, position: number): number | undefined {
  let container: Pos.Plot | null = state.doc.resolve(position).parent
  let insertPos = position
  while (container) {
    if (state.schema.canContain(container.type, Table.type)) return insertPos
    if (!container.parent) return undefined
    const inFirstHalf = position <= (container.start + container.end) / 2
    insertPos = inFirstHalf ? container.before : container.after
    container = container.parent
  }
  return undefined
}

/**
 * The start of the first textblock after `position`.
 */
function findTextblockStart(doc: Plot.Doc, position: number): number | undefined {
  let found: number | undefined
  doc.iterate(position, doc.contentLength, (node, pos) => {
    if (found != null) return false
    if (pos >= position && node.isPlot && node.isTextblock) found = pos + 1
    return found == null
  })
  return found
}

/**
 * Insert a table node with the given number of rows and columns, and optionally
 * a header row.
 */
export function insertTable({ row, col, header = false }: InsertTableOptions): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly) return false
    const insertPos = findTableInsertPos(state, state.selection.anchor)
    if (insertPos == null) return false
    if (dispatch) {
      const table = createEmptyTable(row, col, header)
      const after = insertPos + table.length
      dispatch({
        changes: { from: insertPos, insert: [table] },
        // Without a textblock after the table, the last cell gets the caret. The
        // row, the table, and the cell each close with one token.
        selection: ({ doc }) => GardSelection.cursor(findTextblockStart(doc, after) ?? after - 3),
        userEvent: 'insert.table',
      })
    }
    return true
  }
}

/**
 * When the selection is in a table node, create a default block after the
 * table, and move the cursor there.
 */
export function exitTable(): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly) return false
    const { anchor, head } = state.sel
    if (anchor.parent.start !== head.parent.start) return false
    const table = findTable(head)
    if (!table?.parent || !state.schema.canContain(table.parent.type, Paragraph.type)) return false
    dispatch?.({
      changes: { from: table.after, insert: [Paragraph.create()] },
      selection: GardSelection.cursor(table.after + 1),
      scrollIntoView: true,
      userEvent: 'insert.textblock',
    })
    return true
  }
}

function createCellSelectionCommand(
  resolveCells: (state: GardState) => [anchorCell: number, headCell: number] | undefined,
): EditorCommand {
  return (state, dispatch) => {
    const cells = resolveCells(state)
    const selection = cells && CellSelection.create(state.doc, cells[0], cells[1])
    if (!selection) return false
    dispatch?.({ selection, userEvent: 'select' })
    return true
  }
}

function getCellAt(map: TableMap, column: number, row: number): number | undefined {
  if (column < 0 || column >= map.width || row < 0 || row >= map.height) return undefined
  return map.cellAt(column, row) ?? undefined
}

export function selectTable(options?: SelectTableOptions): EditorCommand {
  return createCellSelectionCommand((state) => {
    const table = findTable(state.doc.resolve(options?.pos ?? state.selection.anchor))
    if (!table) return undefined
    const map = getTableMap(table)
    const firstCell = getCellAt(map, 0, 0)
    const lastCell = getCellAt(map, map.width - 1, map.height - 1)
    return firstCell == null || lastCell == null ? undefined : [firstCell, lastCell]
  })
}

export function selectTableCell(options?: SelectTableCellOptions): EditorCommand {
  return createCellSelectionCommand((state) => {
    const cell = findCellPos(state.doc, options?.pos ?? state.selection.anchor)
    return cell == null ? undefined : [cell, cell]
  })
}

interface CellRange {
  map: TableMap
  anchor: TableMap.Rect
  head: TableMap.Rect
}

/**
 * The anchor and head cells at the given hit positions, which default to the
 * selection's own anchor and head.
 */
function findCellRange(
  state: GardState,
  anchorHit: number | undefined,
  headHit: number | undefined,
): CellRange | undefined {
  const { doc, selection } = state
  let anchorCell: number | undefined
  let headCell: number | undefined
  if (anchorHit == null && headHit == null && isCellSelection(selection)) {
    anchorCell = selection.anchorCell
    headCell = selection.headCell
  } else {
    anchorCell = findCellPos(doc, anchorHit ?? headHit ?? selection.anchor)
    headCell = findCellPos(doc, headHit ?? anchorHit ?? selection.head)
  }
  if (anchorCell == null || headCell == null) return undefined
  const table = findTable(doc.resolve(anchorCell))
  if (!table || findTable(doc.resolve(headCell))?.start !== table.start) return undefined
  const map = getTableMap(table)
  return { map, anchor: map.cellRect(anchorCell), head: map.cellRect(headCell) }
}

export function selectTableColumn(options?: SelectTableColumnOptions): EditorCommand {
  return createCellSelectionCommand((state) => {
    const range = findCellRange(state, options?.anchor, options?.head)
    if (!range) return undefined
    const { map, anchor, head } = range
    const downward = anchor.startRow <= head.startRow
    const lastRow = map.height - 1
    const anchorCell = getCellAt(map, anchor.startCol, downward ? 0 : lastRow)
    const headCell = getCellAt(map, head.startCol, downward ? lastRow : 0)
    return anchorCell == null || headCell == null ? undefined : [anchorCell, headCell]
  })
}

export function selectTableRow(options?: SelectTableRowOptions): EditorCommand {
  return createCellSelectionCommand((state) => {
    const range = findCellRange(state, options?.anchor, options?.head)
    if (!range) return undefined
    const { map, anchor, head } = range
    const forward = anchor.startCol <= head.startCol
    const lastColumn = map.width - 1
    const anchorCell = getCellAt(map, forward ? 0 : lastColumn, anchor.startRow)
    const headCell = getCellAt(map, forward ? lastColumn : 0, head.startRow)
    return anchorCell == null || headCell == null ? undefined : [anchorCell, headCell]
  })
}

function addTableColumn(side: 'before' | 'after'): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly) return false
    const selected = getSelectedRect(state)
    if (!selected) return false
    if (dispatch) {
      const { map, rect } = selected
      const column = side === 'before' ? rect.startCol : rect.endCol
      const changes = map.table.content.map((_, row) => {
        // The new cell of the header row is a header cell. The `addColumn` of
        // `wordgard/table` creates only data cells.
        const reference = getCellAt(map, Math.max(0, column - 1), row)
        const isHeader = reference != null && map.getCell(reference).type === HeaderCell.type
        return {
          from: map.cellInsertionPos(column, row),
          insert: [(isHeader ? HeaderCell : Cell).create([])],
        }
      })
      dispatch({ changes, userEvent: 'insert.column' })
    }
    return true
  }
}

export function addTableColumnBefore(): EditorCommand {
  return addTableColumn('before')
}

export function addTableColumnAfter(): EditorCommand {
  return addTableColumn('after')
}

function addTableRow(side: 'before' | 'after'): EditorCommand {
  return (state, dispatch) => {
    const spec = addRow({ state }, side)
    if (!spec) return false
    dispatch?.(spec)
    return true
  }
}

export function addTableRowAbove(): EditorCommand {
  return addTableRow('before')
}

export function addTableRowBelow(): EditorCommand {
  return addTableRow('after')
}

export function deleteTable(): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly) return false
    const table = findTable(state.sel.anchor)
    if (!table) return false
    const { before, after } = table
    dispatch?.({
      changes: { from: before, to: after, fit: [] },
      selection: (context) => GardSelection.near(context, before, 1, 1),
      scrollIntoView: true,
      userEvent: 'delete.table',
    })
    return true
  }
}

/**
 * The cells after the selected columns, in the rows of the two ends of a cell
 * selection.
 */
function findNextColumnCells(
  { selection }: GardState,
  { map, rect }: TableRect,
): [anchorCell: number, headCell: number] | undefined {
  if (!isCellSelection(selection)) return undefined
  const [anchorCell, headCell] = [selection.anchorCell, selection.headCell].map((cell) => {
    return getCellAt(map, rect.endCol, map.cellRect(cell).startRow)
  })
  return anchorCell == null || headCell == null ? undefined : [anchorCell, headCell]
}

/**
 * Delete the selected columns. A cell selection moves to the column after them.
 */
export function deleteTableColumn(): EditorCommand {
  return (state, dispatch) => {
    const selected = getSelectedRect(state)
    if (!selected || coversAllColumns(selected)) return false
    const spec = deleteColumn({ state }, null)
    if (!spec) return false
    if (dispatch) {
      const next = findNextColumnCells(state, selected)
      dispatch(
        next
          ? {
              ...spec,
              selection: ({ doc }, changes) => {
                return CellSelection.create(
                  doc,
                  changes.mapPos(next[0], 1),
                  changes.mapPos(next[1], 1),
                )
              },
            }
          : spec,
      )
    }
    return true
  }
}

export function deleteTableRow(): EditorCommand {
  return (state, dispatch) => {
    const selected = getSelectedRect(state)
    if (!selected || coversAllRows(selected)) return false
    const spec = deleteRow({ state }, null)
    if (!spec) return false
    dispatch?.(spec)
    return true
  }
}

/**
 * Clear the content of the selected cells and keep the cells selected.
 */
export function deleteCellSelection(): EditorCommand {
  return (state, dispatch) => {
    const { selection } = state
    if (state.readOnly || !isCellSelection(selection)) return false
    const changes = selection.ranges.filter(({ from, to }) => from < to)
    if (changes.length > 0) {
      dispatch?.({
        changes: changes.map(({ from, to }) => ({ from, to })),
        userEvent: 'delete.selection',
      })
    }
    return true
  }
}

/**
 * Never applies: GFM has no merged cells.
 */
export function mergeTableCells(): EditorCommand {
  return returnFalse
}

/**
 * Never applies: GFM has no merged cells.
 */
export function splitTableCell(): EditorCommand {
  return returnFalse
}

function moveItem<Item>(items: readonly Item[], from: number, to: number): Item[] {
  const result = [...items]
  result.splice(to, 0, ...result.splice(from, 1))
  return result
}

function moveInTable(
  axis: 'row' | 'column',
  { from, to, select = true, pos }: MoveTableRowOptions,
): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly) return false
    const table = findTable(state.doc.resolve(pos ?? state.selection.from))
    if (!table) return false
    const { width, height } = getTableMap(table)
    const count = axis === 'row' ? height : width
    if (from === to || from < 0 || to < 0 || from >= count || to >= count) return false
    if (!dispatch) return true

    const rows = table.content.filter((row) => row.isPlot)
    const cells = rows.map((row) => row.content.filter((cell) => cell.isPlot))
    const moved =
      axis === 'row' ? moveItem(cells, from, to) : cells.map((row) => moveItem(row, from, to))
    // The header row stays first: only the content and the alignment move.
    const newRows = rows.map((row, rowIndex) => {
      return row.tag.create(
        moved[rowIndex].map((cell, column) => {
          return cells[rowIndex][column].tag.withMarks(cell.marks).create(cell.content)
        }),
      )
    })
    const { before, after } = table
    dispatch({
      changes: { from: before, to: after, insert: [table.tag.create(newRows)] },
      selection: select
        ? ({ doc }) => {
            const newTable = findTable(doc.resolve(before + 1))
            if (!newTable) return null
            const map = getTableMap(newTable)
            const firstCell = axis === 'row' ? map.cellAt(0, to) : map.cellAt(to, 0)
            const lastCell = axis === 'row' ? map.cellAt(width - 1, to) : map.cellAt(to, height - 1)
            if (firstCell == null || lastCell == null) return null
            return CellSelection.create(doc, lastCell, firstCell)
          }
        : undefined,
      userEvent: `move.${axis}`,
    })
    return true
  }
}

export function moveTableRow(options: MoveTableRowOptions): EditorCommand {
  return moveInTable('row', options)
}

export function moveTableColumn(options: MoveTableColumnOptions): EditorCommand {
  return moveInTable('column', options)
}
