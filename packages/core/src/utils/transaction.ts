import type { Transaction } from '@prosekit/pm/state'
import { StepMap } from '@prosekit/pm/transform'

import { getIsPointerSelection } from './input-modality.ts'

/**
 * Whether any of the given transactions are selection transactions directly caused by mouse or touch input.
 */
export function hasPointerSelectionTransaction(transactions: readonly Transaction[]): boolean {
  return getIsPointerSelection() && transactions.some((tr) => tr.selectionSet && !tr.docChanged)
}

/**
 * One step map from the document before the first transaction to the document after the last one.
 */
export function composeTransactionMaps(transactions: readonly Transaction[]): StepMap {
  let composed = StepMap.empty
  for (const transaction of transactions) {
    for (const map of transaction.mapping.maps) {
      composed = composed.compose(map)
    }
  }
  return composed
}
