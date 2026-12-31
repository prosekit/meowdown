import type { GardState, Transaction } from 'wordgard/state'

type TransactionAppender = (
  transactions: readonly Transaction[],
  state: GardState,
) => Transaction.Spec | null

/**
 * Wrap a `Transaction.appender` so that a throw is reported with `reportError`
 * and appends nothing. Otherwise the whole dispatch fails, and text the
 * browser already inserted never reaches the editor state.
 */
export function guardAppendTransaction(appender: TransactionAppender): TransactionAppender {
  return (transactions, state) => {
    try {
      return appender(transactions, state)
    } catch (error) {
      reportError(error)
      return null
    }
  }
}

/**
 * Wrap a function that computes a decoration set, so that a throw is reported
 * with `reportError` and draws `empty`. Wordgard reads decorations in the
 * middle of a view update, where a throw leaves the view half updated.
 */
export function guardDecorations<DecorationSet>(
  decorations: (state: GardState) => DecorationSet,
  empty: DecorationSet,
): (state: GardState) => DecorationSet {
  return (state) => {
    try {
      return decorations(state)
    } catch (error) {
      reportError(error)
      return empty
    }
  }
}
