import { Command, deleteUnit, enter } from 'wordgard/command'
import { GardState, type Transaction } from 'wordgard/state'

import {
  getHiddenRunAfter,
  getHiddenRunBefore,
  getRestPosition,
  getUnitMarkerRuns,
} from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'

// Move the caret to the unit's outer edge and decline the command, so the
// regular Enter chain performs the split there. A split can then never
// separate a unit from half of its markers.
const relocateEnterSplit: Command = (view) => {
  const { state } = view
  if (state.readOnly || getMarkMode(state) !== 'hide') return false
  const { selection } = state
  if (!selection.isCursor) return false
  const outer = getRestPosition(state, selection.head, selection.head, true)
  if (outer === selection.head) return false
  view.dispatch({ selection: { anchor: outer }, userEvent: 'select' })
  return false
}

// Deleting into a hidden run dissolves the run's unit: both marker runs go,
// the content stays. The adjacent marker character selects WHICH unit
// dissolves when runs of adjacent units merge.
function createUnformat(
  state: GardState,
  direction: 'forward' | 'backward',
): Transaction.Spec | undefined {
  if (state.readOnly || getMarkMode(state) !== 'hide') return
  const { selection } = state
  if (!selection.isCursor) return
  const isBackward = direction === 'backward'
  const run = isBackward
    ? getHiddenRunBefore(state, selection.head)
    : getHiddenRunAfter(state, selection.head)
  if (run == null) return
  const markerRuns = getUnitMarkerRuns(state, isBackward ? run.to - 1 : run.from)
  const deletedRuns = markerRuns.length === 0 ? [run] : markerRuns.toReversed()
  return {
    changes: deletedRuns.map(({ from, to }) => ({ from, to })),
    scrollIntoView: true,
    userEvent: `delete.${direction}`,
  }
}

/**
 * Hide mode editing next to hidden syntax: Backspace and Delete dissolve the
 * unit instead of one invisible marker character, and Enter splits outside the
 * unit. The handlers serve both the keymap and `beforeinput`, because Wordgard
 * maps both to the same commands.
 */
export function defineHiddenRunCaret(): GardState.Extension {
  return GardState.prec.highest([
    Command.handler(enter, relocateEnterSplit),
    Command.handler(deleteUnit, ({ state }, direction) => {
      return createUnformat(state, direction) ?? false
    }),
  ])
}
