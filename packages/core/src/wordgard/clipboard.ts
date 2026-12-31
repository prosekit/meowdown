import { NO_BREAK_SPACE } from 'unicode-by-name'
import type { Plot } from 'wordgard/doc'
import { Leaf, Slice, Token, type Node as GardNode } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { htmlToMarkdown } from '../converters/html-to-md.ts'

import { docToMarkdown, markdownToDoc } from './converters.ts'
import { parseInlineRuns, type InlineMark } from './inline-parser.ts'
import { isAtom, isSyntax, type AtomMark, type InlineOptions } from './inline-runs.ts'
import {
  BlockCell,
  BlockHeaderCell,
  Blockquote,
  CodeBlock,
  CodeBlockLanguage,
  Heading,
  HeadingSyntax,
  ListItem,
  Paragraph,
  Table,
  TableRow,
  documentSchema,
  HorizontalRule,
  CellAlign,
} from './schema.ts'
import { isSelectionInTableCell } from './table.ts'

interface ClipboardOptions extends InlineOptions {
  singleParagraph?: boolean | undefined
}

const tags: Partial<Record<InlineMark['name'], string>> = {
  mdEm: 'em',
  mdStrong: 'strong',
  mdDel: 'del',
  mdCode: 'code',
  mdHighlight: 'mark',
  mdLinkText: 'a',
}

function safeURL(value: string) {
  return /^(?:javascript|data|vbscript):/i.test(value.replaceAll(/\s/g, '')) ? '' : value
}

function appendAtom(parent: HTMLElement, atom: AtomMark) {
  if (atom.name === 'mdWikilink') {
    const label = atom.attrs.display || atom.attrs.target
    parent.append(label)
    return label
  } else if (atom.name === 'mdFile') {
    const link = document.createElement('a')
    link.setAttribute('href', safeURL(atom.attrs.href))
    link.textContent = atom.attrs.name || atom.attrs.href
    parent.append(link)
  } else {
    const image = document.createElement('img')
    image.setAttribute('src', safeURL(atom.attrs.src))
    if (atom.attrs.alt) image.alt = atom.attrs.alt
    if (atom.attrs.title) image.title = atom.attrs.title
    if (atom.attrs.width) image.width = atom.attrs.width
    if (atom.attrs.height) image.height = atom.attrs.height
    parent.append(image)
  }
  return ''
}

function appendLines(parent: HTMLElement, text: string) {
  for (const [index, line] of text.split('\n').entries()) {
    if (index) parent.append(document.createElement('br'))
    if (line) parent.append(line)
  }
}

function renderInline(block: Plot, element: HTMLElement, options: InlineOptions) {
  const source = block.textContent()
  element.dataset.md = source
  let visible = ''
  const open: { mark: InlineMark; element: HTMLElement }[] = []
  let previousAtom: InlineMark | undefined
  for (const [from, to, marks] of parseInlineRuns(source, options, {
    referenceDefinitions: options.referenceDefinitions,
  })) {
    const atom = marks.find(isAtom)
    if (!atom && marks.some(isSyntax) && !marks.some((mark) => mark.name === 'mdMath')) continue
    const semantic = marks.filter((mark) => tags[mark.name])
    let common = 0
    while (common < open.length && open[common].mark === semantic[common]) common++
    open.length = common
    for (const mark of semantic.slice(common)) {
      const wrapper = document.createElement(tags[mark.name] ?? 'span')
      if (mark.name === 'mdLinkText') wrapper.setAttribute('href', safeURL(mark.attrs.href))
      ;(open.at(-1)?.element ?? element).append(wrapper)
      open.push({ mark, element: wrapper })
    }
    const parent = open.at(-1)?.element ?? element
    const text = source.slice(from, to)
    if (atom) {
      if (atom.name !== 'mdWikilink') visible += text
      if (previousAtom === atom) continue
      previousAtom = atom
      visible += appendAtom(parent, atom)
    } else {
      visible += text
      appendLines(parent, text)
    }
  }
  return options.markMode === 'hide' ? block.tag.create(visible ? [Leaf.text(visible)] : []) : block
}

function appendBlock(node: Plot, parent: HTMLElement) {
  let tag = 'div'
  if (node.tag.is(Heading)) tag = 'h' + node.tag.param
  else if (node.type === Paragraph.type) tag = 'p'
  else if (node.type === Blockquote.type) tag = 'blockquote'
  else if (node.type === CodeBlock.type) tag = 'pre'
  else if (node.type === Table.type) tag = 'table'
  else if (node.type === TableRow.type) tag = 'tr'
  else if (node.type === BlockCell.type) tag = 'td'
  else if (node.type === BlockHeaderCell.type) tag = 'th'
  else if (node.tag.is(ListItem)) {
    tag = 'li'
    const listName = node.tag.param.kind === 'ordered' ? 'ol' : 'ul'
    const last = parent.lastElementChild
    if (last instanceof HTMLElement && last.localName === listName) parent = last
    else {
      const list = document.createElement(listName)
      if (listName === 'ol' && node.tag.param.order != null)
        list.setAttribute('start', String(node.tag.param.order))
      parent.append(list)
      parent = list
    }
  }
  const element = document.createElement(tag)
  parent.append(element)
  if (node.tag.is(ListItem)) {
    const attrs = node.tag.param
    element.dataset.listKind = attrs.kind
    if (attrs.marker) element.dataset.listMarker = attrs.marker
    if (attrs.kind === 'task') {
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.disabled = true
      if (attrs.checked) box.setAttribute('checked', '')
      element.append(box)
    }
  }
  return element
}

