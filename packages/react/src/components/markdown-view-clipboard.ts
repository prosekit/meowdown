import { isNodeOfType, serializeClipboardSlice, type MarkMode } from '@meowdown/core'
import { DOMParser, Fragment, Slice, type ProseMirrorNode, type Schema } from '@prosekit/pm/model'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  CONTENT_CLASS,
  MATH_VIEW_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'

const PREVIEW_SELECTOR = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const ATOM_SELECTOR = `.${ATOM_VIEW_CLASS}, .${MATH_VIEW_CLASS}`
const EDITABLE_SELECTOR = '.ProseMirror, [contenteditable]:not([contenteditable=false])'
const REPLACED_SELECTOR = 'img, video, canvas, svg, br, hr, input, textarea'

export interface ViewCopyTarget {
  schema: Schema
  markMode: MarkMode
  parseInline: (text: string) => ProseMirrorNode[]
}

const copyTargets = new WeakMap<HTMLElement, ViewCopyTarget>()
const attachedDocuments = new WeakSet<Document>()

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

function isInsideAtom(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement
  return element?.closest(ATOM_SELECTOR) != null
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

function attachInlineMarks(
  fragment: Fragment,
  parseInline: (text: string) => ProseMirrorNode[],
): Fragment {
  const nodes: ProseMirrorNode[] = []
  fragment.forEach((node) => {
    if (node.isTextblock) {
      nodes.push(
        node.type.spec.code || !node.textContent
          ? node
          : node.copy(Fragment.from(parseInline(node.textContent))),
      )
    } else if (node.childCount > 0) {
      nodes.push(node.copy(attachInlineMarks(node.content, parseInline)))
    } else {
      nodes.push(node)
    }
  })
  return Fragment.from(nodes)
}

function clampRangeToRoot(root: HTMLElement, range: Range): Range | undefined {
  const clamped = range.cloneRange()
  if (!root.contains(clamped.startContainer)) clamped.setStart(root, 0)
  if (!root.contains(clamped.endContainer)) clamped.setEnd(root, root.childNodes.length)
  if (clamped.endOffset === 0 && clamped.endContainer !== root) {
    let boundary: Node = clamped.endContainer
    while (boundary.parentNode && boundary.parentNode !== root && !boundary.previousSibling) {
      boundary = boundary.parentNode
    }
    if (boundary.previousSibling) clamped.setEndBefore(boundary)
  }
  if (
    clamped.collapsed ||
    isInsideAtom(clamped.startContainer) ||
    isInsideAtom(clamped.endContainer)
  ) {
    return undefined
  }
  for (const hidden of root.querySelectorAll(
    '[data-list-collapsed] > .list-content > :not(:first-child)',
  )) {
    if (clamped.intersectsNode(hidden)) return undefined
  }
  return clamped
}

function cloneCleanedDOM(doc: Document, range: Range): HTMLDivElement {
  const wrap = doc.createElement('div')
  wrap.append(range.cloneContents())
  for (const preview of wrap.querySelectorAll(PREVIEW_SELECTOR)) preview.remove()
  for (const trailing of wrap.querySelectorAll('br.ProseMirror-trailingBreak')) trailing.remove()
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
  return wrap
}

function parseRangeToSlice(
  root: HTMLElement,
  range: Range,
  target: ViewCopyTarget,
): Slice | undefined {
  const clamped = clampRangeToRoot(root, range)
  if (!clamped) return undefined
  const wrap = cloneCleanedDOM(root.ownerDocument, clamped)
  const parsed = DOMParser.fromSchema(target.schema).parseSlice(wrap, { preserveWhitespace: true })
  if (parsed.size === 0 && parsed.content.childCount === 0) return undefined
  const content = attachInlineMarks(parsed.content, target.parseInline)
  const isSingleParagraph = content.childCount === 1 && isNodeOfType(content.child(0), 'paragraph')
  if (!isSingleParagraph && coversEntireRoot(root, clamped)) {
    return new Slice(content, 0, 0)
  }
  const openStart =
    parsed.openStart > 0 || isSingleParagraph || content.firstChild?.isTextblock
      ? Math.max(parsed.openStart, 1)
      : 0
  const openEnd =
    parsed.openEnd > 0 || isSingleParagraph || content.lastChild?.isTextblock
      ? Math.max(parsed.openEnd, 1)
      : 0
  return new Slice(content, openStart, openEnd)
}

function findTargetRoot(range: Range): HTMLElement | undefined {
  const ancestor = range.commonAncestorContainer
  const element = ancestor instanceof Element ? ancestor : ancestor.parentElement
  const direct = element?.closest<HTMLElement>(`.${CONTENT_CLASS}`)
  if (direct && copyTargets.has(direct)) {
    return isOwnRange(direct, range) ? direct : undefined
  }
  if (!element) return undefined
  for (const candidate of element.querySelectorAll<HTMLElement>(`.${CONTENT_CLASS}`)) {
    if (copyTargets.has(candidate) && isOwnRange(candidate, range)) return candidate
  }
  return undefined
}

function handleDocumentCopy(event: ClipboardEvent): void {
  if (!event.clipboardData || event.defaultPrevented) return
  if (event.target instanceof Element && event.target.closest('input, textarea')) return
  const doc = event.currentTarget as Document
  const domSelection = doc.getSelection()
  if (domSelection == null || domSelection.isCollapsed || domSelection.rangeCount !== 1) return
  const range = domSelection.getRangeAt(0)
  const root = findTargetRoot(range)
  if (!root) return
  const target = copyTargets.get(root)
  if (!target) return
  const slice = parseRangeToSlice(root, range, target)
  if (slice == null) return
  const { text, html } = serializeClipboardSlice(target.schema, slice, target.markMode)
  event.clipboardData.setData('text/plain', text)
  event.clipboardData.setData('text/html', html)
  event.preventDefault()
}

export function registerViewCopy(root: HTMLElement, target: ViewCopyTarget): () => void {
  copyTargets.set(root, target)
  const doc = root.ownerDocument
  if (!attachedDocuments.has(doc)) {
    attachedDocuments.add(doc)
    doc.addEventListener('copy', handleDocumentCopy)
  }
  return () => {
    if (copyTargets.get(root) === target) copyTargets.delete(root)
  }
}
