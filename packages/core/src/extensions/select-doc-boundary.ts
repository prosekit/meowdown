import { GardSelection, type GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

/**
 * The first (`-1`) or last (`1`) caret position in a textblock, or the
 * selectable block that comes before it. `GardSelection.atStart` and `atEnd`
 * return a position outside a table at the document edge.
 */
export function getDocBoundary(context: GardSelection.Context, side: -1 | 1): GardSelection {
  const { doc } = context
  let found: GardSelection | undefined
  doc.iterate(0, doc.length, (node, pos) => {
    if (found && side < 0) return false
    if (node.isPlot && node.isTextblock) {
      found = GardSelection.cursor(side < 0 ? pos + 1 : pos + node.length - 1, side)
      return false
    }
    if (node.isPlot) return true
    if (node.type.isSelectable) found = GardSelection.node(pos, node)
    return false
  })
  return found ?? (side < 0 ? GardSelection.atStart(context) : GardSelection.atEnd(context))
}

function selectDocBoundary(direction: -1 | 1, extend: boolean): EditorCommand {
  return (state, dispatch) => {
    const boundary = getDocBoundary(state, direction)
    const selection = extend
      ? GardSelection.range(
          state.selection.anchor,
          direction < 0 ? boundary.from : boundary.to,
          boundary.headSide,
        )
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
