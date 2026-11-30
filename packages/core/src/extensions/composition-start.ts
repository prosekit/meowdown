import { defineDOMEventHandler, definePlugin, union, type PlainExtension } from '@prosekit/core'
import { Plugin } from '@prosekit/pm/state'

/**
 * At the start of a textblock whose first text has marks, the browser puts
 * composition text inside the DOM of those marks, where it can be hidden.
 * When this extension is applied, a composition that starts there gets an
 * empty set of stored marks, so the view draws it before the marked text.
 */
export function defineCompositionStart(): PlainExtension {
  let active = false

  return union(
    defineDOMEventHandler('compositionstart', (view) => {
      const { selection, storedMarks } = view.state
      const { $from, empty } = selection
      if (empty && !storedMarks && $from.parentOffset === 0 && $from.nodeAfter?.marks.length) {
        active = true
        view.dispatch(view.state.tr.setStoredMarks([]))
      }
      return false
    }),
    defineDOMEventHandler('compositionend', () => {
      active = false
      return false
    }),
    definePlugin(
      new Plugin({
        props: {
          handleTextInput: (view, from, to, text) => {
            if (!active) return false

            // Safari commits a composition as a deletion and an insertion. The
            // deletion can leave a placeholder line break in the DOM.
            if (text === '\n') {
              view.dispatch(view.state.tr.delete(from, to))
              return true
            }

            // Chrome can drop the DOM selection after the first composition
            // input. The view finds the composition text through that selection.
            const selection = view.dom.ownerDocument.getSelection()
            if (selection?.rangeCount === 0) {
              const node = view.dom.querySelector('img.ProseMirror-separator')?.nextSibling
              if (node?.nodeType === 3) {
                selection.collapse(node, node.nodeValue?.length)
              }
            }
            return false
          },
        },
      }),
    ),
  )
}
