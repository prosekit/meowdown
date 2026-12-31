import {
  type GardNode,
  type InlineOptions,
  type Plot,
  Leaf,
  Slice,
  Paragraph,
  CodeBlock,
  CodeBlockLanguage,
  Frontmatter,
  HTMLComment,
  parseReferenceDefinition,
  serializeClipboardSlice,
} from '@meowdown/core/wordgard'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  MATH_VIEW_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'

const PREVIEW_SELECTOR = `.${ATOM_VIEW_PREVIEW_CLASS}, .${MATH_VIEW_PREVIEW_CLASS}`
const ATOM_SELECTOR = `.${ATOM_VIEW_CLASS}, .${MATH_VIEW_CLASS}, [data-code]`
const EDITABLE_SELECTOR = 'wg-content, [contenteditable]:not([contenteditable=false])'
const REPLACED_SELECTOR = 'img, video, canvas, svg, br, hr, input, textarea'
const INLINE_ANCESTOR_TAGS = new Set(['STRONG', 'EM', 'DEL', 'MARK', 'A', 'CODE'])

export interface ViewCopyTarget {
  doc: Plot.Doc
  options: InlineOptions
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

function copyRange(root: HTMLElement, range: Range, target: ViewCopyTarget) {
  const result = clampRangeToRoot(root, range)
  if (!result) return
  const { range: clamped, coversAll } = result
  const { doc, options } = target
  if (coversAll) {
    const visible = doc.content.filter((node) => {
      return (
        node.type !== Frontmatter &&
        node.type !== HTMLComment &&
        !(
          node.isPlot &&
          node.type === Paragraph.type &&
          options.referenceDefinitions?.size &&
          parseReferenceDefinition(node.textContent())
        )
      )
    })
    if (visible.length === 0) return
    return serializeClipboardSlice(Slice.of(visible), options)
  }
  const wrap = cloneCleanedDOM(root, clamped)
  if (options.markMode === 'hide') {
    for (const unit of wrap.querySelectorAll('strong,em,del,mark,code')) {
      const markers = unit.querySelectorAll(':scope > .md-mark')
      if (markers.length === 1) markers[0].remove()
    }
  }
  const codePre = findEnclosing(clamped.commonAncestorContainer, 'pre[data-code-block]', root)
  const text = wrap.textContent ?? ''
  if (codePre) {
    const language = codePre.getAttribute('data-language')
    const tag = language ? CodeBlock.withMarks([CodeBlockLanguage.of(language)]) : CodeBlock
    return serializeClipboardSlice(Slice.of([Leaf.text(text)], [tag]), options)
  }
  const cells = wrap.querySelectorAll('td,th')
  if (cells.length > 0) {
    const lines = Array.from(cells, (cell) => cell.textContent ?? '').join('\n')
    return serializeClipboardSlice(Slice.of([Leaf.text(lines)]), options)
  }
  const blocks: GardNode[] = []
  for (const element of wrap.querySelectorAll('p,h1,h2,h3,h4,h5,h6,pre,hr')) {
    const content = element.textContent ?? ''
    const language = element.getAttribute('data-language')
    const tag =
      element.localName === 'pre'
        ? language
          ? CodeBlock.withMarks([CodeBlockLanguage.of(language)])
          : CodeBlock
        : Paragraph
    blocks.push(tag.create(content ? [Leaf.text(content)] : []))
  }
  if (blocks.length > 0) return serializeClipboardSlice(Slice.of(blocks), options)
  if (text) return serializeClipboardSlice(Slice.of([Leaf.text(text)]), options)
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
    const result = copyRange(root, range, targetRef.current)
    if (!result) return
    const { text, html } = result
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
