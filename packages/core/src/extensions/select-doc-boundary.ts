import { GardSelection, type GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

function selectDocBoundary(direction: -1 | 1, extend: boolean): EditorCommand {
  return (state, dispatch) => {
    const boundary = direction < 0 ? GardSelection.atStart(state) : GardSelection.atEnd(state)
    const selection = extend
      ? GardSelection.range(state.selection.anchor, boundary.head, boundary.headSide)
      : boundary
    if (!state.selection.eqPos(selection)) {
      dispatch?.({ selection, scrollIntoView: true, userEvent: 'select' })
    }
    return true
  }
}

/**
 * Binds the document-boundary motions (`Mod-ArrowUp` / `Mod-ArrowDown`
 * move the caret to the document start / end; the Shift variants extend the
 * selection there). Bound explicitly instead of relying on the browser's
 * native handling: WebKit gives up the native move when the document starts
 * with a `contenteditable=false` element (a list marker or checkbox).
 *
 * See also https://bugs.webkit.org/show_bug.cgi?id=108987
 */
export function defineSelectDocBoundary(): GardState.Extension {
  return defineKeymap({
    'Mod-ArrowUp': selectDocBoundary(-1, false),
    'Mod-ArrowDown': selectDocBoundary(1, false),
    'Mod-Shift-ArrowUp': selectDocBoundary(-1, true),
    'Mod-Shift-ArrowDown': selectDocBoundary(1, true),
  })
}