function renderBlock(node: GardNode, parent: HTMLElement, options: InlineOptions): GardNode {
  if (node.isLeaf) {
    if (node.type === HorizontalRule.type) parent.append(document.createElement('hr'))
    else parent.append(Slice.of([node]).textContent())
    return node
  }
  const element = appendBlock(node, parent)
  const alignment = node.mark(CellAlign)
  if (alignment) element.setAttribute('align', alignment)
  if (node.type === CodeBlock.type) {
    const code = document.createElement('code')
    const language = node.mark(CodeBlockLanguage)
    if (language) code.className = 'language-' + language
    code.textContent = node.textContent()
    element.append(code)
    return node
  }
  if (node.isTextblock) {
    const syntax = node.mark(HeadingSyntax)
    if (syntax?.setextUnderline != null)
      element.dataset.setextUnderline = String(syntax.setextUnderline)
    if (syntax?.closingHashes != null) element.dataset.closingHashes = String(syntax.closingHashes)
    return renderInline(node, element, options)
  }
  return node.tag.create(node.content.map((child) => renderBlock(child, element, options)))
}

function closeSlice(slice: Slice) {
  const stack: { tag: Plot.Tag; children: GardNode[] }[] = []
  let children: GardNode[] = []
  let depth = 0
  for (const token of slice.content) {
    if (token.tokenType === Token.Type.Node) children.push(token)
    else if (token.tokenType === Token.Type.Open) {
      stack.push({ tag: token, children })
      children = []
    } else {
      const entry = stack.pop()
      const tag = entry?.tag ?? slice.context[depth++] ?? Paragraph
      children = [...(entry?.children ?? []), tag.create(children)]
    }
  }
  while (stack.length > 0) {
    const entry = stack.pop()
    if (entry) children = [...entry.children, entry.tag.create(children)]
  }
  if (children.every((node) => !node.isBlock)) {
    const tag = slice.context[0]?.type === CodeBlock.type ? CodeBlock : Paragraph
    children = [tag.create(children)]
  }
  return wrapSelection(children, slice.context.slice(depth))
}

function wrapSelection(children: GardNode[], context: readonly Plot.Tag[]) {
  for (const tag of context) {
    if (
      (tag.type === Blockquote.type && children.length > 1) ||
      children[0]?.type === TableRow.type ||
      children[0]?.type === BlockCell.type ||
      children[0]?.type === BlockHeaderCell.type
    )
      children = [tag.create(children)]
  }
  return documentSchema.doc(children)
}

export function getSelectedText(state: GardState) {
  if (state.selection.empty) return ''
  const slice = state.selection.toSlice(state.doc)
  if (
    state.sel.from.textblockParent?.node &&
    state.sel.from.textblockParent.before === state.sel.to.textblockParent?.before
  )
    return slice.textContent()
  try {
    return docToMarkdown(closeSlice(slice)).replace(/\n+$/, '')
  } catch {
    return slice.textContent({ blockSeparator: '\n\n' })
  }
}

export function serializeClipboardSlice(slice: Slice, options: InlineOptions = {}) {
  const doc = closeSlice(slice)
  const root = document.createElement('div')
  const stripped = documentSchema.doc(doc.content.map((node) => renderBlock(node, root, options)))
  const code =
    slice.context[0]?.type === CodeBlock.type &&
    doc.content.length === 1 &&
    doc.firstChild?.type === CodeBlock.type
  const source = code ? slice.textContent() : docToMarkdown(doc).replace(/\n+$/, '')
  const text = code ? source : docToMarkdown(stripped).replace(/\n+$/, '')
  for (const element of root.children) element.setAttribute('data-meowdown', '')
  root.firstElementChild?.setAttribute('data-meowdown-source', source)
  return { text, html: root.innerHTML }
}

