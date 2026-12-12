import {
  isNodeOfType,
  isReferenceDefinitionNode,
  serializeClipboardSelection,
  type MarkMode,
} from '@meowdown/core'
import { Fragment, type ProseMirrorNode } from '@prosekit/pm/model'
import { AllSelection, Selection, TextSelection } from '@prosekit/pm/state'

import { ATOM_VIEW_PREVIEW_CLASS, MATH_VIEW_PREVIEW_CLASS } from '../class-names.ts'

import styles from './code-block-view.module.css'

const PREVIEW_SELECTOR = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const EDITABLE_SELECTOR = '.ProseMirror, [contenteditable]:not([contenteditable=false])'
/**
 * The elements `MarkdownView` renders for a textblock or a leaf block, in
 * document order.
 */
const BLOCK_SELECTOR = `p, h1, h2, h3, h4, h5, h6, pre[data-code-block], hr, .${styles.Preview}`
const REPLACED_SELECTOR = 'img, video, canvas, svg, br, hr, input, textarea'

type ParseInline = (text: string) => ProseMirrorNode[]

function hasCopyableContent(range: Range, ownerDocument: Document): boolean {
  const walker = ownerDocument.createTreeWalker(
    range.commonAncestorContainer,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  )
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!range.intersectsNode(node)) continue
    if (node instanceof Element) {
      if (node.matches(REPLACED_SELECTOR)) return true
    } else if (node.textContent?.trim() && !node.parentElement?.closest('script, style')) {
      return true
    }
  }
  return false
}

/**
 * Whether `range` selects content of `root` and nothing else.
 */
function isOwnRange(root: HTMLElement, range: Range): boolean {
  if (!range.intersectsNode(root) || root.parentElement?.closest(EDITABLE_SELECTOR)) return false
  if (!root.contains(range.startContainer)) {
    const before = range.cloneRange()
    before.setEndBefore(root)
    if (hasCopyableContent(before, root.ownerDocument)) return false
  }
  if (!root.contains(range.endContainer)) {
    const after = range.cloneRange()
    after.setStartAfter(root)
    if (hasCopyableContent(after, root.ownerDocument)) return false
  }
  return true
}

/**
 * The text of `element` without its previews, and where `range` starts and
 * ends in that text.
 */
function getTextOffsets(
  element: Element,
  range: Range,
): { text: string; start: number; end: number } {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let text = ''
  let start = 0
  let end = 0
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node.parentElement?.closest(PREVIEW_SELECTOR)) continue
    const value = node.textContent ?? ''
    if (node === range.startContainer) start += range.startOffset
    else if (range.comparePoint(node, 0) < 0) start += value.length
    if (node === range.endContainer) end += range.endOffset
    else if (range.comparePoint(node, 0) <= 0) end += value.length
    text += value
  }
  return { text, start, end }
}

function isOutsidePreview(element: Element): boolean {
  return !element.closest(PREVIEW_SELECTOR) && !element.parentElement?.closest(`.${styles.Preview}`)
}

/**
 * Map `range` to a selection in a copy of `doc` that holds only what the view
 * renders, with inline marks on the selected textblocks.
 */
function mapRangeToSelection(
  root: HTMLElement,
  range: Range,
  doc: ProseMirrorNode,
  singleParagraph: boolean,
  parseInline: ParseInline,
): Selection | undefined {
  const elements = Array.from(root.querySelectorAll(BLOCK_SELECTOR)).filter(isOutsidePreview)
  let elementIndex = 0
  let from: number | undefined
  let to: number | undefined
  let isMapped = true

  const projectNode = (node: ProseMirrorNode, pos: number): ProseMirrorNode => {
    if (!node.isTextblock && !node.isLeaf) {
      const children: ProseMirrorNode[] = []
      let childPos = pos + 1
      node.forEach((child, _offset, index) => {
        const isRendered =
          !isNodeOfType(child, 'htmlComment') &&
          (singleParagraph || !isReferenceDefinitionNode(child, node, index))
        if (!isRendered) return
        const projected = projectNode(child, childPos)
        children.push(projected)
        childPos += projected.nodeSize
      })
      return node.copy(Fragment.from(children))
    }

    const element = elements.at(elementIndex++)
    if (element == null) {
      isMapped = false
      return node
    }
    if (!range.intersectsNode(element)) return node
    // A collapsed list hides the blocks after its first child.
    if (element.getClientRects().length === 0) isMapped = false
    if (!node.isTextblock || element.matches(`.${styles.Preview}`)) {
      from ??= pos
      to = pos + node.nodeSize
      return node
    }

    const { text, start, end } = getTextOffsets(element, range)
    if (text !== node.textContent) isMapped = false
    // A range that ends at the start of a block selects nothing in it.
    if (from != null && end === 0) return node
    from ??= pos + 1 + start
    to = pos + 1 + end
    if (node.type.spec.code || !text) return node
    return node.copy(Fragment.from(parseInline(text)))
  }

  // The document node has no opening token, so its content starts at 0.
  doc = projectNode(doc, -1)
  if (!isMapped || elementIndex !== elements.length || from == null || to == null || from >= to) {
    return
  }
  const isInline = doc.childCount === 1 && isNodeOfType(doc.child(0), 'paragraph')
  if (!isInline && from === Selection.atStart(doc).from && to === Selection.atEnd(doc).to) {
    return new AllSelection(doc)
  }
  const selection = TextSelection.between(doc.resolve(from), doc.resolve(to))
  return selection.empty ? undefined : selection
}

/**
 * Write the editor's clipboard flavors for a selection inside `root`. Any
 * other selection keeps the browser's own copy.
 */
export function handleViewCopy(
  event: ClipboardEvent,
  root: HTMLElement,
  doc: ProseMirrorNode,
  markMode: MarkMode,
  singleParagraph: boolean,
  parseInline: ParseInline,
): void {
  if (!event.clipboardData || event.defaultPrevented) return
  if (event.target instanceof Element && event.target.closest('input, textarea')) return
  const domSelection = root.ownerDocument.getSelection()
  if (domSelection == null || domSelection.isCollapsed || domSelection.rangeCount !== 1) return
  const range = domSelection.getRangeAt(0)
  if (!isOwnRange(root, range)) return
  const selection = mapRangeToSelection(root, range, doc, singleParagraph, parseInline)
  if (selection == null) return
  const { text, html } = serializeClipboardSelection(selection, markMode)
  event.clipboardData.setData('text/plain', text)
  event.clipboardData.setData('text/html', html)
  event.preventDefault()
}
