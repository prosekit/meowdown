import { defaultBlockAt, definePlugin, type PlainExtension } from '@prosekit/core'
import type { ProseMirrorNode } from '@prosekit/pm/model'
import { Plugin, PluginKey, Selection, TextSelection } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import { isNodeOfType } from './node-names.ts'

const clickBelowKey = new PluginKey('meowdown-click-below')

// A plain textblock already takes the caret from a click below it.
function acceptsCaretAtEnd(node: ProseMirrorNode): boolean {
  return node.isTextblock && !node.type.spec.code
}

function isPositionHidden(view: EditorView, pos: number): boolean {
  const { node } = view.domAtPos(pos)
  const element = node instanceof Element ? node : node.parentElement
  return !element || element.getClientRects().length === 0
}

function findLastShownSelection(view: EditorView): Selection | undefined {
  const { doc } = view.state
  let selection: Selection | null = Selection.atEnd(doc)
  while (selection && isPositionHidden(view, selection.head)) {
    selection = Selection.findFrom(doc.resolve(selection.$head.before()), -1, true)
  }
  return selection ?? undefined
}

function handleMouseDown(view: EditorView, event: MouseEvent): boolean {
  // A press on any block targets that block's DOM. Only a press on the
  // editor's own box (its padding, the gaps between blocks, the space below
  // them) targets the editor element.
  if (event.target !== view.dom) return false
  if (event.button !== 0 || !view.editable) return false

  const { doc } = view.state
  const lastBlock = doc.lastChild
  if (!lastBlock || acceptsCaretAtEnd(lastBlock)) return false

  // An empty bottom line, such as a fresh bullet, already takes the native caret.
  let bottom: ProseMirrorNode | null = lastBlock
  while (bottom && !bottom.isTextblock && !isNodeOfType(bottom, 'table')) bottom = bottom.lastChild
  if (bottom && bottom.content.size === 0 && acceptsCaretAtEnd(bottom)) {
    // A folded list hides its empty bottom line, so the caret goes to the end
    // of the last line that is shown.
    if (!isPositionHidden(view, Selection.atEnd(doc).head)) return false
    const selection = findLastShownSelection(view)
    if (!selection) return false
    event.preventDefault()
    view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
    view.focus()
    return true
  }

  const lastBlockDOM = view.nodeDOM(doc.content.size - lastBlock.nodeSize)
  if (!(lastBlockDOM instanceof HTMLElement)) return false
  if (event.clientY <= lastBlockDOM.getBoundingClientRect().bottom) return false

  const block = defaultBlockAt(doc.contentMatchAt(doc.childCount))?.createAndFill()
  if (!block) return false

  event.preventDefault()
  const end = doc.content.size
  const tr = view.state.tr.insert(end, block)
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1)).scrollIntoView())
  view.focus()
  return true
}

/**
 * A press below the last block appends an empty paragraph and puts the caret
 * in it, when that block would otherwise keep the caret inside itself and
 * does not end in an empty line.
 */
export function defineClickBelow(): PlainExtension {
  return definePlugin(
    new Plugin({
      key: clickBelowKey,
      props: { handleDOMEvents: { mousedown: handleMouseDown } },
    }),
  )
}
