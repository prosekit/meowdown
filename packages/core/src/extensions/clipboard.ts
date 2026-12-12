import { isHTMLElement } from '@ocavue/utils'
import { definePlugin, getNodeType, type PlainExtension } from '@prosekit/core'
import { DOMParser, DOMSerializer, Fragment, Slice } from '@prosekit/pm/model'
import type {
  Attrs,
  Mark,
  ProseMirrorNode,
  ResolvedPos,
  Schema,
  TagParseRule,
} from '@prosekit/pm/model'
import { Plugin, PluginKey } from '@prosekit/pm/state'
import { unwrapListSlice } from 'prosemirror-flat-list'
import { NO_BREAK_SPACE } from 'unicode-by-name'

import { SYNTAX_MARK_CLASS } from '../class-names.ts'
import { htmlToMarkdown } from '../converters/html-to-md.ts'
import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { parsePositiveInteger } from '../utils/parse-integer.ts'

import type { MeowdownHeadingAttrs } from './heading.ts'
import type { MdFileAttrs, MdImageAttrs, MdLinkTextAttrs, MdWikilinkAttrs } from './inline-marks.ts'
import { groupInlineRuns, hasSyntaxMark } from './inline-runs.ts'
import { listClipboardDOM, normalizeClipboardLists } from './list.ts'
import { getMarkMode } from './mark-mode-config.ts'
import type { MarkMode } from './mark-mode.ts'
import { isMarkOfType, type MarkName } from './mark-names.ts'
import { isNodeOfType, type NodeName } from './node-names.ts'
import { getNodeBuildersForSchema } from './schema.ts'

const SEMANTIC_TAGS: Partial<Record<MarkName, string>> = {
  mdStrong: 'strong',
  mdEm: 'em',
  mdCode: 'code',
  mdDel: 'del',
  mdHighlight: 'mark',
  mdLinkText: 'a',
}

const TABLE_WRAPPERS: Record<string, readonly string[]> = {
  TR: ['tbody', 'table'],
  TD: ['tr', 'tbody', 'table'],
  TH: ['tr', 'tbody', 'table'],
}

const STYLE_ONLY_SELECTOR = 'html,head,body,meta,style,title,div,span,p,br,font,wbr'

const clipboardKey = new PluginKey('meowdown-clipboard')

function getSingleOpenTextblock(slice: Slice): ProseMirrorNode | undefined {
  if (slice.openStart === 0 || slice.openEnd === 0) return undefined
  let node: ProseMirrorNode | undefined
  let fragment = slice.content
  let depth = Math.min(slice.openStart, slice.openEnd)
  while (depth > 0) {
    if (fragment.childCount !== 1) return undefined
    node = fragment.child(0)
    fragment = node.content
    depth--
  }
  return node?.isTextblock ? node : undefined
}

/**
 * Unwrap single-item list slices and flatten single-block open selections to a
 * plain paragraph so both `text/plain` and `text/html` copy inline text without
 * heading, blockquote, code-fence, or table wrappers.
 */
function transformCopiedSlice(schema: Schema, slice: Slice): Slice {
  slice = unwrapListSlice(slice)
  const textblock = getSingleOpenTextblock(slice)
  if (textblock == null) return slice
  if (textblock.type.spec.code) return new Slice(Fragment.from(textblock), 1, 1)
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  return new Slice(Fragment.from(paragraph.create(undefined, textblock.content)), 1, 1)
}

function appendTextWithBreaks(parent: HTMLElement, text: string): void {
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (i > 0) parent.append(document.createElement('br'))
    if (line) parent.append(document.createTextNode(line))
  }
}

function atomUnitToDOM(atom: Mark, sourceText: string): Node {
  switch (atom.type.name as MarkName) {
    case 'mdImage': {
      const attrs = atom.attrs as MdImageAttrs
      const image = document.createElement('img')
      image.setAttribute('src', attrs.src)
      if (attrs.alt) image.setAttribute('alt', attrs.alt)
      if (attrs.title) image.setAttribute('title', attrs.title)
      if (attrs.width != null) image.setAttribute('width', String(attrs.width))
      if (attrs.height != null) image.setAttribute('height', String(attrs.height))
      return image
    }
    case 'mdWikilink': {
      const attrs = atom.attrs as MdWikilinkAttrs
      return document.createTextNode(attrs.display || attrs.target)
    }
    case 'mdFile': {
      const attrs = atom.attrs as MdFileAttrs
      const anchor = document.createElement('a')
      anchor.setAttribute('href', attrs.href)
      anchor.textContent = attrs.name || attrs.href
      return anchor
    }
    case 'mdMath':
    default:
      return document.createTextNode(sourceText)
  }
}

