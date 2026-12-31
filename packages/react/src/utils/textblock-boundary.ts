import type { Pos } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'

export type TextblockDirection = 'up' | 'down' | 'left' | 'right' | 'forward' | 'backward'

function getContentRects(view: Wordgard, textblock: Pos.Plot): DOMRect[] {
  const start = view.domAtPos(textblock.start, 1)
  const end = view.domAtPos(textblock.end, -1)
  const range = view.contentDOM.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  return [...range.getClientRects()]
}

function isAtVerticalBoundary(view: Wordgard, direction: 'up' | 'down'): boolean {
  const { state } = view
  const { from, to, empty, headSide } = state.selection
  const pos = direction === 'up' ? from : to
  const textblock = state.doc.resolve(pos).textblockParent
  if (!textblock) return true
  const caret = view.coordsAtPos(pos, empty ? headSide : direction === 'up' ? 1 : -1)
  // Based on `endOfTextblockVertical`:
  // https://github.com/ProseMirror/prosemirror-view/blob/1.41.4/src/domcoords.ts#L433
  return getContentRects(view, textblock).every((box) => {
    if (box.bottom <= box.top + 1) return true
    return direction === 'up'
      ? caret.top - box.top <= (box.bottom - caret.top) * 2
      : box.bottom - caret.bottom <= (caret.bottom - box.top) * 2
  })
}

function isAtHorizontalBoundary(view: Wordgard, forward: boolean): boolean {
  const { state } = view
  const textblock = state.doc.resolve(state.selection.head).textblockParent
  if (!textblock) return false
  const next = state.selection.nextNormalCursor(state, forward)
  return !next || next.head < textblock.start || next.head > textblock.end
}

/**
 * Whether a caret move in this direction leaves the textblock that holds the
 * selection.
 */
export function isAtTextblockBoundary(view: Wordgard, direction: TextblockDirection): boolean {
  const { state } = view
  const { head } = state.selection
  switch (direction) {
    case 'up':
    case 'down':
      return isAtVerticalBoundary(view, direction)
    case 'left':
    case 'right':
      return isAtHorizontalBoundary(view, (direction === 'right') === state.textLTR)
    case 'backward':
      return state.doc.resolve(head).textblockParent?.start === head
    case 'forward':
      return state.doc.resolve(head).textblockParent?.end === head
  }
}
