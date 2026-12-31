import { serialize, type Node as DocNode, type Plot } from 'wordgard/doc'

import type { ChunkSource } from './clipboard-slice.ts'
import type { InlineMark } from './inline-mark.ts'
import type { MdFileAttrs, MdImageAttrs, MdLinkTextAttrs, MdWikilinkAttrs } from './inline-marks.ts'
import { groupInlineRuns, hasSyntaxMark } from './inline-runs.ts'
import type { MarkChunk } from './mark-chunk.ts'
import { isMarkOfType, type MarkName } from './mark-names.ts'
import type { MeowdownListAttrs } from './node-attrs.ts'
import {
  Blockquote,
  Cell,
  CellAlign,
  HeaderCell,
  Heading,
  List,
  Paragraph,
  Table,
  TableRow,
} from './schema.ts'

const SEMANTIC_TAGS: Partial<Record<MarkName, string>> = {
  mdStrong: 'strong',
  mdEm: 'em',
  mdCode: 'code',
  mdDel: 'del',
  mdHighlight: 'mark',
  mdLinkText: 'a',
}

type ElementAttributes = Record<string, string | undefined>

function createElement(
  tagName: string,
  attributes: ElementAttributes = {},
  children: readonly Node[] = [],
): HTMLElement {
  const element = document.createElement(tagName)
  for (const [name, value] of Object.entries(attributes)) {
    if (value != null) element.setAttribute(name, value)
  }
  element.append(...children)
  return element
}

function appendTextWithBreaks(parent: HTMLElement, text: string): void {
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (i > 0) parent.append(document.createElement('br'))
    if (line) parent.append(document.createTextNode(line))
  }
}

function atomUnitToDOM(atom: InlineMark, sourceText: string): Node {
  const markName: MarkName = atom.type.name
  switch (markName) {
    case 'mdImage': {
      const attrs = atom.attrs as object as MdImageAttrs
      return createElement('img', {
        src: attrs.src,
        alt: attrs.alt || undefined,
        title: attrs.title || undefined,
        width: attrs.width != null ? String(attrs.width) : undefined,
        height: attrs.height != null ? String(attrs.height) : undefined,
      })
    }
    case 'mdWikilink': {
      const attrs = atom.attrs as object as MdWikilinkAttrs
      return document.createTextNode(attrs.display || attrs.target)
    }
    case 'mdFile': {
      const attrs = atom.attrs as object as MdFileAttrs
      const label = document.createTextNode(attrs.name || attrs.href)
      return createElement('a', { href: attrs.href }, [label])
    }
    default:
      return document.createTextNode(sourceText)
  }
}

function semanticTextblockDOM(
  tagName: string,
  node: Plot,
  chunks: readonly MarkChunk[],
  attributes: ElementAttributes = {},
): HTMLElement {
  const text = node.textContent()
  const element = createElement(tagName, { 'data-md': text, ...attributes })

  const open: Array<{ mark: InlineMark; element: HTMLElement }> = []
  const syncMarks = (marks: readonly InlineMark[]): HTMLElement => {
    const semantic = marks.filter((mark) => SEMANTIC_TAGS[mark.type.name] != null)
    let common = 0
    while (
      common < open.length &&
      common < semantic.length &&
      semantic[common].eq(open[common].mark)
    ) {
      common++
    }
    open.length = common
    for (let i = common; i < semantic.length; i++) {
      const mark = semantic[i]
      const wrapper = createElement(SEMANTIC_TAGS[mark.type.name] ?? 'span', {
        href: isMarkOfType(mark, 'mdLinkText')
          ? (mark.attrs as object as MdLinkTextAttrs).href
          : undefined,
      })
      ;(open.at(-1)?.element ?? element).append(wrapper)
      open.push({ mark, element: wrapper })
    }
    return open.at(-1)?.element ?? element
  }

  for (const run of groupInlineRuns(text, chunks)) {
    if (run.atom != null) {
      syncMarks(run.children[0].marks).append(atomUnitToDOM(run.atom, run.text))
      continue
    }
    for (const child of run.children) {
      if (hasSyntaxMark(child.marks)) continue
      appendTextWithBreaks(syncMarks(child.marks), child.text)
    }
  }
  return element
}

export function paragraphClipboardDOM(node: Plot, chunks: readonly MarkChunk[]): HTMLElement {
  return semanticTextblockDOM('p', node, chunks)
}

export function headingClipboardDOM(node: Plot, chunks: readonly MarkChunk[]): HTMLElement {
  const attrs = node.tag.is(Heading) ? node.tag.param : Heading.default!.param
  return semanticTextblockDOM(`h${attrs.level}`, node, chunks, {
    'data-setext-underline':
      attrs.setextUnderline != null ? String(attrs.setextUnderline) : undefined,
    'data-closing-hashes': attrs.closingHashes != null ? String(attrs.closingHashes) : undefined,
  })
}

