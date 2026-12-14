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
  let maps = transactions.flatMap((transaction) => transaction.mapping.maps)
  // Compose in pairs. A left fold costs quadratic time in the number of steps.
  while (maps.length > 1) {
    const pairs: StepMap[] = []
    for (let i = 0; i < maps.length; i += 2) {
      pairs.push(i + 1 < maps.length ? maps[i].compose(maps[i + 1]) : maps[i])
    }
    maps = pairs
  }
  return maps[0] ?? StepMap.empty
}