const STYLE_ONLY_SELECTOR = 'html,head,body,meta,style,title,div,span,p,br,font,wbr'
function extractStyledPlainText(dom: Document): string | undefined {
  if (dom.querySelector(`:not(${STYLE_ONLY_SELECTOR})`)) return undefined
  const hasStyledLine = [...dom.querySelectorAll('div[style], div [style]')].some((element) => {
    return Boolean(element.getAttribute('style')?.trim())
  })
  if (!hasStyledLine) return undefined
  for (const element of dom.querySelectorAll('style, title')) element.remove()

  let output = ''
  const pad = (count: number): void => {
    if (!output) return
    let trailing = 0
    while (trailing < count && output.charCodeAt(output.length - 1 - trailing) === 10) {
      trailing++
    }
    if (trailing < count) output += '\n'.repeat(count - trailing)
  }
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      output += node.nodeValue ?? ''
      return
    }
    const tag = node instanceof Element ? node.tagName : ''
    if (tag === 'BR') {
      output += '\n'
      return
    }
    const separator = tag === 'DIV' ? 1 : tag === 'P' ? 2 : 0
    if (separator) pad(separator)
    for (const child of node.childNodes) walk(child)
    if (separator) pad(separator)
  }
  walk(dom.body)
  return output.replaceAll(NO_BREAK_SPACE, ' ')
}

export function markdownToSlice(
  raw: string,
  state: GardState,
  options: ClipboardOptions = {},
): Slice {
  const text = raw.replaceAll(/\r\n?/g, '\n').replaceAll(/^\n+|\n+$/g, '')
  if (!text) return Slice.empty
  if (options.singleParagraph) return Slice.of([Leaf.text(text.replaceAll(/\n[ \t]*\n+/g, '\n'))])
  const doc = markdownToDoc(text, { schema: state.schema })
  if (isSelectionInTableCell(state) && doc.firstChild?.type !== Table.type) {
    const flat = doc.textContent({ blockSeparator: '\n' })
    return flat ? Slice.of([Leaf.text(flat)]) : Slice.empty
  }
  return Slice.get(
    doc,
    doc.firstChild?.type === Paragraph.type ? 1 : 0,
    doc.length - (doc.content.at(-1)?.type === Paragraph.type ? 1 : 0),
  )
}

function readCopiedTable(dom: Document) {
  const table = dom.querySelector('table[data-meowdown]')
  if (!(table instanceof HTMLTableElement) || table.rows.length === 0) return
  const rows = Array.from(table.rows, (row) => {
    const cells = Array.from(row.cells, (cell) => {
      const text = cell.querySelector('[data-md]')?.getAttribute('data-md') ?? cell.textContent
      const type = cell.tagName === 'TH' ? BlockHeaderCell : BlockCell
      return type.create([Paragraph.create(text ? [Leaf.text(text)] : [])])
    })
    return TableRow.create(cells)
  })
  return Slice.of([Table.create(rows)])
}

function readParagraphSource(dom: Document) {
  const paragraphs = Array.from(dom.body.children)
  if (
    paragraphs.length > 0 &&
    paragraphs.every((node) => node.matches('p[data-md][data-meowdown]'))
  ) {
    return paragraphs.map((node) => node.getAttribute('data-md')).join('\n\n')
  }
  if (dom.querySelector('[data-pm-slice] .md-mark')) {
    const blocks = dom.body.querySelectorAll('p')
    if (blocks.length > 0) return Array.from(blocks, (p) => p.textContent).join('\n\n')
  }
  return undefined
}

function insideCode(state: GardState) {
  return state.doc.resolve(state.selection.from).textblockParent?.type === CodeBlock.type
}

export function defineClipboard(options: ClipboardOptions = {}): GardState.Extension {
  const incoming = new WeakMap<GardState, Slice>()
  const outgoing = new WeakMap<GardState, ReturnType<typeof serializeClipboardSlice>>()
  return [
    Wordgard.clipboardOutputFilter.of((slice, state) => {
      outgoing.set(state, serializeClipboardSlice(slice, options))
      return slice
    }),
    Wordgard.clipboardOutputHTMLFilter.of((html, state) => outgoing.get(state)?.html ?? html),
    Wordgard.clipboardTextSerializer.of((slice, state) => {
      const result = outgoing.get(state) ?? serializeClipboardSlice(slice, options)
      outgoing.delete(state)
      return result.text
    }),
    Wordgard.clipboardTextParser.of((text, state) => {
      return insideCode(state) ? null : markdownToSlice(text, state, options)
    }),
    Wordgard.clipboardInputHTMLFilter.of((html, state) => {
      if (insideCode(state)) return html
      const dom = new DOMParser().parseFromString(html, 'text/html')
      const internal = dom
        .querySelector('[data-meowdown][data-meowdown-source]')
        ?.getAttribute('data-meowdown-source')
      if (!internal && isSelectionInTableCell(state)) {
        const cells = readCopiedTable(dom)
        if (cells) {
          incoming.set(state, cells)
          return ''
        }
      }
      const markdown =
        internal ?? readParagraphSource(dom) ?? extractStyledPlainText(dom) ?? htmlToMarkdown(html)
      if (!markdown.trim()) return html
      incoming.set(state, markdownToSlice(markdown, state, options))
      return ''
    }),
    Wordgard.clipboardInputFilter.of((slice, state) => {
      const result = incoming.get(state) ?? slice
      incoming.delete(state)
      return result
    }),
  ]
}
