import { defineKeymap, Priority, withPriority, type PlainExtension } from '@prosekit/core'
import type { Command } from '@prosekit/pm/state'

const consumeKey: Command = () => true

/**
 * Binds `Tab` and `Shift-Tab` at low priority so that the browser never moves
 * focus out of the editor when no other binding handles the key.
 */
export function defineTabGuard(): PlainExtension {
  return withPriority(defineKeymap({ Tab: consumeKey, 'Shift-Tab': consumeKey }), Priority.low)
}
