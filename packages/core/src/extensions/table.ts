import {
  Command,
  deleteToLineEnd,
  deleteUnit,
  deleteWord,
  enter,
  insertLineBreak,
  moveByLine,
} from 'wordgard/command'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, GardState } from 'wordgard/state'
import { CellSelection, tables } from 'wordgard/table'

import { chainCommands, toWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { deleteSelectedContent } from './list-delete.ts'
import { Table } from './schema.ts'
import { defineTableAlignSync } from './table-column-align.ts'
import { deleteCellSelection, deleteTable } from './table-commands.ts'
import { defineTableEdgeSelection, isTableEdgeRange } from './table-edge-selection.ts'
import {
  coversAllColumns,
  coversAllRows,
  findCell,
  findTable,
  getSelectedRect,
  getTableMap,
  isCellSelection,
} from './table-utils.ts'

/**
 * Whether the selection sits inside a table cell (data or header). Useful for
 * gating block-creating UI, since cells hold inline content only.
 */
export function isSelectionInTableCell(state: GardState): boolean {
  return findCell(state.sel.from) != null
}

// When a cell selection covers the whole table, Backspace and Delete remove the
// entire table instead of only clearing the cell contents.
const deleteTableOnFullCellSelection: EditorCommand = (state, dispatch) => {
  if (!isCellSelection(state.selection)) return false
  const selected = getSelectedRect(state)
  if (!selected || !coversAllRows(selected) || !coversAllColumns(selected)) return false
  return deleteTable()(state, dispatch)
}

function goToNextCell(direction: -1 | 1): EditorCommand {
  return (state, dispatch) => {
    const { selection } = state
    const origin = isCellSelection(selection)
      ? Math.max(selection.anchorCell, selection.headCell)
      : findCell(state.sel.head)?.before
    if (origin == null) return false
    const table = findTable(state.doc.resolve(origin))
    if (!table) return false
    const map = getTableMap(table)
    const rect = map.cellRect(origin)
    const index = rect.startRow * map.width + rect.startCol + direction
    if (index < 0 || index >= map.width * map.height) return false
    const cellPos = map.cellAt(index % map.width, Math.floor(index / map.width))
    if (cellPos == null) return false
    dispatch?.({
      selection: GardSelection.range(cellPos + 1, map.cellEnd(cellPos) - 1),
      scrollIntoView: true,
      userEvent: 'select',
    })
    return true
  }
}

function defineTableKeymap(): GardState.Extension {
  return GardState.prec.high(
    defineKeymap({
      Backspace: deleteTableOnFullCellSelection,
      Delete: deleteTableOnFullCellSelection,
      Tab: chainCommands(goToNextCell(1), isSelectionInTableCell),
      'Shift-Tab': chainCommands(goToNextCell(-1), isSelectionInTableCell),
    }),
  )
}

/**
 * Keep a deletion at the edge of a cell inside that cell. Beside a table, delete
 * an empty textblock and enter the table, or select the table.
 */
function deleteAtTableEdge(forward: boolean): EditorCommand {
  return (state, dispatch) => {
    if (state.readOnly || !state.selection.isCursor) return false
    const { head } = state.sel
    const block = head.textblockParent
    if (!block || !(forward ? head.isAtEnd(block) : head.isAtStart(block))) return false
    if (findCell(head)) return true

    const sibling = forward ? block.nextSibling : block.previousSibling
    if (sibling?.type !== Table.type) return false
    const { before, after } = block
    if (before + 2 === after) {
      // The table, the row, and the cell each have one boundary token.
      dispatch?.({
        changes: { from: before, to: after },
        selection: GardSelection.cursor(forward ? before + 3 : before - 3),
        scrollIntoView: true,
        userEvent: forward ? 'delete.forward' : 'delete.backward',
      })
    } else {
      dispatch?.({
        selection: GardSelection.node(forward ? after : before - sibling.length, sibling),
        scrollIntoView: true,
        userEvent: 'select',
      })
    }
    return true
  }
}

const deleteOverTableEdge: EditorCommand = (state, dispatch) => {
  const { from, to } = state.sel
  return isTableEdgeRange(from, to) && deleteSelectedContent(state, dispatch)
}

function deleteInTable(forward: boolean): EditorCommand {
  return chainCommands(deleteCellSelection(), deleteOverTableEdge, deleteAtTableEdge(forward))
}

function deleteUnitInTable(forward: boolean): EditorCommand {
  return chainCommands(deleteTableOnFullCellSelection, deleteInTable(forward))
}

function createDeleteHandler(
  createCommand: (forward: boolean) => EditorCommand,
): Command<'forward' | 'backward'> {
  const deleteForward = toWordgardCommand(createCommand(true))
  const deleteBackward = toWordgardCommand(createCommand(false))
  return (view, direction) => {
    return direction === 'forward' ? deleteForward(view, null) : deleteBackward(view, null)
  }
}

function handleLineBreak(view: Wordgard): boolean {
  return isSelectionInTableCell(view.state)
}

/**
 * On the first or last line of a cell, move the caret to the start of the cell
 * above or below.
 */
function moveToVerticalCell(
  view: Wordgard,
  { dir, extend }: { dir: 'up' | 'down'; extend?: boolean },
): boolean {
  const { state } = view
  const { selection } = state
  const forward = dir === 'down'
  if (extend || !selection.isCursor) return false
  const cell = findCell(state.sel.head)
  const table = findTable(state.sel.head)
  if (!cell || !table) return false
  const moved = view.moveVertically(selection, forward)
  if (moved && moved.head >= cell.start && moved.head <= cell.end) return false
  const map = getTableMap(table)
  const { startCol, startRow } = map.cellRect(cell.before)
  const row = forward ? startRow + 1 : startRow - 1
  if (row < 0 || row >= map.height) return false
  const target = map.cellAt(startCol, row)
  if (target == null) return false
  view.dispatch({
    selection: GardSelection.cursor(target + 1),
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

function defineTableCommandHandlers(): GardState.Extension {
  return [
    // The key bindings run before those of the areas that follow. The command
    // handlers also cover input without a key event, such as a virtual keyboard.
    defineKeymap({
      Backspace: deleteUnitInTable(false),
      Delete: deleteUnitInTable(true),
    }),
    Command.handler(deleteUnit, createDeleteHandler(deleteUnitInTable)),
    Command.handler(deleteWord, createDeleteHandler(deleteInTable)),
    Command.handler(deleteToLineEnd, createDeleteHandler(deleteInTable)),
    // A table cell serializes as a single row line, so it never splits.
    Command.handler(enter, handleLineBreak),
    Command.handler(insertLineBreak, handleLineBreak),
    Command.handler(moveByLine, moveToVerticalCell),
  ]
}

export function defineTable(): GardState.Extension {
  return [
    defineTableKeymap(),
    defineTableCommandHandlers(),
    // An earlier extender runs later, so the sync sees the corrected table.
    defineTableAlignSync(),
    defineTableEdgeSelection(),
    CellSelection.extension,
    tables.correction,
    tables.pasteHandler,
    tables.dropHandler,
  ]
}
