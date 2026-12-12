import {
  isReferenceDefinitionNode,
  serializeClipboardSelection,
  type MarkMode,
} from '@meowdown/core'
import { Fragment, type ProseMirrorNode } from '@prosekit/pm/model'
import { AllSelection, Selection, TextSelection } from '@prosekit/pm/state'

import { ATOM_VIEW_PREVIEW_CLASS, MATH_VIEW_PREVIEW_CLASS } from '../class-names.ts'

const previews = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const blocks = 'p,h1,h2,h3,h4,h5,h6,pre[data-code-block],hr'

function hasContent(range: Range) {
  const fragment = range.cloneContents()
  for (const element of fragment.querySelectorAll('script,style')) element.remove()
  return (
    !!fragment.textContent?.trim() ||
    !!fragment.querySelector(
      'img,video,canvas,svg,hr,input,textarea,.ProseMirror,[contenteditable=true]',
    )
  )
}

function ownsRange(root: HTMLElement, range: Range) {
  if (!range.intersectsNode(root)) return false
  if (!root.contains(range.startContainer)) {
    const before = range.cloneRange()
    before.setEndBefore(root)
    if (hasContent(before)) return false
  }
  if (!root.contains(range.endContainer)) {
    const after = range.cloneRange()
    after.setStartAfter(root)
    if (hasContent(after)) return false
  }
  for (const child of root.querySelectorAll(
    '.ProseMirror,[contenteditable=true],[data-list-collapsed] > .list-content > :nth-child(n+2)',
  )) {
    if (range.intersectsNode(child)) return false
  }
  return true
}

function sourceText(range: Range) {
  const fragment = range.cloneContents()
  for (const element of fragment.querySelectorAll(previews)) element.remove()
  return fragment.textContent ?? ''
}

function offset(element: Element, container: Node, index: number, fallback: number) {
  if (!element.contains(container)) return fallback
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  range.setEnd(container, index)
  return sourceText(range).length
}

type ParseInline = (text: string) => ProseMirrorNode[]

function readSelection(
  root: HTMLElement,
  range: Range,
  doc: ProseMirrorNode,
  singleParagraph: boolean,
  parse: ParseInline,
) {
  const elements = Array.from(root.querySelectorAll(blocks)).filter(
    (element) => !element.closest(previews),
  )
  let index = 0
  let from: number | undefined
  let to: number | undefined
  let valid = true
  function visit(node: ProseMirrorNode, pos: number): ProseMirrorNode {
    if (!node.isTextblock && !node.isLeaf) {
      const children: ProseMirrorNode[] = []
      let childPos = pos + 1
      node.forEach((child, _offset, index) => {
        if (!singleParagraph && isReferenceDefinitionNode(child, node, index)) return
        const projected = visit(child, childPos)
        children.push(projected)
        childPos += projected.nodeSize
      })
      return node.copy(Fragment.from(children))
    }
    const element = elements[index++]
    if (!element) {
      valid = false
      return node
    }
    if (!range.intersectsNode(element)) return node
    if (!node.isTextblock) {
      from ??= pos
      to = pos + node.nodeSize
      return node
    }
    const original = root.ownerDocument.createRange()
    original.selectNodeContents(element)
    if (sourceText(original) !== node.textContent || element.getClientRects().length === 0)
      valid = false
    from ??= pos + 1 + offset(element, range.startContainer, range.startOffset, 0)
    to = pos + 1 + offset(element, range.endContainer, range.endOffset, node.content.size)
    return node.type.spec.code || !node.textContent
      ? node
      : node.copy(Fragment.from(parse(node.textContent)))
  }
  const marked = visit(doc, -1)
  if (!valid || index !== elements.length || from == null || to == null || from >= to) return
  if (from === Selection.atStart(marked).from && to === Selection.atEnd(marked).to)
    return new AllSelection(marked)
  if (!marked.resolve(from).parent.inlineContent || !marked.resolve(to).parent.inlineContent) return
  return TextSelection.create(marked, from, to)
}

export function registerViewCopy(
  root: HTMLElement,
  doc: ProseMirrorNode,
  mode: MarkMode,
  singleParagraph: boolean,
  parse: ParseInline,
) {
  const owner = root.ownerDocument
  function copy(event: ClipboardEvent) {
    if (!event.clipboardData || event.defaultPrevented) return
    if (
      event.target instanceof Element &&
      event.target.closest('input,textarea,[contenteditable=true]')
    )
      return
    const selection = owner.getSelection()
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return
    const range = selection.getRangeAt(0)
    if (!ownsRange(root, range)) return
    for (const endpoint of [range.startContainer, range.endContainer]) {
      if (endpoint.parentElement?.closest(previews)) return
    }
    const selected = readSelection(root, range, doc, singleParagraph, parse)
    if (!selected) return
    const { text, html } = serializeClipboardSelection(selected, mode)
    event.clipboardData.setData('text/plain', text)
    event.clipboardData.setData('text/html', html)
    event.preventDefault()
  }
  owner.addEventListener('copy', copy)
  return () => owner.removeEventListener('copy', copy)
}
