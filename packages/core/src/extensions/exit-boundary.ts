import { KeyBinding, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState } from 'wordgard/state'

import { tryCoordsAtPos } from '../utils/caret-coords.ts'

/**
 * Payload for {@link ExitBoundaryHandler}.
 */
export interface ExitBoundaryOptions {
  /**
   * The boundary the caret would leave: `up` at the document start, `down` at the end.
   */
  direction: 'up' | 'down'
  /**
   * The originating arrow key press.
   */
  event: KeyboardEvent
}

/**
 * Called when an arrow key press would move the caret past the document
 * boundary. Return `false` to let the editor handle the key normally; any
 * other return value consumes it.
 */
export type ExitBoundaryHandler = (options: ExitBoundaryOptions) => boolean | void

// The two positions around a hidden run share one visual point, so vertical
// motion can return the twin of the position it started from.
function isOnSameLine(wg: Wordgard, start: GardSelection, target: GardSelection): boolean {
  const startBlock = wg.state.doc.resolve(start.head).textblockParent
  const targetBlock = wg.state.doc.resolve(target.head).textblockParent
  if (!startBlock || startBlock.start !== targetBlock?.start) return false
  const from = tryCoordsAtPos(wg, start.head, start.headSide)
  const to = tryCoordsAtPos(wg, target.head, target.headSide)
  if (!from || !to) return false
  const center = (to.top + to.bottom) / 2
  return center > from.top && center < from.bottom
}

/**
 * Whether pressing an arrow in `forward` direction can still move the selection
 * within the document. When it cannot, the caret is at the document boundary.
 */
function canMoveVertically(wg: Wordgard, forward: boolean): boolean {
  const { state } = wg
  let { selection } = state
  if (selection instanceof GardSelection.Node) {
    const edge = forward ? selection.to : selection.from
    const beside = GardSelection.near(state, edge, forward ? -1 : 1)
    // The caret first moves to the block position beside the selected node.
    if (!state.doc.resolve(beside.head).parent.node.inlineContent) return true
    selection = GardSelection.cursor(edge)
  }
  // A non-empty selection collapses toward the arrow, so the caret moves.
  if (!selection.empty) return true
  const target = wg.moveVertically(selection, forward, undefined, true)
  return target != null && !isOnSameLine(wg, selection, target)
}

interface LastKeyDown extends Wordgard.Plugin.Value {
  event: KeyboardEvent | undefined
}

// A key binding receives no event, and its precedence is what lets an open menu
// take the arrow keys first. An observer runs before every key binding.
const keyDownPlugin = /* @__PURE__ */ Wordgard.Plugin.define(
  (): LastKeyDown => ({ event: undefined }),
  (plugin) => {
    return plugin.eventObserver('keydown', (event, _wg, lastKeyDown) => {
      lastKeyDown.event = event
    })
  },
)

/**
 * Call `onExitBoundary` when an arrow key press would leave the document boundary.
 */
export function defineExitBoundaryHandler(
  getExitBoundaryHandler?: (state: GardState) => ExitBoundaryHandler | undefined,
): GardState.Extension {
  const exitBoundary = (wg: Wordgard, direction: 'up' | 'down'): boolean => {
    const handler = getExitBoundaryHandler?.(wg.state)
    const event = wg.plugin(keyDownPlugin)?.event
    if (!handler || !event) return false
    if (canMoveVertically(wg, direction === 'down')) return false
    return handler({ direction, event }) !== false
  }
  return [
    keyDownPlugin.extension,
    GardState.prec.low([
      KeyBinding.of({ key: 'ArrowUp', run: (wg) => exitBoundary(wg, 'up') }).extension,
      KeyBinding.of({ key: 'ArrowDown', run: (wg) => exitBoundary(wg, 'down') }).extension,
    ]),
  ]
}