const HOISTED_CHECKBOX_TAGS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'])

// The checkbox of a task goes into its first textblock, where `rehype-remark`
// looks for it.
function prependTaskCheckbox(item: HTMLElement, checked: boolean): void {
  const checkbox = createElement('input', {
    type: 'checkbox',
    checked: checked ? '' : undefined,
  })
  const first = item.firstElementChild
  const hoisted = first != null && HOISTED_CHECKBOX_TAGS.has(first.tagName)
  ;(hoisted ? first : item).prepend(checkbox)
}

// An `<li>` in a native list, so that other apps read a list.
function listClipboardDOM(
  node: Plot,
  attrs: MeowdownListAttrs,
  children: HTMLElement[],
): HTMLElement {
  const markerHidden = node.firstChild?.type === List
  const { order, marker, markerGap } = attrs
  const item = createElement(
    'li',
    {
      class: 'prosemirror-flat-list',
      'data-list-kind': markerHidden ? undefined : attrs.kind || 'bullet',
      'data-list-order': order != null ? String(order) : undefined,
      'data-list-checked': attrs.checked ? '' : undefined,
      'data-list-collapsed': attrs.collapsed ? '' : undefined,
      'data-list-collapsable': node.content.length >= 2 ? '' : undefined,
      style: order != null ? `--prosemirror-flat-list-order: ${order};` : undefined,
      'data-list-marker': marker === ')' || marker === '*' || marker === '+' ? marker : undefined,
      'data-list-task-marker': attrs.taskMarker === 'X' ? 'X' : undefined,
      'data-list-marker-gap':
        markerGap === 2 || markerGap === 3 || markerGap === 4 ? String(markerGap) : undefined,
    },
    children,
  )
  if (attrs.kind === 'task' && !markerHidden) prependTaskCheckbox(item, !!attrs.checked)
  return createElement(attrs.kind === 'ordered' ? 'ol' : 'ul', {}, [item])
}

function cellClipboardDOM(node: Plot, chunks: readonly MarkChunk[]): HTMLElement {
  const content = paragraphClipboardDOM(node, chunks)
  content.setAttribute('data-meowdown', '')
  const tagName = node.type === HeaderCell.type ? 'th' : 'td'
  return createElement(tagName, { 'data-align': node.tag.mark(CellAlign) }, [content])
}

function plotToDOM(node: Plot, getChunks: ChunkSource): HTMLElement | undefined {
  const tag = node.tag
  if (tag.is(Paragraph.type)) return paragraphClipboardDOM(node, getChunks(node))
  if (tag.is(Heading)) return headingClipboardDOM(node, getChunks(node))
  if (tag.is(List)) {
    return listClipboardDOM(node, tag.param, nodesToClipboardDOM(node.content, getChunks))
  }
  if (tag.is(Cell.type) || tag.is(HeaderCell.type)) return cellClipboardDOM(node, getChunks(node))
  if (tag.is(Blockquote.type)) {
    return createElement('blockquote', {}, nodesToClipboardDOM(node.content, getChunks))
  }
  if (tag.is(TableRow.type)) {
    return createElement('tr', {}, nodesToClipboardDOM(node.content, getChunks))
  }
  if (tag.is(Table.type)) {
    const body = createElement('tbody', {}, nodesToClipboardDOM(node.content, getChunks))
    return createElement('table', {}, [body])
  }
  return undefined
}

function nodeToDOM(node: DocNode, getChunks: ChunkSource): HTMLElement {
  const element = node.isPlot ? plotToDOM(node, getChunks) : undefined
  if (element) return element
  const shape = serialize.node(node)
  return typeof shape === 'string'
    ? createElement('span', {}, [document.createTextNode(shape)])
    : (shape.toDOM(document) as HTMLElement)
}

/**
 * Render nodes as semantic HTML. `data-md` keeps the exact text of a textblock,
 * and `data-meowdown` marks the HTML as lossless for another meowdown editor.
 */
export function nodesToClipboardDOM(
  nodes: readonly DocNode[],
  getChunks: ChunkSource,
): HTMLElement[] {
  const elements: HTMLElement[] = []
  for (const node of nodes) {
    const element = nodeToDOM(node, getChunks)
    element.setAttribute('data-meowdown', '')
    const last = elements.at(-1)
    if (
      last != null &&
      last.tagName === element.tagName &&
      (element.tagName === 'UL' || element.tagName === 'OL')
    ) {
      last.append(...element.childNodes)
    } else {
      elements.push(element)
    }
  }
  return elements
}
