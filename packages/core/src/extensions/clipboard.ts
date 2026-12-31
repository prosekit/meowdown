import { NO_BREAK_SPACE } from 'unicode-by-name'
import { ChangeSet, Slice, type Node as DocNode, type Plot, type Pos } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, GardState } from 'wordgard/state'

import { SYNTAX_MARK_CLASS } from '../class-names.ts'
import { docToMarkdown } from '../converters/doc-to-md.ts'
import { htmlToMarkdown } from '../converters/html-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'

import { getNodeBuilders, textToLeaves } from './builders.ts'
import { nodesToClipboardDOM } from './clipboard-dom.ts'
import { parseClipboardHTML } from './clipboard-parse.ts'
import {
  EMPTY_SLICE,
  fromWordgardSlice,
  getNodesText,
  sliceRange,
  sliceSelection,
  toWordgardSlice,
  type ChunkSource,
  type MarkedSlice,
  type OpenSlice,
} from './clipboard-slice.ts'
import { getNodeAttrs, getNodeName, type NodeJSONAttrs } from './doc-json.ts'
import type { MdWikilinkAttrs } from './inline-marks.ts'
import { groupInlineRuns, hasSyntaxMark } from './inline-runs.ts'
import { getMarkMode } from './mark-mode-config.ts'
import type { MarkMode } from './mark-mode.ts'
import { isMarkOfType } from './mark-names.ts'
import { createPasteChange, endsInTextblock } from './paste-change.ts'
import {
  Cell,
  CodeBlock,
  getSharedSchema,
  HeaderCell,
  List,
  Paragraph,
  Table,
  TableRow,
} from './schema.ts'

const TABLE_WRAPPERS: Record<string, readonly string[]> = {
  TR: ['tbody', 'table'],
  TD: ['tr', 'tbody', 'table'],
  TH: ['tr', 'tbody', 'table'],
}

const STYLE_ONLY_SELECTOR = 'html,head,body,meta,style,title,div,span,p,br,font,wbr'

/**
 * The clipboard flavors of copied content: `text` for `text/plain`, and `html`
 * for `text/html`.
 */
export interface ClipboardContent {
  text: string
  html: string
}

// Copying text from a deep nested list item copies the text, not the list.
function unwrapListSlice(slice: MarkedSlice): MarkedSlice {
  while (slice.openStart >= 2 && slice.openEnd >= 2 && slice.content.length === 1) {
    const node = slice.content[0]
    if (!node.isPlot || node.type !== List) break
    slice = {
      ...slice,
      content: node.content,
      openStart: slice.openStart - 1,
      openEnd: slice.openEnd - 1,
    }
  }
  return slice
}

function getSingleOpenTextblock({ content, openStart, openEnd }: OpenSlice): Plot | undefined {
  let nodes = content
  for (let depth = Math.min(openStart, openEnd); depth > 0; depth--) {
    if (nodes.length !== 1) return undefined
    const node = nodes[0]
    if (!node.isPlot) return undefined
    if (node.isTextblock) return node
    nodes = node.content
  }
  return undefined
}

/**
 * Unwrap single-item list slices and flatten single-block open selections to a
 * plain paragraph so both `text/plain` and `text/html` copy inline text without
 * heading, blockquote, code-fence, or table wrappers.
 */
function transformCopiedSlice(original: MarkedSlice): MarkedSlice {
  const slice = unwrapListSlice(original)
  const textblock = getSingleOpenTextblock(slice)
  if (textblock == null) return slice
  if (textblock.type === CodeBlock) {
    return { ...slice, content: [textblock], openStart: 1, openEnd: 1 }
  }
  const paragraph = Paragraph.create(textblock.content)
  const chunks = slice.getChunks(textblock)
  return { content: [paragraph], openStart: 1, openEnd: 1, getChunks: () => chunks }
}