function semanticTextblockDOM(
  tagName: string,
  node: ProseMirrorNode,
  attrs: Record<string, string | undefined> = {},
): HTMLElement {
  const element = document.createElement(tagName)
  element.setAttribute('data-md', node.textContent)
  for (const [name, value] of Object.entries(attrs)) {
    if (value != null) element.setAttribute(name, value)
  }

  const open: Array<{ mark: Mark; element: HTMLElement }> = []
  const syncMarks = (marks: readonly Mark[]): HTMLElement => {
    const semantic = marks.filter((mark) => SEMANTIC_TAGS[mark.type.name as MarkName] != null)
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
      const wrapper = document.createElement(SEMANTIC_TAGS[mark.type.name as MarkName] ?? 'span')
      if (isMarkOfType(mark, 'mdLinkText')) {
        wrapper.setAttribute('href', (mark.attrs as MdLinkTextAttrs).href)
      }
      ;(open.at(-1)?.element ?? element).append(wrapper)
      open.push({ mark, element: wrapper })
    }
    return open.at(-1)?.element ?? element
  }

  for (const run of groupInlineRuns(node)) {
    if (run.atom != null) {
      syncMarks(run.children[0].marks).append(atomUnitToDOM(run.atom, run.text))
      continue
    }
    for (const child of run.children) {
      if (hasSyntaxMark(child.marks)) continue
      appendTextWithBreaks(syncMarks(child.marks), child.text ?? '')
    }
  }
  return element
}

export function paragraphClipboardDOM(node: ProseMirrorNode): HTMLElement {
  return semanticTextblockDOM('p', node)
}

export function headingClipboardDOM(node: ProseMirrorNode): HTMLElement {
  const attrs = node.attrs as MeowdownHeadingAttrs
  return semanticTextblockDOM(`h${attrs.level}`, node, {
    'data-setext-underline':
      attrs.setextUnderline != null ? String(attrs.setextUnderline) : undefined,
    'data-closing-hashes': attrs.closingHashes != null ? String(attrs.closingHashes) : undefined,
  })
}

class ClipboardSerializer extends DOMSerializer {
  constructor(schema: Schema) {
    super(
      {
        ...DOMSerializer.nodesFromSchema(schema),
        ['paragraph' satisfies NodeName]: (node) => ({ dom: paragraphClipboardDOM(node) }),
        ['heading' satisfies NodeName]: (node) => ({ dom: headingClipboardDOM(node) }),
        ['list' satisfies NodeName]: listClipboardDOM,
      },
      DOMSerializer.marksFromSchema(schema),
    )
  }

  override serializeFragment(
    ...args: Parameters<DOMSerializer['serializeFragment']>
  ): ReturnType<DOMSerializer['serializeFragment']> {
    const fragment = normalizeClipboardLists(super.serializeFragment(...args))
    for (const child of fragment.children) {
      child.setAttribute('data-meowdown', '')
    }
    return fragment
  }
}

const clipboardSerializerCache = new WeakMap<Schema, DOMSerializer>()

function getClipboardSerializer(schema: Schema): DOMSerializer {
  let serializer = clipboardSerializerCache.get(schema)
  if (serializer == null) {
    serializer = new ClipboardSerializer(schema)
    clipboardSerializerCache.set(schema, serializer)
  }
  return serializer
}

