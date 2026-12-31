import type { Wordgard } from 'wordgard/editor'

import { getHiddenRunBefore, getHiddenRunAfter } from './caret-hidden.ts'

export interface CaretRect {
  left: number
  top: number
  height: number
}
export function findNativeCaretRect(view: Wordgard) {
  const selection = view.contentDOM.ownerDocument.getSelection()
  if (!selection?.rangeCount || !view.contentDOM.contains(selection.anchorNode)) return
  const range = selection.getRangeAt(0).cloneRange()
  range.collapse(true)
  return Array.from(range.getClientRects()).findLast((rect) => rect.height > 0)
}

export function findAtomRect(view: Wordgard, head: number) {
  const { node } = view.domAtPos(head)
  const parent = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)
  const container = parent?.closest('p,h1,h2,h3,h4,h5,h6') ?? parent
  for (const preview of container?.querySelectorAll<HTMLElement>('[data-md-preview]') ?? []) {
    const from = view.posAtDOM(preview, 0)
    const source = preview.nextElementSibling
    const to = from + (source?.textContent.length ?? 0)
    if (head !== from && head !== to) continue
    const fragments = preview.getClientRects()
    const end = head === to
    const rect = fragments[end ? fragments.length - 1 : 0]
    if (rect?.height)
      return { left: end ? rect.right : rect.left, top: rect.top, height: rect.height }
  }
}

export function measureCaret(view: Wordgard): CaretRect | undefined {
  const { state } = view
  const { head } = state.selection
  const block = state.doc.resolve(head).textblockParent
  if (!block) return
  const offset = head - block.start
  const text = block.node.textContent()
  const afterBreak = text[offset - 1] === '\n'
  const native = afterBreak ? undefined : findNativeCaretRect(view)
  if (!native || afterBreak) {
    const atom = findAtomRect(view, head)
    if (atom) return atom
  }
  let rect = native ?? view.coordsAtPos(head, afterBreak ? 1 : -1)
  if (!rect.height) {
    const before = getHiddenRunBefore(state, head)
    const after = getHiddenRunAfter(state, head)
    rect = view.coordsAtPos(before?.from ?? after?.to ?? head, before ? -1 : 1)
  }
  if (rect.height <= 0) return
  return { left: rect.left, top: rect.top - rect.height * 0.1, height: rect.height * 1.2 }
}

export function measureRangeEdge(view: Wordgard, pos: number, side: -1 | 1) {
  const direct = view.coordsAtPos(pos, side)
  if (direct.height > 0) return direct
  const atom = findAtomRect(view, pos)
  if (atom) return new DOMRect(atom.left, atom.top, 0, atom.height)
  const edge =
    side === 1 ? getHiddenRunAfter(view.state, pos)?.to : getHiddenRunBefore(view.state, pos)?.from
  if (edge != null) {
    const visible = view.coordsAtPos(edge, side)
    if (visible.height > 0) return visible
  }
  return view.coordsAtPos(pos, side === 1 ? -1 : 1)
}
