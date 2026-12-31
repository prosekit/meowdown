import type { VirtualElement } from '@floating-ui/dom'
import type { Wordgard } from 'wordgard/editor'

import { findAtomEdgeRect } from '../extensions/caret-rect.ts'
import { getHiddenRunAfter, getHiddenRunBefore } from '../extensions/hidden-run.ts'

import { tryCoordsAtPos, type CaretCoords } from './caret-coords.ts'
import type { PositionRange } from './range.ts'

export type { VirtualElement }

// A range edge against a hidden syntax run has no glyph of its own; the
// nearest visible glyph past the run's far end carries the line geometry.
// `side` points into the range, like `coordsAtPos`.
function tryHiddenRunCoords(wg: Wordgard, pos: number, side: -1 | 1): CaretCoords | undefined {
  if (side === 1) {
    const run = getHiddenRunAfter(wg.state, pos)
    return run && tryCoordsAtPos(wg, run.to, side)
  } else {
    const run = getHiddenRunBefore(wg.state, pos)
    return run && tryCoordsAtPos(wg, run.from, -1)
  }
}

/**
 * Measures the line box at one edge of a range. `side` points into the range,
 * like `coordsAtPos`.
 *
 * Measured outward, an edge that sits against hidden markdown syntax at a
 * block boundary has no visible neighbor and yields a bogus zero rect. An edge
 * touching an atom unit (image, wikilink, file) has no measurable glyph on
 * either side; its preview element is the visible geometry. An edge against
 * plain hidden syntax anchors on the visible glyph past the run.
 */
export function measureRangeEdge(wg: Wordgard, pos: number, side: -1 | 1): CaretCoords | undefined {
  return (
    tryCoordsAtPos(wg, pos, side) ??
    findAtomEdgeRect(wg, pos, side) ??
    tryHiddenRunCoords(wg, pos, side) ??
    tryCoordsAtPos(wg, pos, side === 1 ? -1 : 1)
  )
}

/**
 * Returns a Floating-UI virtual element tracking a document range.
 *
 * Positioning libraries re-measure asynchronously (resize observers, animation
 * frames), so a measurement can fire after the view is detached or the range
 * no longer resolves; those return the last known rect instead of throwing.
 */
export function getVirtualElementFromRange(wg: Wordgard, range: PositionRange): VirtualElement {
  let lastRect = new DOMRect(0, 0, 0, 0)
  const getBoundingClientRect = (): DOMRect => {
    if (!wg.connected) return lastRect
    const end = measureRangeEdge(wg, range.to, -1)
    // A collapsed range is one point. Measured from both sides at a soft wrap,
    // it would span the end of one line and the start of the next.
    const start = range.from === range.to ? end : measureRangeEdge(wg, range.from, 1)
    if (start == null || end == null) return lastRect
    const left = Math.min(start.left, end.left)
    const right = Math.max(start.right, end.right)
    const top = Math.min(start.top, end.top)
    const bottom = Math.max(start.bottom, end.bottom)
    lastRect = new DOMRect(left, top, right - left, bottom - top)
    return lastRect
  }
  return {
    getBoundingClientRect,
    getClientRects: () => [getBoundingClientRect()],
    contextElement: wg.contentDOM,
  }
}
