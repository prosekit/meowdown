import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

function isPointRect(rect: DOMRect): boolean {
  return rect.left === rect.right && rect.top === rect.bottom
}

/**
 * Fallback scroll handler when a caret sits on an atom mark view boundary
 * whose native coordinates collapse to a dimensionless point.
 */
export function defineScrollToSelection(): GardState.Extension {
  return Wordgard.scrollHandler.of((wg, target) => {
    try {
      const rect = wg.coordsAtPos(target.from, 1)
      if (!isPointRect(rect)) return false
    } catch {
      // Fall through to DOM element scrolling below.
    }

    try {
      const { node } = wg.domAtPos(target.from, 1)
      const elt = node instanceof Element ? node : node.parentElement
      if (elt) {
        elt.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        return true
      }
    } catch {
      // Let Wordgard's default scroll handler try.
    }

    return false
  })
}
