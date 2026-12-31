import { GardSelection, GardState, Transaction } from 'wordgard/state'

// TODO: remove this when Wordgard keeps the direction. In 0.8.0
// `GardSelection.Text.map` swaps the anchor and the head of a backward
// selection, and every transaction without a selection maps it.
function restoreDirection(transaction: Transaction): Transaction.Spec | null {
  const before = transaction.startState.selection
  if (transaction.selection || !(before instanceof GardSelection.Text)) return null
  if (before.head >= before.anchor) return null
  const after = transaction.newSelection
  if (after.empty || !(after instanceof GardSelection.Text)) return null
  return {
    sequential: true,
    selection: {
      anchor: after.to,
      head: after.from,
      headSide: before.headSide,
      directional: before.directional,
      goalColumn: before.goalColumn,
      marks: before.marks,
    },
  }
}

/**
 * Keeps the direction of a backward selection when a transaction maps it. It
 * must run after every extender that adds changes.
 */
export function defineSelectionDirection(): GardState.Extension {
  return GardState.prec.highest(Transaction.extender.of(restoreDirection))
}
