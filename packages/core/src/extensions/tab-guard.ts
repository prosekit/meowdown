import { returnTrue } from '@ocavue/utils'
import { defineKeymap, Priority, withPriority, type PlainExtension } from '@prosekit/core'

/**
 * Binds `Tab` and `Shift-Tab` at low priority so that the browser never moves
 * focus out of the editor when no other binding handles the key.
 */
export function defineTabGuard(): PlainExtension {
  return withPriority(defineKeymap({ Tab: returnTrue, 'Shift-Tab': returnTrue }), Priority.low)
}
