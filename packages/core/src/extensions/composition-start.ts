import { Mark, type Pos } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { union } from '../editor.ts'
import { isLineBreakLeaf } from '../schema/index.ts'

function isAtLineStart(resolved: Pos): boolean {
  if (resolved.pos === resolved.parent.start) return true
  return resolved.nodeBefore != null && isLineBreakLeaf(resolved.nodeBefore)
}

function isSelectionLostOrUneditable(selection: Selection): boolean {
  if (selection.rangeCount === 0) return true
  const { focusNode } = selection
  if (focusNode == null) return true
  const element = focusNode instanceof HTMLElement ? focusNode : focusNode.parentElement
  return !element?.isContentEditable
}

/**
 * At the start of a line whose first text has marks, the browser puts
 * composition text inside the DOM of those marks, where it can be hidden.
 * When this extension is applied, a composition that starts there gets
 * explicit stored marks, so the view draws it before the marked text.
 */
export function defineCompositionStart(): GardState.Extension {
  let active = false

  return union(
    Wordgard.domEventHandler('compositionstart', (_event, wg) => {
      const { selection, doc } = wg.state
      if (!(selection instanceof GardSelection.Text) || !selection.empty) return false
      const resolved = doc.resolve(selection.from)
      if (isAtLineStart(resolved) && resolved.nodeAfter?.marks.length) {
        active = true
        if (!selection.marks) {
          const marks = resolved.pos === resolved.parent.start ? Mark.none : resolved.marks()
          wg.dispatch({
            selection: GardSelection.Text.create({
              anchor: selection.anchor,
              head: selection.head,
              marks,
            }),
          })
        }
      }
      return false
    }),
    Wordgard.domEventHandler('compositionend', () => {
      active = false
      return false
    }),
    Wordgard.domEventHandler('beforeinput', (event, wg) => {
      if (!active) return false

      // Safari commits a composition as a deletion and an insertion. The
      // deletion can leave a placeholder line break in the DOM.
      if (event.data === '\n' && !wg.state.selection.empty) {
        const { from, to } = wg.state.selection
        wg.dispatch({ changes: { from, to } })
        event.preventDefault()
        return true
      }

      // Chrome can drop the DOM selection or place it inside uneditable
      // content after the first composition input.
      const domSelection = wg.dom.ownerDocument.getSelection()
      if (domSelection && isSelectionLostOrUneditable(domSelection)) {
        wg.focus()
      }
      return false
    }),
  )
}