function stripNode(node: ProseMirrorNode): ProseMirrorNode {
  if (node.isTextblock) {
    const schema = node.type.schema
    const parts: ProseMirrorNode[] = []
    for (const run of groupInlineRuns(node)) {
      if (run.atom != null) {
        if (isMarkOfType(run.atom, 'mdWikilink')) {
          const attrs = run.atom.attrs as MdWikilinkAttrs
          const visible = attrs.display || attrs.target
          if (visible) parts.push(schema.text(visible))
        } else {
          parts.push(...run.children)
        }
        continue
      }
      for (const child of run.children) {
        if (!hasSyntaxMark(child.marks)) parts.push(child)
      }
    }
    return node.copy(Fragment.from(parts))
  }
  return node.childCount > 0 ? node.copy(Fragment.from(node.content.content.map(stripNode))) : node
}

function flattenToParagraph(schema: Schema, node: ProseMirrorNode): ProseMirrorNode {
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  const text = node.textBetween(0, node.content.size, '\n', '\n')
  return paragraph.create(undefined, text ? schema.text(text) : undefined)
}

function serializePlainText(schema: Schema, slice: Slice, mode: MarkMode): string {
  if (
    slice.openStart > 0 &&
    slice.openEnd > 0 &&
    slice.content.childCount === 1 &&
    slice.content.child(0).type.spec.code
  ) {
    return slice.content.child(0).textContent
  }
  let fragment =
    mode === 'hide' ? Fragment.from(slice.content.content.map(stripNode)) : slice.content
  if (slice.openStart > 0 && fragment.childCount > 0 && isNodeOfType(fragment.child(0), 'table')) {
    const firstCell = fragment.child(0).firstChild?.firstChild
    if (firstCell != null && isNodeOfType(firstCell, 'tableCell')) {
      fragment = fragment.replaceChild(0, flattenToParagraph(schema, fragment.child(0)))
    }
  }
  let doc: ProseMirrorNode | undefined
  try {
    doc = schema.topNodeType.createAndFill(undefined, fragment) ?? undefined
  } catch {
    doc = undefined
  }
  if (!doc) return fragment.textBetween(0, fragment.size, '\n', '\n')
  return docToMarkdown(doc).replace(/\n+$/, '')
}

/**
 * Serialize a slice to the clipboard flavors a `MarkdownEditor` copy writes
 * (`text` for `text/plain`, `html` for `text/html`) without an `EditorView`.
 * The slice's textblocks must carry inline marks.
 */
export function serializeClipboardSlice(
  schema: Schema,
  slice: Slice,
  mode: MarkMode,
): { text: string; html: string } {
  // Follows `serializeForClipboard`:
  // https://code.haverbeke.berlin/prosemirror/prosemirror-view/src/tag/1.44.3/src/clipboard.ts#L6-L41
  slice = transformCopiedSlice(schema, slice)
  const text =
    serializePlainText(schema, slice, mode) ||
    slice.content.textBetween(0, slice.content.size, '\n\n')

  const context: Array<string | Attrs | null> = []
  let { content, openStart, openEnd } = slice
  while (
    openStart > 1 &&
    openEnd > 1 &&
    content.childCount === 1 &&
    content.child(0).childCount === 1
  ) {
    openStart--
    openEnd--
    const node = content.child(0)
    const isDefault = !node.type.hasRequiredAttrs() && node.attrs === node.type.create().attrs
    context.push(node.type.name, isDefault ? null : node.attrs)
    content = node.content
  }

  const wrap = document.createElement('div')
  wrap.append(getClipboardSerializer(schema).serializeFragment(content))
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
  return { text, html: wrap.innerHTML }
}

function createSourceTextRule(
  tag: string,
  node: NodeName,
  getAttrs?: TagParseRule['getAttrs'],
): TagParseRule {
  return {
    tag: `${tag}[data-md]`,
    node,
    priority: 100,
    getAttrs,
    getContent: (dom, schema) => {
      const source = isHTMLElement(dom) ? (dom.getAttribute('data-md') ?? '') : ''
      return source ? Fragment.from(schema.text(source)) : Fragment.empty
    },
  }
}

