import { GardSelection, type GardState } from 'wordgard/state'

import { chainCommands, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { moveList } from './list-commands.ts'
import { getIndexAt, mapSelection } from './list-transform.ts'
import { isSelectionInTableCell } from './table.ts'

/**
 * The index of the top-level block holding the whole selection, or undefined
 * when the selection spans several top-level blocks or floats between them (a
 * block cursor or a select-all).
 */
function getTopLevelIndex(state: GardState): number | undefined {
  const { from, to } = state.sel
  // A node selection wrapping a whole top-level block resolves at depth 0.
  if (state.selection instanceof GardSelection.Node && from.depth === 0) return from.index
  // Both selection ends sit inside the same top-level block.
  if (from.depth > 0 && to.depth > 0 && getIndexAt(from, 0) === getIndexAt(to, 0)) {
    return getIndexAt(from, 0)
  }
  return undefined
}

/**
 * Swaps the top-level block holding the selection with its previous (`-1`) or
 * next (`1`) sibling, keeping the selection inside the moved block. Inside a
 * table cell it does nothing: rows have their own structure, and a cell's
 * text should not drag the whole table around.
 */
export function swapTopLevelBlock(direction: -1 | 1): EditorCommand {
  return (state, dispatch) => {
    if (isSelectionInTableCell(state)) return false

    const index = getTopLevelIndex(state)
    if (index == null) return false

    const { doc } = state
    const sibling = doc.content[index + direction]
    if (!sibling) return false

    if (dispatch) {
      const start = doc.content.slice(0, index).reduce((sum, node) => sum + node.length, 0)
      const end = start + doc.content[index].length
      // Only the sibling moves, so the selection maps with its own block.
      dispatch({
        changes:
          direction === -1
            ? [
                { from: start - sibling.length, to: start },
                { from: end, insert: [sibling] },
              ]
            : [
                { from: start, insert: [sibling] },
                { from: end, to: end + sibling.length },
              ],
        selection: (context, changes) => mapSelection(state.selection, changes, context),
        scrollIntoView: true,
        userEvent: 'move',
      })
    }
    return true
  }
}

/**
 * Moves the list item under the selection (with its nested children) up or
 * down; outside a list, moves the whole top-level block instead, so the
 * shortcut behaves uniformly across the document.
 */
function moveBlock(direction: 'up' | 'down'): EditorCommand {
  const command = chainCommands(moveList(direction), swapTopLevelBlock(direction === 'up' ? -1 : 1))
  return (state, dispatch, view) => !state.readOnly && command(state, dispatch, view)
}

/**
 * Binds `Alt-ArrowUp` / `Alt-ArrowDown` to move the list item or block under
 * the selection. Alt-arrow combos produce no printable character, so they are
 * safe on non-US layouts.
 */
export function defineMoveBlock(): GardState.Extension {
  return defineKeymap({
    'Alt-ArrowUp': moveBlock('up'),
    'Alt-ArrowDown': moveBlock('down'),
  })
}