function stripNode(node: DocNode, getChunks: ChunkSource): DocNode {
  if (node.isLeaf) return node
  if (!node.isTextblock) {
    return node.tag.create(node.content.map((child) => stripNode(child, getChunks)))
  }
  if (node.type === CodeBlock) return node
  let text = ''
  for (const run of groupInlineRuns(node.textContent(), getChunks(node))) {
    if (run.atom != null) {
      if (isMarkOfType(run.atom, 'mdWikilink')) {
        const attrs = run.atom.attrs as object as MdWikilinkAttrs
        text += attrs.display || attrs.target
      } else {
        text += run.text
      }
      continue
    }
    for (const child of run.children) {
      if (!hasSyntaxMark(child.marks)) text += child.text
    }
  }
  return node.tag.create(textToLeaves(text))
}

function isBodyRowTable(node: DocNode): boolean {
  if (!node.isPlot || node.type !== Table.type) return false
  const row = node.firstChild
  return !!row?.isPlot && row.firstChild?.type === Cell.type
}

function serializePlainText(slice: MarkedSlice, mode: MarkMode): string {
  const { openStart, openEnd, getChunks } = slice
  const first = slice.content.at(0)
  if (
    openStart > 0 &&
    openEnd > 0 &&
    slice.content.length === 1 &&
    first?.isPlot &&
    first.type === CodeBlock
  ) {
    return first.textContent()
  }
  let content =
    mode === 'hide' ? slice.content.map((node) => stripNode(node, getChunks)) : slice.content
  if (openStart > 0 && content.length > 0 && isBodyRowTable(content[0])) {
    const text = getNodesText([content[0]], '\n')
    content = [Paragraph.create(textToLeaves(text)), ...content.slice(1)]
  }
  const schema = getSharedSchema()
  if (!content.every((node) => schema.canContain(schema.docTag.type, node.type))) {
    return getNodesText(content, '\n')
  }
  return docToMarkdown(getNodeBuilders().doc(...content)).replace(/\n+$/, '')
}

function serializeText(slice: MarkedSlice, mode: MarkMode): string {
  return serializePlainText(slice, mode) || getNodesText(slice.content, '\n\n')
}

// Follows `serializeForClipboard`:
// https://code.haverbeke.berlin/prosemirror/prosemirror-view/src/tag/1.44.3/src/clipboard.ts#L6-L41
function serializeHTML(slice: MarkedSlice): string {
  const context: Array<string | NodeJSONAttrs | null> = []
  let { content, openStart, openEnd } = slice
  while (openStart > 1 && openEnd > 1 && content.length === 1) {
    const node = content[0]
    if (!node.isPlot || node.content.length !== 1) break
    openStart--
    openEnd--
    const attrs = getNodeAttrs(node)
    context.push(getNodeName(node) ?? node.name, Object.keys(attrs).length > 0 ? attrs : null)
    content = node.content
  }

  const wrap = document.createElement('div')
  wrap.append(...nodesToClipboardDOM(content, slice.getChunks))
  const wrappers = TABLE_WRAPPERS[wrap.firstElementChild?.tagName ?? ''] ?? []
  for (const wrapper of wrappers) {
    const parent = document.createElement(wrapper)
    parent.append(...wrap.childNodes)
    wrap.append(parent)
  }
  const depth = wrappers.length > 0 ? ` -${wrappers.length}` : ''
  wrap.firstElementChild?.setAttribute(
    'data-pm-slice',
    `${openStart} ${openEnd}${depth} ${JSON.stringify(context)}`,
  )
  return wrap.innerHTML
}

/**
 * Serialize a slice to the clipboard flavors a `MarkdownEditor` copy writes
 * (`text` for `text/plain`, `html` for `text/html`) without an editor.
 * `getChunks` gives the inline marks of the slice's textblocks.
 */
export function serializeClipboardSlice(original: MarkedSlice, mode: MarkMode): ClipboardContent {
  const slice = transformCopiedSlice(original)
  return { text: serializeText(slice, mode), html: serializeHTML(slice) }
}

/**
 * Serialize the content between two positions, the way a copy of that range
 * does. A range around complete blocks keeps the blocks.
 */
