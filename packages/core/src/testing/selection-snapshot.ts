import type { GardState } from 'wordgard/state'
import {
  BOX_DRAWINGS_HEAVY_VERTICAL,
  HEAVY_LEFT_POINTING_ANGLE_BRACKET_ORNAMENT,
  HEAVY_RIGHT_POINTING_ANGLE_BRACKET_ORNAMENT,
  LEFT_SQUARE_BRACKET_LOWER_CORNER,
  RIGHT_SQUARE_BRACKET_LOWER_CORNER,
} from 'unicode-by-name'

import { getCaretTail } from '../extensions/hidden-run.ts'
import { getMarkMode } from '../extensions/mark-mode-config.ts'

const TEXT_CARET = BOX_DRAWINGS_HEAVY_VERTICAL
const TEXT_CARET_TAIL_LEFT = RIGHT_SQUARE_BRACKET_LOWER_CORNER
const TEXT_CARET_TAIL_RIGHT = LEFT_SQUARE_BRACKET_LOWER_CORNER
const SELECTION_START = HEAVY_LEFT_POINTING_ANGLE_BRACKET_ORNAMENT
const SELECTION_END = HEAVY_RIGHT_POINTING_ANGLE_BRACKET_ORNAMENT

// The caret glyph mirrors the rendered virtual caret: in hide mode a caret at
// a hidden run boundary carries a typing-affinity tail.
function getCaretGlyph(state: GardState): string {
  if (getMarkMode(state) !== 'hide') return TEXT_CARET
  const tail = getCaretTail(state, state.selection.from)
  if (tail === 'left') return TEXT_CARET_TAIL_LEFT
  if (tail === 'right') return TEXT_CARET_TAIL_RIGHT
  return TEXT_CARET
}

/**
 * Render the document's text with the selection drawn in.
 */
export function getSelectionSnapshot(state: GardState): string {
  const { doc, selection } = state
  const { from, to } = selection
  const end = doc.contentLength

  if (from === to) {
    return (
      doc.textContent({ to: from }) + getCaretGlyph(state) + doc.textContent({ from: to, to: end })
    )
  } else {
    return (
      doc.textContent({ to: from }) +
      SELECTION_START +
      doc.textContent({ from, to }) +
      SELECTION_END +
      doc.textContent({ from: to, to: end })
    )
  }
}
