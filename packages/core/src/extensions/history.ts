import { history } from 'wordgard/history'
import { Transaction, type GardState } from 'wordgard/state'

/**
 * Whether later typing starts a new undo event, or the change also starts one.
 */
function getIsolation(transaction: Transaction): 'after' | true | undefined {
  if (transaction.isUserEvent('indent') || transaction.isUserEvent('dedent')) return true
  if (transaction.isUserEvent('wrap') || transaction.isUserEvent('unwrap')) return 'after'
  return undefined
}

/**
 * Let every change join the undo event before it when the two are close in time
 * and in position. By default, `wordgard/history` joins only typed text,
 * deletions, and appended transactions. A change of the list structure separates
 * the text typed before it from the text typed after it.
 */
function defineHistoryGrouping(): GardState.Extension {
  return Transaction.extender.of((transaction) => {
    if (transaction.changes.empty || !transaction.annotation(Transaction.userEvent)) return null
    const isolation = getIsolation(transaction)
    return {
      annotations: [
        Transaction.appended.of(true),
        ...(isolation ? [history.isolate.of(isolation)] : []),
      ],
      // TODO: remove `selection` when Wordgard keeps the direction. In 0.8.0
      // every extender maps the selection of the transaction, and the mapping
      // swaps the ends of a backward selection.
      selection: transaction.selection,
      sequential: true,
    }
  })
}

/**
 * The undo history.
 */
export function defineHistory(): GardState.Extension {
  return [history({ minDepth: 200, newGroupDelay: 250 }), defineHistoryGrouping()]
}
