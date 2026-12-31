import type { Node, Plot, Pos } from 'wordgard/doc'
import type { GardSelection, GardState } from 'wordgard/state'
import { CellSelection, TableMap } from 'wordgard/table'

import { Cell, HeaderCell, Table } from './schema.ts'

function isCell(node: Node): boolean {
  return node.type === Cell.type || node.type === HeaderCell.type
}

function isTable(node: Node): boolean {
  return node.type === Table.type
}

/**
 * Whether the selection is a rectangle of table cells.
 */
export function isCellSelection(selection: GardSelection): selection is CellSelection {
  return selection instanceof CellSelection
}

/**
 * The innermost table around a position.
 */
export function findTable(pos: Pos): Pos.Plot | undefined {
  return pos.matchingParent(isTable) ?? undefined
}

/**
 * The table cell around a position.
 */
export function findCell(pos: Pos): Pos.Plot | undefined {
  return pos.matchingParent(isCell) ?? undefined
}

/**
 * The position before the table cell that contains `hit` or touches it.
 */
export function findCellPos(doc: Plot.Doc, hit: number): number | undefined {
  const resolved = doc.resolve(hit)
  const cell = findCell(resolved)
  if (cell) return cell.before

  let position = hit
  let node = resolved.nodeAfter
  while (node) {
    if (isCell(node)) return position
    if (!node.isPlot) break
    node = node.content.at(0) ?? null
    position++
  }

  position = hit
  node = resolved.nodeBefore
  while (node) {
    if (isCell(node)) return position - node.length
    if (!node.isPlot) break
    node = node.content.at(-1) ?? null
    position--
  }
  return undefined
}

export interface TableRect {
  map: TableMap
  rect: TableMap.Rect
}

export function getTableMap(table: Pos.Plot): TableMap {
  return TableMap.get(table.node, table.start)
}

/**
 * The cells that the selection acts on: every cell of a cell selection, or the
 * cell that contains the selection head.
 */
export function getSelectedRect(state: GardState): TableRect | undefined {
  const { selection } = state
  let anchorCell: number
  let headCell: number
  if (isCellSelection(selection)) {
    anchorCell = selection.anchorCell
    headCell = selection.headCell
  } else {
    const cell = findCell(state.sel.head)
    if (!cell) return undefined
    anchorCell = cell.before
    headCell = cell.before
  }
  const table = findTable(state.doc.resolve(headCell))
  if (!table) return undefined
  const map = getTableMap(table)
  return { map, rect: map.rectBetween(anchorCell, headCell) }
}

export function coversAllRows({ map, rect }: TableRect): boolean {
  return rect.startRow === 0 && rect.endRow === map.height
}

export function coversAllColumns({ map, rect }: TableRect): boolean {
  return rect.startCol === 0 && rect.endCol === map.width
}
