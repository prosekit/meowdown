import type { GardState, Transaction } from 'wordgard/state'

type TransactionExtender = (tr: Transaction) => Transaction.Spec | null | undefined

/**
 * Wrap a transaction extender so that a throw is reported with `reportError`
 * and appends nothing.
 */
export function guardAppendTransaction(
  extender: TransactionExtender,
): (tr: Transaction) => Transaction.Spec | null {
  return (tr) => {
    try {
      return extender(tr) ?? null
    } catch (error) {
      reportError(error)
      return null
    }
  }
}

/**
 * Wrap a decoration source so that a throw is reported with `reportError` and
 * returns `fallback`.
 */
export function guardDecorations<T>(
  decorations: (state: GardState) => T,
  fallback: T,
): (state: GardState) => T {
  return (state) => {
    try {
      return decorations(state)
    } catch (error) {
      reportError(error)
      return fallback
    }
  }
}
