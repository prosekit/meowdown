import type { Wordgard } from 'wordgard/editor'

export interface CaretCoords {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * A dimensionless point: the fallback measurement of a hidden (font-size: 0)
 * syntax run. A real caret rect always has line height, and a block-context
 * line always has width. WebKit reports the point at the origin, Blink and
 * Gecko at the run's baseline.
 */
function isPointRect(rect: CaretCoords): boolean {
  return rect.left === rect.right && rect.top === rect.bottom
}

/**
 * `wg.coordsAtPos` that returns undefined instead of throwing on a detached
 * view or an out-of-range position, or returning a point rect. A position
 * whose `side` neighbor is hidden markdown syntax has no visible box on that
 * side and measures as a bogus dimensionless point.
 */
export function tryCoordsAtPos(wg: Wordgard, pos: number, side: -1 | 1): CaretCoords | undefined {
  if (!wg.connected || pos < 0 || pos > wg.state.doc.length) return undefined
  let coords: CaretCoords
  try {
    coords = wg.coordsAtPos(pos, side)
  } catch (error) {
    console.warn(`[meowdown] Failed to get caret coords at pos ${pos}:`, error)
    return undefined
  }
  return isPointRect(coords) ? undefined : coords
}