export function serializeClipboardRange(
  state: GardState,
  from: number,
  to: number,
): ClipboardContent {
  return serializeClipboardSlice(sliceRange(state, from, to), getMarkMode(state))
}

/**
 * Serialize the selected content, the way a copy does.
 */
export function serializeClipboardSelection(state: GardState): ClipboardContent {
  return serializeClipboardSlice(sliceSelection(state), getMarkMode(state))
}

function isMeowdownClipboardHTML(html: string): boolean {
  return (
    html.includes('data-meowdown') ||
    (html.includes('data-pm-slice') && html.includes(SYNTAX_MARK_CLASS))
  )
}

/**
 * Extract plain markdown source from code-editor HTML (styled `div`/`span`
 * wrappers) instead of escaping its punctuation via `htmlToMarkdown`.
 */
function extractStyledPlainText(html: string): string | undefined {
  const dom = new window.DOMParser().parseFromString(html, 'text/html')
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

function normalizeLineEndings(text: string): string {
  return text.replaceAll(/\r\n?/g, '\n')
}

function markdownToSlice(raw: string): OpenSlice {
  const trimmed = normalizeLineEndings(raw).replace(/^\n+/, '').replace(/\n+$/, '')
  if (!trimmed) return EMPTY_SLICE
  const { content } = markdownToDoc(trimmed)
  return {
    content,
    openStart: content.at(0)?.type === Paragraph.type ? 1 : 0,
    openEnd: content.at(-1)?.type === Paragraph.type ? 1 : 0,
  }
}

function htmlToSlice(html: string): OpenSlice | undefined {
  if (isMeowdownClipboardHTML(html)) return parseClipboardHTML(html)
  const markdown = extractStyledPlainText(html) ?? htmlToMarkdown(html)
  return markdown.trim() ? markdownToSlice(markdown) : undefined
}

function isInCodeBlock(pos: Pos): boolean {
  return pos.textblockParent?.type === CodeBlock
}

function isInTableCell(pos: Pos): boolean {
  const type = pos.textblockParent?.type
  return type === Cell.type || type === HeaderCell.type
}

function isTableCellsSlice(slice: Slice): boolean {
  const types = [...slice.context, ...slice.content.slice(0, 1)].map((token) => {
    return 'type' in token ? token.type : undefined
  })
  return types.some((type) => {
    return (
      type === Table.type ||
      type === TableRow.type ||
      type === Cell.type ||
      type === HeaderCell.type
    )
  })
}

function toInlineSlice(slice: Slice): Slice {
  return Slice.of(textToLeaves(slice.textContent()))
}

function fitSliceForContext(slice: Slice, context: Pos): Slice {
  if (isInCodeBlock(context)) return toInlineSlice(slice)
  if (isInTableCell(context) && !isTableCellsSlice(slice)) return toInlineSlice(slice)
  return slice
}

/**
 * Read clipboard flavors as content for the position `context`. Text in a code
 * block stays as it is.
 */
function readTransfer(html: string, text: string, context: Pos): Slice | undefined {
  if (text && (!html || isInCodeBlock(context))) {
    if (isInCodeBlock(context)) return Slice.of(textToLeaves(normalizeLineEndings(text)))
    return fitSliceForContext(toWordgardSlice(markdownToSlice(text)), context)
  }
  const slice = html ? htmlToSlice(html) : undefined
  return slice && fitSliceForContext(toWordgardSlice(slice), context)
}

/**
 * The place for dropped blocks: between two blocks, not inside a paragraph.
 * Based on `dropPoint`:
 * https://code.haverbeke.berlin/prosemirror/prosemirror-transform/src/tag/1.10.4/src/structure.ts
 */
function findDropPosition(doc: Plot.Doc, position: number, slice: OpenSlice): number {
  const first = slice.content.at(0)
  if (!first || slice.openStart > 0) return position
  const pos = doc.resolve(position)
  let result = position
  for (let parent: Pos.Plot | null = pos.parent; parent; parent = parent.parent) {
    if (doc.schema.canContain(parent.type, first.type)) return result
    if (!parent.parent) break
    result = position <= (parent.start + parent.end) / 2 ? parent.before : parent.after
  }
  return position
}

/**
 * The caret after pasted content that ends at `end`. When no textblock follows
 * the content, the caret goes to the end of its last textblock.
 */
function createPasteSelection(
  context: GardSelection.Context,
  end: number,
  bias: -1 | 1,
): GardSelection {
  const selection = GardSelection.near(context, end, -1, bias)
  if (context.doc.resolve(selection.head).parent.node.inlineContent) return selection
  let position = end
  let node = context.doc.resolve(end).nodeBefore
  while (node?.isPlot) {
    position--
    if (node.isTextblock) return GardSelection.cursor(position)
    node = node.content.at(-1) ?? null
  }
  return selection
}

const pasteContent = /* @__PURE__ */ Wordgard.pasteHandler.of((wg, _event, parsed) => {
  const { doc, selection } = wg.state
  const slice = fromWordgardSlice(parsed)
  const bias = endsInTextblock(slice) ? -1 : 1
  wg.dispatch({
    changes: createPasteChange(doc, selection.from, selection.to, slice),
    selection: (context, changes) => {
      let end: number | undefined
      changes.iterChangedRanges((_fromA, _toA, _fromB, toB) => {
        end ??= toB
      })
      return end == null ? null : createPasteSelection(context, end, bias)
    },
    userEvent: 'input.paste',
    scrollIntoView: true,
  })
  return true
})

const dropContent = /* @__PURE__ */ Wordgard.dropHandler.of((wg, event, position, move) => {
  const data = event.dataTransfer
  if (!data) return false
  const { doc } = wg.state
  const text = data.getData('text/plain') || data.getData('Text')
  const read = readTransfer(data.getData('text/html'), text, doc.resolve(position))
  if (!read) return false
  const slice = fromWordgardSlice(read)
  const target = findDropPosition(doc, position, slice)
  const removal = ChangeSet.create(doc, move ?? [])
  const dropPosition = removal.mapPos(target)
  const insertion = createPasteChange(removal.apply(doc), dropPosition, dropPosition, slice)
  wg.focus()
  wg.dispatch({
    changes: removal.compose(insertion),
    selection: GardSelection.undirectionalRange(
      insertion.mapPos(dropPosition, -1),
      insertion.mapPos(dropPosition, 1),
    ),
    userEvent: move ? 'move.drop' : 'input.drop',
  })
  return true
})

/**
 * The clipboard pipeline: semantic HTML with `data-md` / `data-meowdown` plus
 * markdown `text/plain` on copy; `data-md` parsing, foreign-HTML markdown
 * conversion, and blank-line-aware plain text parsing on paste.
 */
export function defineClipboard(): GardState.Extension {
  // Wordgard filters the HTML and the parsed slice in separate steps of one read.
  let pending: { state: GardState; slice: Slice } | undefined
  return [
    Wordgard.clipboardOutputHTMLFilter.of((_html, state) => {
      return serializeHTML(transformCopiedSlice(sliceSelection(state)))
    }),
    Wordgard.clipboardTextSerializer.of((_slice, state) => {
      return serializeText(transformCopiedSlice(sliceSelection(state)), getMarkMode(state))
    }),
    Wordgard.clipboardInputHTMLFilter.of((html, state) => {
      if (isInCodeBlock(state.sel.from) && !isMeowdownClipboardHTML(html)) return html
      const slice = htmlToSlice(html)
      if (!slice) return html
      pending = { state, slice: toWordgardSlice(slice) }
      return ''
    }),
    Wordgard.clipboardTextParser.of((text, state) => {
      if (isInCodeBlock(state.sel.from)) return Slice.of(textToLeaves(normalizeLineEndings(text)))
      return toWordgardSlice(markdownToSlice(text))
    }),
    Wordgard.clipboardInputFilter.of((parsed, state) => {
      const slice = pending?.state === state ? pending.slice : parsed
      pending = undefined
      return fitSliceForContext(slice, state.sel.from)
    }),
    GardState.prec.lowest([pasteContent, dropContent]),
  ]
}
