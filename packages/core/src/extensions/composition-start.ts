import { defineDOMEventHandler, definePlugin, union, type PlainExtension } from '@prosekit/core'
import type { ResolvedPos } from '@prosekit/pm/model'
import { Plugin } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import { isAfterLineBreak } from '../utils/line-break.ts'

function isAtLineStart($pos: ResolvedPos): boolean {
  return $pos.parentOffset === 0 || isAfterLineBreak($pos)
}

function isSelectionLostOrUneditable(selection: Selection): boolean {
  if (selection.rangeCount === 0) return true
  const { focusNode } = selection
  if (focusNode == null) return true
  const element = focusNode instanceof HTMLElement ? focusNode : focusNode.parentElement
  return !element?.isContentEditable
}

function recoverCompositionSelection(view: EditorView): void {
  const selection = view.dom.ownerDocument.getSelection()
  if (selection && isSelectionLostOrUneditable(selection)) {
    const node = view.dom.querySelector('img.ProseMirror-separator[mark-placeholder]')?.nextSibling
    if (node?.nodeType === 3) {
      selection.collapse(node, node.nodeValue?.length)
    }
  }
}

/**
 * At the start of a line whose first text has marks, the browser puts
 * composition text inside the DOM of those marks, where it can be hidden.
 * When this extension is applied, a composition that starts there gets
 * explicit stored marks, so the view draws it before the marked text.
 */
export function defineCompositionStart(): PlainExtension {
  let active = false

  return union(
    defineDOMEventHandler('compositionstart', (view) => {
      const { selection, storedMarks } = view.state
      const { $from, empty } = selection
      if (empty && isAtLineStart($from) && $from.nodeAfter?.marks.length) {
        active = true
        if (!storedMarks) {
          const marks = $from.parentOffset === 0 ? [] : $from.marks()
          view.dispatch(view.state.tr.setStoredMarks(marks))
        }
      }
      return false
    }),
    defineDOMEventHandler('compositionend', () => {
      active = false
      return false
    }),
    definePlugin(
      new Plugin({
        view: (view) => {
          const controller = new AbortController()
          // Chrome can drop the DOM selection or place it inside uneditable
          // content after the first composition input. The view finds the
          // composition text through that selection, and reads it before
          // any input handler on the editor runs.
          view.dom.ownerDocument.addEventListener(
            'input',
            () => {
              if (active) recoverCompositionSelection(view)
            },
            { capture: true, signal: controller.signal },
          )
          return { destroy: () => controller.abort() }
        },
        props: {
          handleTextInput: (view, from, to, text) => {
            if (!active) return false

            // Safari commits a composition as a deletion and an insertion. The
            // deletion can leave a placeholder line break in the DOM.
            if (text === '\n') {
              view.dispatch(view.state.tr.delete(from, to))
              return true
            }

            return false
          },
        },
      }),
    ),
  )
}
