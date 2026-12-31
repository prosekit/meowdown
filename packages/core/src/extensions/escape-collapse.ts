import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap, Priority, withPriority } from '../editor.ts'

/**
 * Binds `Escape` to collapse the selection, at low priority so an open menu
 * (autocomplete binds Escape at the highest priority) dismisses itself first.
 */
export function defineEscapeCollapse(): GardState.Extension {
  return withPriority(
    defineKeymap({
      Escape: (wg) => {
        const { selection } = wg.state
        if (selection.empty || wg.composing) {
          return false
        }
        return {
          selection: GardSelection.near(wg.state, selection.head),
        }
      },
    }),
    Priority.low,
  )
}
