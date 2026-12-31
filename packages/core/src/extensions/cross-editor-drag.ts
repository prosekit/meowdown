import type { Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { union } from '../editor.ts'

interface ActiveDrag {
  from: number
  to: number
  doc: Plot.Doc
}

const activeDrags = new WeakMap<Wordgard, ActiveDrag>()

/**
 * Remove the content that a finished drag moved out of `wg`. `dropEffect` is
 * the value the drag source reads on `dragend`.
 *
 * @internal
 */
export function removeMovedContent(wg: Wordgard, dropEffect: string | undefined): void {
  const dragging = activeDrags.get(wg)
  activeDrags.delete(wg)
  if (!dragging || dropEffect !== 'move') return
  if (wg.state.doc !== dragging.doc) return
  if (wg.contentDOM.getAttribute('contenteditable') === 'false') return

  wg.dispatch({
    changes: { from: dragging.from, to: dragging.to },
    userEvent: 'delete.drop',
  })
}

export function defineCrossEditorDrag(): GardState.Extension {
  return union(
    Wordgard.domEventObserver('dragstart', (_event, wg) => {
      const { selection, doc } = wg.state
      if (selection.empty) return
      activeDrags.set(wg, { from: selection.from, to: selection.to, doc })
    }),
    Wordgard.dropHandler.of((wg) => {
      // Internal drops are handled by Wordgard itself; clear the pending cross-editor drag.
      activeDrags.delete(wg)
      return false
    }),
    Wordgard.Plugin.define((wg) => {
      const ownerDocument = wg.dom.ownerDocument
      const handleDragEnd = (event: DragEvent) => {
        removeMovedContent(wg, event.dataTransfer?.dropEffect)
      }
      ownerDocument.addEventListener('dragend', handleDragEnd)
      const cleanup = () => {
        activeDrags.delete(wg)
        ownerDocument.removeEventListener('dragend', handleDragEnd)
      }
      return { disconnect: cleanup, remove: cleanup }
    }),
  )
}
