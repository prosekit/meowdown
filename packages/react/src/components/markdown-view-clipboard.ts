import {
  getMarkBuilders,
  getNodeBuilders,
  isNodeOfType,
  parseClipboardDOM,
  serializeClipboardSlice,
  type InlineMark,
  type MarkChunk,
  type MarkedSlice,
  type MarkMode,
} from '@meowdown/core'
import type { Node as DocNode, Plot } from 'wordgard/doc'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  LINK_TITLE_MARK_CLASS,
  LINK_URI_MARK_CLASS,
  MATH_VIEW_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
  SYNTAX_MARK_CLASS,
} from '../class-names.ts'

const PREVIEW_SELECTOR = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const ATOM_SELECTOR = `.${ATOM_VIEW_CLASS}, .${MATH_VIEW_CLASS}, [data-code]`
const EDITABLE_SELECTOR = '.ProseMirror, [contenteditable]:not([contenteditable=false])'
const REPLACED_SELECTOR = 'img, video, canvas, svg, br, hr, input, textarea'
const TEXTBLOCK_SELECTOR = 'p, h1, h2, h3, h4, h5, h6, td, th'
const SYNTAX_SELECTOR = `.${SYNTAX_MARK_CLASS}, .${LINK_URI_MARK_CLASS}, .${LINK_TITLE_MARK_CLASS}`
const INLINE_ANCESTOR_TAGS = new Set(['STRONG', 'EM', 'DEL', 'MARK', 'A', 'CODE'])

export interface ViewCopyTarget {
  markMode: MarkMode
  parseInline: (text: string) => readonly MarkChunk[]
}

const documentTargets = new WeakMap<Document, Map<HTMLElement, { current: ViewCopyTarget }>>()

function hasCopyableContent(range: Range): boolean {
  const fragment = range.cloneContents()
  for (const element of fragment.querySelectorAll('script, style')) element.remove()
  return Boolean(fragment.textContent?.trim() || fragment.querySelector(REPLACED_SELECTOR))
}

function isOwnRange(root: HTMLElement, range: Range): boolean {
  if (!range.intersectsNode(root) || root.parentElement?.closest(EDITABLE_SELECTOR)) return false
  if (!root.contains(range.startContainer)) {
    const before = range.cloneRange()
    before.setEndBefore(root)
    if (hasCopyableContent(before)) return false
  }
  if (!root.contains(range.endContainer)) {
    const after = range.cloneRange()
    after.setStartAfter(root)
    if (hasCopyableContent(after)) return false
  }
  return true
}

function findEnclosing(node: Node, selector: string, root: HTMLElement): Element | undefined {
  const element = node instanceof Element ? node : node.parentElement
  const matched = element?.closest(selector)
  return matched && root.contains(matched) ? matched : undefined
}

function snapAtomBoundaries(root: HTMLElement, range: Range): void {
  const startAtom = findEnclosing(range.startContainer, ATOM_SELECTOR, root)
  if (startAtom) {
    const after = range.cloneRange()
    after.setStart(range.startContainer, range.startOffset)
    after.setEnd(startAtom, startAtom.childNodes.length)
    if (after.toString().length === 0) {
      range.setStartAfter(startAtom)
    } else {
      range.setStartBefore(startAtom)
      const block = findEnclosing(startAtom, TEXTBLOCK_SELECTOR, root)
      if (block) {
        const before = range.cloneRange()
        before.setStart(block, 0)
        before.setEnd(range.startContainer, range.startOffset)
        const fragment = before.cloneContents()
        for (const mark of fragment.querySelectorAll(`.${SYNTAX_MARK_CLASS}`)) mark.remove()
        if (fragment.textContent?.length === 0 && !fragment.querySelector(REPLACED_SELECTOR)) {
          range.setStart(block, 0)
        }
      }
    }
  }
  const endAtom = findEnclosing(range.endContainer, ATOM_SELECTOR, root)
  if (endAtom) {
    const before = range.cloneRange()
    before.setStart(endAtom, 0)
    before.setEnd(range.endContainer, range.endOffset)
    if (before.toString().length === 0) range.setEndBefore(endAtom)
    else range.setEndAfter(endAtom)
  }
}

function coversEntireRoot(root: HTMLElement, range: Range): boolean {
  const before = range.cloneRange()
  before.setStart(root, 0)
  before.setEnd(range.startContainer, range.startOffset)
  if (hasCopyableContent(before)) return false
  const after = range.cloneRange()
  after.setStart(range.endContainer, range.endOffset)
  after.setEnd(root, root.childNodes.length)
  return !hasCopyableContent(after)
}

