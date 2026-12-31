import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { Priority, withPriority } from '../editor.ts'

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

function canMoveVertically(wg: Wordgard, direction: 1 | -1): boolean {
  const { selection } = wg.state
  if (selection instanceof GardSelection.Text && !selection.empty) {
    return true
  }
  const moved = wg.moveVertically(selection, direction > 0, undefined, true)
  return moved != null && !moved.eqPos(selection)
}

/**
 * Call `onExitBoundary` when an arrow key press would leave the document boundary.
 */
export function defineExitBoundaryHandler(
  getExitBoundaryHandler?: (state: GardState) => ExitBoundaryHandler | undefined,
): GardState.Extension {
  return withPriority(
    Wordgard.domEventHandler('keydown', (event, wg) => {
      const handler = getExitBoundaryHandler?.(wg.state)
      if (!handler) return false
      if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
        return false
      }

      const dir = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : undefined
      if (!dir) return false

      if (canMoveVertically(wg, dir)) return false
      const result = handler({ direction: dir < 0 ? 'up' : 'down', event })
      if (result === false) return false
      return true
    }),
    Priority.low,
  )
}
