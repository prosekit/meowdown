import { isNodeOfType, serializeClipboardSlice, type MarkMode } from '@meowdown/core'
import { getNodeType } from '@prosekit/core'
import { DOMParser, Fragment, Slice, type ProseMirrorNode, type Schema } from '@prosekit/pm/model'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  MATH_VIEW_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'

const PREVIEW_SELECTOR = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const ATOM_SELECTOR = `.${ATOM_VIEW_CLASS}, .${MATH_VIEW_CLASS}, [data-code]`
const EDITABLE_SELECTOR = '.ProseMirror, [contenteditable]:not([contenteditable=false])'
const REPLACED_SELECTOR = 'img, video, canvas, svg, br, hr, input, textarea'
const INLINE_ANCESTOR_TAGS = new Set(['STRONG', 'EM', 'DEL', 'MARK', 'A', 'CODE'])

export interface ViewCopyTarget {
  schema: Schema
  markMode: MarkMode
  parseInline: (text: string) => ProseMirrorNode[]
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
      const block = findEnclosing(startAtom, 'p, h1, h2, h3, h4, h5, h6', root)
      if (block) {
        const before = range.cloneRange()
        before.setStart(block, 0)
        before.setEnd(range.startContainer, range.startOffset)
        const fragment = before.cloneContents()
        for (const mark of fragment.querySelectorAll('.md-mark')) mark.remove()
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

function attachInlineMarks(
  fragment: Fragment,
  parseInline: (text: string) => ProseMirrorNode[],
): Fragment {
  return Fragment.from(
    fragment.content.map((node) => {
      if (node.isTextblock) {
        if (node.type.spec.code || !node.textContent) return node
        const parsed = parseInline(node.textContent)
        const hasParsedMarks = parsed.some((child) => child.marks.length > 0)
        const hasExistingMarks = node.content.content.some((child) => child.marks.length > 0)
        return hasParsedMarks || !hasExistingMarks ? node.copy(Fragment.from(parsed)) : node
      }
      return node.childCount > 0 ? node.copy(attachInlineMarks(node.content, parseInline)) : node
    }),
  )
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
  const isSingleTextblock =
    findEnclosing(range.commonAncestorContainer, 'p, h1, h2, h3, h4, h5, h6, pre', root) != null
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
): Slice | undefined {
  const result = clampRangeToRoot(root, range)
  if (!result) return undefined
  const { range: clamped, coversAll } = result
  const wrap = cloneCleanedDOM(root, clamped)
  const parsed = DOMParser.fromSchema(target.schema).parseSlice(wrap, {
    preserveWhitespace: 'full',
  })
  if (parsed.content.childCount === 0) return undefined

  let content = parsed.content
  let openStart = parsed.openStart
  let openEnd = parsed.openEnd
  const codePre = findEnclosing(clamped.commonAncestorContainer, 'pre[data-code-block]', root)
  if (content.firstChild?.isInline) {
    if (codePre) {
      const codeBlock = getNodeType(target.schema, 'codeBlock')
      const language = codePre.getAttribute('data-language') ?? ''
      content = Fragment.from(codeBlock.create({ language }, content))
    } else {
      const paragraph = getNodeType(target.schema, 'paragraph')
      content = Fragment.from(paragraph.create(undefined, content))
    }
    openStart = 1
    openEnd = 1
  }

  if (!codePre) content = attachInlineMarks(content, target.parseInline)

  const isSingleParagraph = content.childCount === 1 && isNodeOfType(content.child(0), 'paragraph')
  if (!isSingleParagraph && coversAll) {
    return new Slice(content, 0, 0)
  }
  if (content.firstChild?.isTextblock) openStart = Math.max(openStart, 1)
  if (content.lastChild?.isTextblock) openEnd = Math.max(openEnd, 1)
  return new Slice(content, openStart, openEnd)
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
    const { text, html } = serializeClipboardSlice(
      targetRef.current.schema,
      slice,
      targetRef.current.markMode,
    )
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
