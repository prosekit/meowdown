import { Mark } from 'wordgard/doc'

/**
 * Position-wise equality on two mark sets.
 */
export function marksEqual(a: Mark.Set, b: Mark.Set): boolean {
  return Mark.sameSet(a, b)
}
