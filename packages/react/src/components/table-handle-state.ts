import { findCellPos, findTable } from '@meowdown/core'
import type { Plot } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { TableMap } from 'wordgard/table'

export type TableAxis = 'row' | 'column'

/**
 * A table cell under the pointer.
 */
export interface TableHandleCell {
  /**
   * The document that the position and the indexes refer to.
   */
  readonly doc: Plot.Doc
  /**
   * The position before the cell.
   */
  readonly pos: number
  readonly rowIndex: number
  readonly columnIndex: number
  /**
   * The first cell of the row. The row handle sits at its left.
   */
  readonly rowAnchor: Element
  /**
   * The first cell of the column. The column handle sits above it.
   */
  readonly columnAnchor: Element
}

/**
 * Find the table cell that contains a DOM node of the editor.
 */
export function findTableHandleCell(
  view: Wordgard,
  target: EventTarget | null,
): TableHandleCell | undefined {
  const element = target instanceof Element ? target.closest('td, th') : undefined
  if (!element || !view.contentDOM.contains(element)) return
  const { doc } = view.state
  const pos = findCellPos(doc, view.posAtDOM(element))
  if (pos == null) return
  const table = findTable(doc.resolve(pos))
  if (!table) return

  const map = TableMap.get(table.node, table.start)
  const { startRow: rowIndex, startCol: columnIndex } = map.cellRect(pos)
  const rowFirstPos = map.cellAt(0, rowIndex)
  const columnFirstPos = map.cellAt(columnIndex, 0)
  if (rowFirstPos == null || columnFirstPos == null) return
  const rowAnchor = view.nodeDOM(rowFirstPos)
  const columnAnchor = view.nodeDOM(columnFirstPos)
  if (!rowAnchor || !columnAnchor) return
  return { doc, pos, rowIndex, columnIndex, rowAnchor, columnAnchor }
}

function isSameCell(left?: TableHandleCell, right?: TableHandleCell): boolean {
  return (
    left === right ||
    (left != null &&
      right != null &&
      left.doc === right.doc &&
      left.pos === right.pos &&
      left.rowAnchor === right.rowAnchor &&
      left.columnAnchor === right.columnAnchor)
  )
}

export interface TableHandleState {
  readonly hovered: TableHandleCell | undefined
  /**
   * The user types, selects text, or scrolls. The handles are hidden until the
   * pointer moves again.
   */
  readonly busy: boolean
  readonly openMenu: TableAxis | undefined
  /**
   * The cell that the handles belong to. It does not change while a menu is
   * open, so that the menu keeps its place.
   */
  readonly shown: TableHandleCell | undefined
}

export type TableHandleEvent =
  | { readonly type: 'hover'; readonly cell: TableHandleCell | undefined }
  | { readonly type: 'busy'; readonly busy: boolean }
  | { readonly type: 'menu'; readonly axis: TableAxis; readonly open: boolean }

export const TABLE_HANDLE_IDLE: TableHandleState = {
  hovered: undefined,
  busy: false,
  openMenu: undefined,
  shown: undefined,
}

function applyTableHandleEvent(state: TableHandleState, event: TableHandleEvent): TableHandleState {
  switch (event.type) {
    case 'hover':
      return isSameCell(state.hovered, event.cell) ? state : { ...state, hovered: event.cell }
    case 'busy':
      return state.busy === event.busy ? state : { ...state, busy: event.busy }
    case 'menu':
      if (event.open) return { ...state, openMenu: event.axis }
      return state.openMenu === event.axis ? { ...state, openMenu: undefined } : state
  }
}

export function reduceTableHandle(
  state: TableHandleState,
  event: TableHandleEvent,
): TableHandleState {
  const next = applyTableHandleEvent(state, event)
  if (next === state || next.openMenu) return next
  return { ...next, shown: next.busy ? undefined : next.hovered }
}
