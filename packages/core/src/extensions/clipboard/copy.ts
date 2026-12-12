import { getNodeType } from '@prosekit/core'
import { DOMSerializer, Fragment, Slice } from '@prosekit/pm/model'
import type { Attrs, Mark, ProseMirrorNode, Schema } from '@prosekit/pm/model'
import { unwrapListSlice } from 'prosemirror-flat-list'

import { docToMarkdown } from '../../converters/pm-to-md.ts'
import type { MeowdownHeadingAttrs } from '../heading.ts'
import type {
  MdFileAttrs,
  MdImageAttrs,
  MdLinkTextAttrs,
  MdWikilinkAttrs,
} from '../inline-marks.ts'
import { groupInlineRuns, hasSyntaxMark } from '../inline-runs.ts'
import { listClipboardDOM, normalizeClipboardLists } from '../list.ts'
import type { MarkMode } from '../mark-mode.ts'
import { isMarkOfType, type MarkName } from '../mark-names.ts'
import type { NodeName } from '../node-names.ts'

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
export function transformCopiedSlice(schema: Schema, slice: Slice): Slice {
  slice = unwrapListSlice(slice)
  const textblock = getSingleOpenTextblock(slice)
  if (textblock == null) return slice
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
  for (const run of groupInlineRuns(node)) {
    if (run.atom != null) {
      open.length = 0
      element.append(atomUnitToDOM(run.atom, run.text))
      continue
    }
    for (const child of run.children) {
      if (hasSyntaxMark(child.marks)) continue
      const semantic = child.marks.filter((mark) => SEMANTIC_TAGS[mark.type.name as MarkName])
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
      appendTextWithBreaks(open.at(-1)?.element ?? element, child.text ?? '')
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

export function getClipboardSerializer(schema: Schema): DOMSerializer {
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
  if (node.childCount === 0) return node
  const children: ProseMirrorNode[] = []
  node.forEach((child) => {
    children.push(stripNode(child))
  })
  return node.copy(Fragment.from(children))
}

export function serializePlainText(schema: Schema, slice: Slice, mode: MarkMode): string {
  let fragment = slice.content
  if (mode === 'hide') {
    const nodes: ProseMirrorNode[] = []
    fragment.forEach((node) => {
      nodes.push(stripNode(node))
    })
    fragment = Fragment.from(nodes)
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
