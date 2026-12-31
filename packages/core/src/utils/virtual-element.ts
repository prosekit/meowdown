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
 */
export function getVirtualElementFromRange(wg: Wordgard, range: PositionRange): VirtualElement {
  let lastRect = new DOMRect(0, 0, 0, 0)
  const getBoundingClientRect = (): DOMRect => {
    if (!wg.dom.isConnected) return lastRect
    const end = measureRangeEdge(wg, range.to, -1)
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
    contextElement: wg.dom,
  }
}
