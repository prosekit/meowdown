import {
  isReferenceDefinitionNode,
  isNodeOfType,
  serializeClipboardSelection,
  type MarkMode,
} from '@meowdown/core'
import { Fragment, type ProseMirrorNode } from '@prosekit/pm/model'
import { AllSelection, Selection, TextSelection } from '@prosekit/pm/state'

import {
  ATOM_VIEW_CLASS,
  MATH_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'

import styles from './code-block-view.module.css'

const previews = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const blocks = `p,h1,h2,h3,h4,h5,h6,pre[data-code-block],hr,.${styles.Preview}`

const editing = '[contenteditable]:not([contenteditable=false])'
const atoms = `.${ATOM_VIEW_CLASS}, .${MATH_VIEW_CLASS}`

function hasContent(range: Range) {
  const ancestor = range.commonAncestorContainer
  const walker = ancestor.ownerDocument?.createTreeWalker(
    ancestor,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  )
  if (!walker) return true
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!range.intersectsNode(node)) continue
    if (node instanceof Element) {
      if (node.matches(`img,video,canvas,svg,br,hr,input,textarea,.ProseMirror,${editing}`))
        return true
    } else if (node.textContent?.trim() && !node.parentElement?.closest('script,style')) return true
  }
  return false
}

function splitsAtom(container: Node, offset: number) {
  const element = container instanceof Element ? container : container.parentElement
  const atom = element?.closest(atoms)
  if (!atom) return false
  if (element?.closest(previews)) return true
  const boundary = atom.ownerDocument.createRange()
  boundary.selectNodeContents(atom)
  boundary.setEnd(container, offset)
  const { text, end } = readBlock(atom, boundary)
  return end !== 0 && end !== text.length
}

function ownsRange(root: HTMLElement, range: Range) {
  if (
    splitsAtom(range.startContainer, range.startOffset) ||
    splitsAtom(range.endContainer, range.endOffset)
  )
    return false
  if (root.parentElement?.closest(`.ProseMirror,${editing}`)) return false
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
    `.${ATOM_VIEW_CLASS}:not(:has(.${ATOM_VIEW_PREVIEW_CLASS})),.ProseMirror,${editing},[data-list-collapsed] > .list-content > :nth-child(n+2)`,
  )) {
    if (range.intersectsNode(child)) return false
  }
  return true
}

function readBlock(element: Element, range: Range) {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let text = ''
  let start = 0
  let end = 0
  while (walker.nextNode()) {
    const child = walker.currentNode
    if (child.parentElement?.closest(previews)) continue
    const value = child.textContent ?? ''
    if (child === range.startContainer) start += range.startOffset
    else if (range.comparePoint(child, 0) < 0) start += value.length
    if (child === range.endContainer) end += range.endOffset
    else if (range.comparePoint(child, 0) <= 0) end += value.length
    text += value
  }
  return { text, start, end }
}

type ParseInline = (text: string) => ProseMirrorNode[]

function readSelection(
  root: HTMLElement,
  range: Range,
  doc: ProseMirrorNode,
  singleParagraph: boolean,
  parse: ParseInline,
) {
  const elements = Array.from(root.querySelectorAll(blocks)).filter((element) => {
    return !element.closest(previews) && !element.parentElement?.closest(`.${styles.Preview}`)
  })
  let index = 0
  let from: number | undefined
  let to: number | undefined
  let valid = true
  function visit(node: ProseMirrorNode, pos: number): ProseMirrorNode {
    if (!node.isTextblock && !node.isLeaf) {
      const children: ProseMirrorNode[] = []
      let childPos = pos + 1
      node.forEach((child, _offset, index) => {
        if (
          isNodeOfType(child, 'htmlComment') ||
          (!singleParagraph && isReferenceDefinitionNode(child, node, index))
        )
          return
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
    const { text, start, end } = readBlock(element, range)
    if (
      text !== node.textContent ||
      element.getClientRects().length === 0 ||
      element.classList.contains(styles.Preview)
    )
      valid = false
    from ??= pos + 1 + start
    to = pos + 1 + end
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

type CopySelection = (range: Range) => { text: string; html: string } | undefined
const views = new WeakMap<Document, Map<HTMLElement, CopySelection>>()

function copy(event: ClipboardEvent) {
  if (!event.clipboardData || event.defaultPrevented || !(event.currentTarget instanceof Document))
    return
  if (event.target instanceof Element && event.target.closest(`input,textarea,${editing}`)) return
  const owner = event.currentTarget
  const selection = owner.getSelection()
  const registered = views.get(owner)
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1 || !registered) return
  const range = selection.getRangeAt(0)
  let view: HTMLElement | undefined
  for (const root of registered.keys()) {
    if (!range.intersectsNode(root)) continue
    if (view) return
    view = root
  }
  if (!view || !ownsRange(view, range)) return
  const data = registered.get(view)?.(range)
  if (!data) return
  event.clipboardData.setData('text/plain', data.text)
  event.clipboardData.setData('text/html', data.html)
  event.preventDefault()
}

export function registerViewCopy(
  root: HTMLElement,
  doc: ProseMirrorNode,
  mode: MarkMode,
  singleParagraph: boolean,
  parse: ParseInline,
) {
  const owner = root.ownerDocument
  const registered = views.get(owner) ?? new Map<HTMLElement, CopySelection>()
  if (registered.size === 0) {
    views.set(owner, registered)
    owner.addEventListener('copy', copy)
  }
  registered.set(root, (range) => {
    const selected = readSelection(root, range, doc, singleParagraph, parse)
    return selected && serializeClipboardSelection(selected, mode)
  })
  return () => {
    registered.delete(root)
    if (registered.size === 0) owner.removeEventListener('copy', copy)
  }
}
