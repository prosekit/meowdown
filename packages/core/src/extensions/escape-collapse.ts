import { GardSelection, GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

/**
 * Collapses a non-empty selection to a caret at its head. Leaves an empty
 * selection alone so Escape can serve whoever binds it next.
 */
const collapseSelection: EditorCommand = (state, dispatch, view) => {
  const { selection } = state
  if (selection.empty) {
    return false
  }
  if (view?.composing) {
    return false
  }
  dispatch?.({ selection: GardSelection.near(state, selection.head, selection.headSide) })
  return true
}

/**
 * Binds `Escape` to collapse the selection, at low priority so an open menu
 * (autocomplete binds Escape at the highest priority) dismisses itself first.
 */
export function defineEscapeCollapse(): GardState.Extension {
  return GardState.prec.low(defineKeymap({ Escape: collapseSelection }))
}