function createClipboardParser(schema: Schema): DOMParser {
  const headingRules = [1, 2, 3, 4, 5, 6].map((level) => {
    return createSourceTextRule(`h${level}`, 'heading', (dom) => ({
      level,
      setextUnderline: parsePositiveInteger(dom.getAttribute('data-setext-underline')) ?? null,
      closingHashes: parsePositiveInteger(dom.getAttribute('data-closing-hashes')) ?? null,
    }))
  })
  return new DOMParser(schema, [
    createSourceTextRule('p', 'paragraph'),
    ...headingRules,
    ...DOMParser.fromSchema(schema).rules,
  ])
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

function markdownToSlice(schema: Schema, raw: string): Slice {
  const trimmed = raw.replaceAll(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\n+$/, '')
  if (!trimmed) return Slice.empty
  const doc = markdownToDoc(trimmed, { nodes: getNodeBuildersForSchema(schema) })
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  const openStart = doc.childCount > 0 && doc.child(0).type === paragraph ? 1 : 0
  const openEnd = doc.childCount > 0 && doc.child(doc.childCount - 1).type === paragraph ? 1 : 0
  return new Slice(doc.content, openStart, openEnd)
}

function defaultTextSlice(schema: Schema, text: string, $context: ResolvedPos): Slice {
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  const marks = $context.marks()
  const blocks = text.split(/(?:\r\n?|\n)+/).map((line) => {
    return paragraph.create(undefined, line ? schema.text(line, marks) : undefined)
  })
  return new Slice(Fragment.from(blocks), 1, 1)
}

function isInsideTableCell($pos: ResolvedPos): boolean {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth)
    if (isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) return true
  }
  return false
}

// Follows `pastedCells`:
// https://github.com/ProseMirror/prosemirror-tables/blob/v1.8.5/src/copypaste.ts#L38-L51
function isTableCellsSlice(slice: Slice): boolean {
  let { content, openStart, openEnd } = slice
  while (
    content.childCount === 1 &&
    ((openStart > 0 && openEnd > 0) || content.child(0).type.spec.tableRole === 'table')
  ) {
    openStart--
    openEnd--
    content = content.child(0).content
  }
  const role: unknown = content.firstChild?.type.spec.tableRole
  return role === 'row' || role === 'cell' || role === 'header_cell'
}

function flattenSliceForTableCell(schema: Schema, slice: Slice): Slice {
  if (slice.size === 0 || isTableCellsSlice(slice)) return slice
  if (
    slice.content.childCount === 1 &&
    isNodeOfType(slice.content.child(0), 'paragraph') &&
    slice.openStart === 1 &&
    slice.openEnd === 1
  ) {
    return slice
  }
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  const text = slice.content.textBetween(0, slice.content.size, '\n', '\n')
  return new Slice(
    Fragment.from(paragraph.create(undefined, text ? schema.text(text) : undefined)),
    1,
    1,
  )
}

/**
 * The clipboard pipeline: semantic HTML with `data-md` / `data-meowdown` plus
 * markdown `text/plain` on copy; `data-md` parsing, foreign-HTML markdown
 * conversion, and blank-line-aware plain text parsing on paste.
 */
export function defineClipboard(): PlainExtension {
  return definePlugin(({ schema }) => {
    let pendingSlice: Slice | undefined
    return new Plugin({
      key: clipboardKey,
      props: {
        transformCopied: (slice, view) => transformCopiedSlice(view.state.schema, slice),
        clipboardSerializer: getClipboardSerializer(schema),
        clipboardTextSerializer: (slice, view) => {
          return serializePlainText(view.state.schema, slice, getMarkMode(view.state))
        },
        clipboardParser: createClipboardParser(schema),
        transformPastedHTML: (html, view) => {
          if (isMeowdownClipboardHTML(html)) return html
          if (view.state.selection.$from.parent.type.spec.code) return html
          const markdown = extractStyledPlainText(html) ?? htmlToMarkdown(html)
          if (!markdown.trim()) return html
          pendingSlice = markdownToSlice(view.state.schema, markdown)
          return ''
        },
        clipboardTextParser: (text, $context, plain, view) => {
          const { schema: stateSchema } = view.state
          if (plain) return defaultTextSlice(stateSchema, text, $context)
          return (pendingSlice = markdownToSlice(stateSchema, text))
        },
        transformPasted: (slice, view) => {
          if (pendingSlice != null) {
            slice = pendingSlice
            pendingSlice = undefined
          }
          if (isInsideTableCell(view.state.selection.$from)) {
            return flattenSliceForTableCell(view.state.schema, slice)
          }
          return slice
        },
      },
    })
  })
}
