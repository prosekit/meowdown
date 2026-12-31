import type { Transaction } from 'wordgard/state'

import { getIsPointerSelection } from './input-modality.ts'

/**
 * Whether any of the given transactions are selection transactions directly caused by mouse or touch input.
 */
export function hasPointerSelectionTransaction(transactions: readonly Transaction[]): boolean {
  return (
    getIsPointerSelection() &&
    transactions.some(
      (tr) => (tr.selection != null || tr.isUserEvent('select.pointer')) && !tr.docChanged,
    )
  )
}
