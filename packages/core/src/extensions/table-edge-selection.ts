import { ChangeSet, Plot, type Pos, type Token } from 'wordgard/doc'
import { GardSelection, GardState, Transaction } from 'wordgard/state'
import { CellSelection } from 'wordgard/table'

import { getSharedDepth } from './list-transform.ts'
import { findCell, findTable, isCellSelection } from './table-utils.ts'

/**
 * Whether only one end of the range is in a table, or the ends are in two tables.
 */
export function isTableEdgeRange(from: Pos, to: Pos): boolean {
  const startCell = findCell(from)
  const endCell = findCell(to)
  if (!startCell && !endCell) return false
  return findTable(from)?.start !== findTable(to)?.start
}

/**
 * Move a position out of every plot that it is at the start or the end of.
 */
function moveOutOfPlots(pos: Pos, side: 'before' | 'after'): Pos {
  let result = pos
  while (
    result.depth > 0 &&
    result.pos === (side === 'before' ? result.parent.start : result.parent.end)
  ) {
    result = pos.doc.resolve(result.parent[side])
  }
  return result
}

/**
 * Delete everything between two positions. Both keep the plots around them.
 */
function deleteBetween(from: Pos, to: Pos): ChangeSet.Change[] {
  if (from.pos >= to.pos) return []
  const shared = getSharedDepth(from, to.pos)
  const insert: Token[] = []
  for (let depth = from.depth; depth > shared; depth--) insert.push(Plot.End)
  for (let depth = shared + 1; depth <= to.depth; depth++) insert.push(to.parentAt(depth).tag)
  return [{ from: from.pos, to: to.pos, insert }]
}

function clearCells(doc: Plot.Doc, from: number, to: number): ChangeSet.Change[] {
  const changes: ChangeSet.Change[] = []
  doc.iterate(from, to, (node, pos) => {
    if (!node.isPlot) return false
    if (!node.isTextblock) return true
    const start = Math.max(from, pos + 1)
    const end = Math.min(to, pos + node.length - 1)
    if (start < end) changes.push({ from: start, to: end })
    return false
  })
  return changes
}

/**
 * Delete a range that has an end in a table. In one table, the covered cells
 * become empty and nothing else changes. Otherwise, the table keeps its
 * structure too, and the text after the range joins the block or the cell at the
 * start. With `keepStart` unset, a block outside the table that the range covers
 * from its start goes away instead, and the text after the range stays in its
 * place.
 */
export function deleteTableEdgeRange(from: Pos, to: Pos, keepStart: boolean): ChangeSet {
  const { doc } = from
  const startTable = findTable(from)
  const endTable = findTable(to)
  if (startTable && startTable.start === endTable?.start) {
    return ChangeSet.create(doc, clearCells(doc, from.pos, to.pos))
  }
  const removesStart = !startTable && !keepStart && from.pos === from.parent.start
  const joins = !removesStart && to.parent.node.inlineContent
  const tail = joins ? doc.slice(to.pos, to.parent.end) : []
  const deleteTo = joins ? to.parent.end : to.pos

  const start = startTable
    ? doc.resolve(startTable.after)
    : removesStart
      ? moveOutOfPlots(from, 'before')
      : from
  const end = endTable
    ? doc.resolve(endTable.before)
    : moveOutOfPlots(doc.resolve(deleteTo), 'after')
  const insertTail: ChangeSet.Change[] = tail.length > 0 ? [{ from: from.pos, insert: tail }] : []
  return ChangeSet.create(doc, [
    ...insertTail,
    ...(startTable ? clearCells(doc, from.pos, startTable.end) : []),
    ...deleteBetween(start, end),
    ...(endTable ? clearCells(doc, endTable.start, deleteTo) : []),
  ])
}

interface TableEdgeSelection {
  doc: Plot.Doc
  selection: GardSelection
}

const tableEdgeSelection =
  /* @__PURE__ */ Transaction.Annotation.define<TableEdgeSelection>('meowdown-table-edge')

/**
 * The selection for a range that crosses the edge of a table.
 */
function resolveSelection(transaction: Transaction, selection: GardSelection): GardSelection {
  const { newDoc, startState } = transaction
  if (!transaction.selection || !transaction.isUserEvent('select')) return selection
  const anchor = newDoc.resolve(selection.anchor)

  // A drag that starts in a cell selects cells. Outside the table, it keeps the
  // last cell that the pointer visited.
  const cell = findCell(anchor)
  if (cell && transaction.isUserEvent('select.pointer')) {
    const previous = startState.selection
    const headCell =
      isCellSelection(previous) && previous.anchorCell === cell.before
        ? previous.headCell
        : cell.before
    return CellSelection.create(newDoc, cell.before, headCell) ?? selection
  }

  // Keep the selection when the range covers no content, only the edge.
  const from = newDoc.resolve(selection.from)
  const to = newDoc.resolve(selection.to)
  const isEdgeOnly = moveOutOfPlots(from, 'after').pos === moveOutOfPlots(to, 'before').pos
  return isEdgeOnly ? startState.selection : selection
}

/**
 * Let a text selection cross the edge of a table. `CellSelection.extension`
 * expands such a selection to the complete table, so that a deletion removes the
 * cells that the user did not select.
 *
 * Extenders run from the lowest precedence to the highest one, and for the same
 * precedence from the last one to the first one. This extension must come before
 * `CellSelection.extension`.
 */
export function defineTableEdgeSelection(): GardState.Extension {
  return [
    GardState.prec.lowest(
      Transaction.extender.of(({ newDoc, newSelection }) => {
        if (!(newSelection instanceof GardSelection.Text) || newSelection.empty) return null
        const from = newDoc.resolve(newSelection.from)
        const to = newDoc.resolve(newSelection.to)
        if (!isTableEdgeRange(from, to)) return null
        return {
          annotations: tableEdgeSelection.of({ doc: newDoc, selection: newSelection }),
        }
      }),
    ),
    GardState.prec.low(
      Transaction.extender.of((transaction) => {
        const value = transaction.annotation(tableEdgeSelection)
        if (!value || !transaction.newDoc.eq(value.doc)) return null
        return { selection: resolveSelection(transaction, value.selection), sequential: true }
      }),
    ),
  ]
}