function getElementMark(element: Element): InlineMark | undefined {
  const marks = getMarkBuilders()
  if (element.matches(SYNTAX_SELECTOR)) return marks.mdMark.create()
  switch (element.tagName) {
    case 'STRONG':
      return marks.mdStrong.create()
    case 'EM':
      return marks.mdEm.create()
    case 'DEL':
      return marks.mdDel.create()
    case 'MARK':
      return marks.mdHighlight.create()
    case 'CODE':
      return marks.mdCode.create()
    case 'A':
      return marks.mdLinkText.create({ href: element.getAttribute('href') ?? '' })
    default:
      return undefined
  }
}

/**
 * Read the marks from the rendered elements. The offsets count from the start of
 * the text of `wrap`.
 */
function readElementChunks(wrap: HTMLElement): MarkChunk[] {
  const chunks: MarkChunk[] = []
  let offset = 0
  const visit = (parent: Node, marks: readonly InlineMark[]): void => {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const end = offset + (child.nodeValue ?? '').length
        if (end > offset) chunks.push([offset, end, marks])
        offset = end
      } else if (child instanceof Element) {
        const mark = getElementMark(child)
        visit(child, mark ? [...marks, mark] : marks)
      }
    }
  }
  visit(wrap, [])
  return chunks
}

function clipChunks(chunks: readonly MarkChunk[], from: number, to: number): MarkChunk[] {
  return chunks
    .filter(([start, end]) => start < to && end > from)
    .map(([start, end, marks]) => [Math.max(start, from) - from, Math.min(end, to) - from, marks])
}

function hasMarks(chunks: readonly MarkChunk[]): boolean {
  return chunks.some(([, , marks]) => marks.length > 0)
}

/**
 * Find the marks of every textblock that was parsed from `wrap`. A selection can
 * cut the syntax off a unit (`onder` in `**wonderful**`). The rendered elements
 * then give the marks, because the text does not.
 */
function collectChunks(
  content: readonly DocNode[],
  wrap: HTMLElement,
  parseInline: ViewCopyTarget['parseInline'],
): Map<Plot, readonly MarkChunk[]> {
  const elementChunks = readElementChunks(wrap)
  const result = new Map<Plot, readonly MarkChunk[]>()
  let offset = 0
  const visit = (node: DocNode): void => {
    if (!node.isPlot) return
    if (!node.isTextblock) {
      for (const child of node.content) visit(child)
      return
    }
    const text = node.textContent()
    const from = offset
    offset += text.length
    if (!text || isNodeOfType(node, 'codeBlock')) return
    const parsed = parseInline(text)
    result.set(node, hasMarks(parsed) ? parsed : clipChunks(elementChunks, from, offset))
  }
  for (const node of content) visit(node)
  return result
}

function getOpenDepth(content: readonly DocNode[], side: 'start' | 'end'): number {
  const node = content.at(side === 'start' ? 0 : -1)
  if (!node?.isPlot) return 0
  return node.isTextblock ? 1 : 1 + getOpenDepth(node.content, side)
}

function clampRangeToRoot(
  root: HTMLElement,
  range: Range,
): { range: Range; coversAll: boolean } | undefined {
  const clamped = range.cloneRange()
  if (!root.contains(clamped.startContainer)) clamped.setStart(root, 0)
  if (!root.contains(clamped.endContainer)) clamped.setEnd(root, root.childNodes.length)
  const coversAll = coversEntireRoot(root, clamped)
  if (coversAll) {
    clamped.selectNodeContents(root)
  } else if (clamped.endOffset === 0 && clamped.endContainer !== root) {
    let boundary: Node = clamped.endContainer
    while (boundary.parentNode && boundary.parentNode !== root && !boundary.previousSibling) {
      boundary = boundary.parentNode
    }
    while (
      boundary.previousSibling instanceof Element &&
      boundary.previousSibling.matches('.prosekit-horizontal-rule')
    ) {
      boundary = boundary.previousSibling
    }
    if (boundary.previousSibling) clamped.setEndBefore(boundary)
  }
  if (!coversAll) snapAtomBoundaries(root, clamped)
  if (clamped.collapsed) return undefined
  for (const hidden of root.querySelectorAll(
    '[data-list-collapsed] > .list-content > :not(:first-child)',
  )) {
    if (clamped.intersectsNode(hidden)) return undefined
  }
  return { range: clamped, coversAll }
}

