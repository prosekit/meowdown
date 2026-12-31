import type { Command } from 'wordgard/command'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap } from '../editor.ts'

import { moveList } from './list.ts'
import { isSelectionInTableCell } from './table.ts'

/**
 * The index of the top-level block holding the whole selection, or undefined
 * when the selection spans several top-level blocks or floats between them.
 */
function getTopLevelIndex(state: GardState): number | undefined {
  const { selection } = state
  const from = state.sel.from
  const to = state.sel.to

  if (selection instanceof GardSelection.Node && from.depth === 0) {
    return from.index
  }

  if (from.depth > 0 && to.depth > 0) {
    const fromTop = from.parentAt(1)
    const toTop = to.parentAt(1)
    if (fromTop.index === toTop.index) {
      return fromTop.index
    }
  }
  return undefined
}

function posOfTopLevelChild(state: GardState, index: number): number {
  let pos = 0
  for (let i = 0; i < index; i++) {
    pos += state.doc.content[i].length
  }
  return pos
}

/**
 * Swaps the top-level block holding the selection with its previous (`-1`) or
 * next (`1`) sibling, keeping the selection inside the moved block. Inside a
 * table cell it does nothing.
 */
export function swapTopLevelBlock(direction: -1 | 1): Command.Pure {
  return ({ state }) => {
    if (isSelectionInTableCell(state)) {
      return false
    }

    const index = getTopLevelIndex(state)
    if (index == null) {
      return false
    }

    const target = index + direction
    if (target < 0 || target >= state.doc.content.length) {
      return false
    }

    const { selection } = state
    const first = Math.min(index, target)
    const start = posOfTopLevelChild(state, first)
    const a = state.doc.content[first]
    const b = state.doc.content[first + 1]
    const delta = direction === -1 ? -a.length : b.length

    return {
      changes: { from: start, to: start + a.length + b.length, insert: [b, a] },
      selection:
        selection instanceof GardSelection.Node
          ? GardSelection.node(selection.from + delta, selection.node)
          : GardSelection.range(selection.anchor + delta, selection.head + delta),
      scrollIntoView: true,
      userEvent: 'move',
    }
  }
}

/**
 * Moves the list item under the selection (with its nested children) up or
 * down; outside a list, moves the whole top-level block instead.
 */
function moveBlock(direction: 'up' | 'down'): Command.Pure {
  return (target) =>
    moveList(direction)(target, null) ||
    swapTopLevelBlock(direction === 'up' ? -1 : 1)(target, null)
}

/**
 * Binds `Alt-ArrowUp` / `Alt-ArrowDown` to move the list item or block under
 * the selection.
 */
export function defineMoveBlock(): GardState.Extension {
  return defineKeymap({
    'Alt-ArrowUp': (wg) => moveBlock('up')(wg, null),
    'Alt-ArrowDown': (wg) => moveBlock('down')(wg, null),
  })
}
