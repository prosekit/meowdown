import { returnTrue } from '@ocavue/utils'
import type { GardState } from 'wordgard/state'

import { defineKeymap, Priority, withPriority } from '../editor.ts'

/**
 * Binds `Tab` and `Shift-Tab` at low priority so that the browser never moves
 * focus out of the editor when no other binding handles the key.
 */
export function defineTabGuard(): GardState.Extension {
  return withPriority(defineKeymap({ Tab: returnTrue, 'Shift-Tab': returnTrue }), Priority.low)
}
