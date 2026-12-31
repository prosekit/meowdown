import { GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

const claimKey: EditorCommand = (state) => !state.readOnly

/**
 * Binds `Tab` and `Shift-Tab` at low priority so that the browser never moves
 * focus out of the editor when no other binding handles the key.
 */
export function defineTabGuard(): GardState.Extension {
  return GardState.prec.low(defineKeymap({ Tab: claimKey, 'Shift-Tab': claimKey }))
}