function cloneCleanedDOM(root: HTMLElement, range: Range): HTMLDivElement {
  const doc = root.ownerDocument
  const wrap = doc.createElement('div')
  wrap.append(range.cloneContents())
  for (const preview of wrap.querySelectorAll(PREVIEW_SELECTOR)) preview.remove()
  // A line break in the text is a `\n`, so every `<br>` fills an empty textblock.
  for (const filler of wrap.querySelectorAll('br')) filler.remove()
  for (const rendered of wrap.querySelectorAll('[data-code]')) {
    const pre = doc.createElement('pre')
    pre.setAttribute('data-code-block', '')
    const language = rendered.getAttribute('data-language')
    if (language) pre.setAttribute('data-language', language)
    const code = doc.createElement('code')
    code.textContent = rendered.getAttribute('data-code') ?? ''
    pre.append(code)
    rendered.replaceWith(pre)
  }
  const isSingleTextblock =
    findEnclosing(range.commonAncestorContainer, `${TEXTBLOCK_SELECTOR}, pre`, root) != null
  let ancestor: Node | null = range.commonAncestorContainer
  while (ancestor && ancestor !== root) {
    if (
      ancestor instanceof Element &&
      ((!isSingleTextblock && ancestor.tagName === 'BLOCKQUOTE') ||
        (INLINE_ANCESTOR_TAGS.has(ancestor.tagName) &&
          !(ancestor.tagName === 'CODE' && ancestor.parentElement?.tagName === 'PRE')))
    ) {
      const clone = ancestor.cloneNode(false) as Element
      clone.append(...wrap.childNodes)
      wrap.append(clone)
    }
    ancestor = ancestor.parentNode
  }
  return wrap
}

function parseRangeToSlice(
  root: HTMLElement,
  range: Range,
  target: ViewCopyTarget,
): MarkedSlice | undefined {
  const result = clampRangeToRoot(root, range)
  if (!result) return undefined
  const { range: clamped, coversAll } = result
  const wrap = cloneCleanedDOM(root, clamped)

  const codePre = findEnclosing(clamped.commonAncestorContainer, 'pre[data-code-block]', root)
  if (codePre) {
    const code = wrap.textContent
    if (!code) return undefined
    const language = codePre.getAttribute('data-language') ?? ''
    const codeBlock = getNodeBuilders().codeBlock({ language }, code)
    return { content: [codeBlock], openStart: 1, openEnd: 1, getChunks: () => [] }
  }

  const content = parseClipboardDOM(wrap)
  if (content.length === 0) return undefined
  const chunks = collectChunks(content, wrap, target.parseInline)
  const isSingleParagraph = content.length === 1 && isNodeOfType(content[0], 'paragraph')
  const isClosed = coversAll && !isSingleParagraph
  return {
    content,
    openStart: isClosed ? 0 : getOpenDepth(content, 'start'),
    openEnd: isClosed ? 0 : getOpenDepth(content, 'end'),
    getChunks: (textblock) => chunks.get(textblock) ?? [],
  }
}

function handleDocumentCopy(event: ClipboardEvent): void {
  if (!event.clipboardData || event.defaultPrevented) return
  if (event.target instanceof Element && event.target.closest('input, textarea')) return
  const doc = event.currentTarget as Document
  const targets = documentTargets.get(doc)
  if (!targets) return
  const domSelection = doc.getSelection()
  if (domSelection == null || domSelection.isCollapsed || domSelection.rangeCount !== 1) return
  const range = domSelection.getRangeAt(0)
  for (const [root, targetRef] of targets) {
    if (!isOwnRange(root, range)) continue
    const slice = parseRangeToSlice(root, range, targetRef.current)
    if (slice == null) return
    const { text, html } = serializeClipboardSlice(slice, targetRef.current.markMode)
    event.clipboardData.setData('text/plain', text)
    event.clipboardData.setData('text/html', html)
    event.preventDefault()
    return
  }
}

export function registerViewCopy(
  root: HTMLElement,
  targetRef: { current: ViewCopyTarget },
): () => void {
  const doc = root.ownerDocument
  let targets = documentTargets.get(doc)
  if (!targets) {
    targets = new Map()
    documentTargets.set(doc, targets)
    doc.addEventListener('copy', handleDocumentCopy)
  }
  targets.set(root, targetRef)
  return () => {
    targets.delete(root)
    if (targets.size === 0) {
      documentTargets.delete(doc)
      doc.removeEventListener('copy', handleDocumentCopy)
    }
  }
}
