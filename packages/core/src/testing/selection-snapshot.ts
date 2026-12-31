import type { GardState } from 'wordgard/state'
import {
  BOX_DRAWINGS_HEAVY_VERTICAL,
  HEAVY_LEFT_POINTING_ANGLE_BRACKET_ORNAMENT,
  HEAVY_RIGHT_POINTING_ANGLE_BRACKET_ORNAMENT,
} from 'unicode-by-name'

const TEXT_CARET = BOX_DRAWINGS_HEAVY_VERTICAL
const SELECTION_START = HEAVY_LEFT_POINTING_ANGLE_BRACKET_ORNAMENT
const SELECTION_END = HEAVY_RIGHT_POINTING_ANGLE_BRACKET_ORNAMENT

function getCaretGlyph(_state: GardState): string {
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
