import {
  getAutolinkHref,
  LEZER_NODE_IDS,
  parseInline,
  type InlineElement,
} from '@meowdown/markdown'
import { Mark } from 'wordgard/doc'

import { MdPack } from '../schema/index.ts'

import {
  packAttrsEqual,
  type MdFileAttrs,
  type MdLinkTextAttrs,
  type MdMathAttrs,
  type MdPackAttrs,
} from './inline-marks.ts'
import { parseMagicComment, type MagicComment } from './magic-comment.ts'
import type { MarkChunk } from './mark-chunk.ts'
import { marksEqual } from './marks-equal.ts'
import {
  normalizeReferenceLabel,
  type ReferenceDefinition,
  type ReferenceDefinitions,
} from './reference-links.ts'
import type { TypedMarkBuilders } from './schema.ts'
import { parseWikiEmbed, wikiEmbedBasename, type WikiEmbedOptions } from './wiki-embed.ts'
import type { WikilinkOptions } from './wikilink.ts'

type SingletonMarkName =
  | 'mdEm'
  | 'mdStrong'
  | 'mdCode'
  | 'mdDel'
  | 'mdHighlight'
  | 'mdMark'
  | 'mdLinkUri'
  | 'mdLinkTitle'
  | 'mdTag'

/**
 * Lookup from Lezer node type id to the singleton Wordgard mark builder name.
 */
const MARK_NAME_BY_TYPE_ID: ReadonlyMap<number, SingletonMarkName> = new Map([
  [LEZER_NODE_IDS.Emphasis, 'mdEm'],
  [LEZER_NODE_IDS.StrongEmphasis, 'mdStrong'],
  [LEZER_NODE_IDS.InlineCode, 'mdCode'],
  [LEZER_NODE_IDS.Strikethrough, 'mdDel'],
  [LEZER_NODE_IDS.Highlight, 'mdHighlight'],
  [LEZER_NODE_IDS.EmphasisMark, 'mdMark'],
  [LEZER_NODE_IDS.CodeMark, 'mdMark'],
  [LEZER_NODE_IDS.LinkMark, 'mdMark'],
  [LEZER_NODE_IDS.StrikethroughMark, 'mdMark'],
  [LEZER_NODE_IDS.HighlightMark, 'mdMark'],
  [LEZER_NODE_IDS.URL, 'mdLinkUri'],
  [LEZER_NODE_IDS.LinkTitle, 'mdLinkTitle'],
  [LEZER_NODE_IDS.Hashtag, 'mdTag'],
  [LEZER_NODE_IDS.WikilinkMark, 'mdMark'],
])

function getGenericPackKey(type: number) {
  switch (type) {
    case LEZER_NODE_IDS.Emphasis:
      return 'italic'
    case LEZER_NODE_IDS.StrongEmphasis:
      return 'bold'
    case LEZER_NODE_IDS.InlineCode:
      return 'code'
    case LEZER_NODE_IDS.Strikethrough:
      return 'del'
    case LEZER_NODE_IDS.Highlight:
      return 'highlight'
    default:
      return
  }
}

export interface FileLinkPayload {
  href: string
  label: string
  title: string
}

export type FileLinkResolver = (link: FileLinkPayload) => boolean

export interface FileLinkOptions {
  resolveFileLink?: FileLinkResolver | undefined
}

export type InlineMarkOptions = FileLinkOptions &
  WikiEmbedOptions &
  WikilinkOptions & {
    referenceDefinitions?: ReferenceDefinitions | undefined
  }

export interface InlineMarkContext {
  referenceDefinitions?: ReferenceDefinitions | undefined
  isReferenceDefinition?: boolean | undefined
  referencedKeys?: Set<string> | undefined
}

/**
 * Walk a textblock's inline content and produce a list of mark chunks
 * with positions relative to the start of `text` (i.e. zero-based).
 * Callers shift the chunks into the document's coordinate space.
 */
export function inlineTextToMarkChunks(
  marks: TypedMarkBuilders,
  text: string,
  options?: InlineMarkOptions,
): MarkChunk[] {
  return inlineTextToMarkChunksWithContext(marks, text, options)
}

export function inlineTextToMarkChunksWithContext(
  marks: TypedMarkBuilders,
  text: string,
  options?: InlineMarkOptions,
  context?: InlineMarkContext,
): MarkChunk[] {
  const elements = parseInline(text)
  const out: MarkChunk[] = []
  walk(elements, Mark.none, 0, text.length, text, marks, out, options, context)
  return out
}

function addMarks(base: Mark.Set, ...extra: readonly Mark[]): Mark.Set {
  let set = base
  for (const mark of extra) {
    set = mark.addToSet(set)
  }
  return set
}

/**
 * The pack of one unit starting at `from`. When the chunk ending exactly there
 * closes a unit whose pack contains an equal `MdPackAttrs` entry (not inherited
 * from `parentMarks`), create it with `slot: 1` instead so adjacent same-kind
 * units do not merge into one mark run.
 */
function createUnitPack(
  marks: TypedMarkBuilders,
  out: readonly MarkChunk[],
  parentMarks: Mark.Set,
  from: number,
  attrs: MdPackAttrs,
): Mark<readonly MdPackAttrs[]> {
  const previous = out.at(-1)
  if (previous != null && previous[1] === from) {
    const prevPacks = MdPack.isInSet(previous[2])?.value
    if (prevPacks != null && prevPacks.some((entry) => packAttrsEqual(entry, attrs))) {
      const parentPacks = MdPack.isInSet(parentMarks)?.value
      const inParent = parentPacks?.some((entry) => packAttrsEqual(entry, attrs)) ?? false
      if (!inParent) {
        return marks.mdPack.create([{ ...attrs, slot: 1 }])
      }
    }
  }
  return marks.mdPack.create([attrs])
}

function unquoteTitle(raw: string): string {
  return raw.slice(1, -1).replaceAll(/\\(.)/g, '$1')
}

function walk(
  nodes: readonly InlineElement[],
  parentMarks: Mark.Set,
  rangeStart: number,
  rangeEnd: number,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  let pos = rangeStart
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]
    if (node.to <= pos) continue
    if (node.from > pos) {
      emit(out, pos, node.from, parentMarks)
    }
    const atomEnd = walkAtomChild(nodes, index, parentMarks, text, marks, out, options, context)
    if (atomEnd != null) {
      pos = atomEnd
      continue
    }
    if (node.type === LEZER_NODE_IDS.URL) {
      const trailing = takeMagicComments(nodes, index, text)
      if (trailing?.magic.noLink) {
        walkUnlinkedURL(node, trailing, parentMarks, marks, out)
        pos = trailing.to
        continue
      }
    }
    walkNode(node, parentMarks, text, marks, out, options, context)
    pos = node.to
  }
  if (pos < rangeEnd) {
    emit(out, pos, rangeEnd, parentMarks)
  }
}

function walkNode(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  switch (node.type) {
    case LEZER_NODE_IDS.Link:
      return walkLink(node, parentMarks, text, marks, out, options, context)
    case LEZER_NODE_IDS.InlineMath:
      return walkMath(node, parentMarks, text, marks, out)
    case LEZER_NODE_IDS.Autolink:
      return walkAutolink(node, parentMarks, text, marks, out)
    case LEZER_NODE_IDS.URL:
      return walkURL(node, parentMarks, text, marks, out)
    default:
      return walkGenericNode(node, parentMarks, text, marks, out, options, context)
  }
}

function walkAtomChild(
  nodes: readonly InlineElement[],
  index: number,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): number | undefined {
  const node = nodes[index]
  switch (node.type) {
    case LEZER_NODE_IDS.Wikilink:
      walkWikilink(node, parentMarks, text, marks, out, options)
      return node.to
    case LEZER_NODE_IDS.WikiEmbed:
      walkWikiEmbed(node, parentMarks, text, marks, out, options)
      return node.to
    case LEZER_NODE_IDS.Image: {
      const trailing = takeMagicComments(nodes, index, text)
      walkImage(node, parentMarks, text, marks, out, options, context, trailing)
      return trailing ? trailing.to : node.to
    }
    default:
      return undefined
  }
}

function walkGenericNode(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  const packKey = getGenericPackKey(node.type)
  const packMark =
    packKey &&
    createUnitPack(marks, out, parentMarks, node.from, { key: packKey, revealInFocus: true })
  const base = packMark ? packMark.addToSet(parentMarks) : parentMarks
  const maybeMarkName = MARK_NAME_BY_TYPE_ID.get(node.type)
  const childMarks = maybeMarkName ? marks[maybeMarkName].create().addToSet(base) : base
  if (node.children.length === 0) {
    emit(out, node.from, node.to, childMarks)
  } else {
    walk(node.children, childMarks, node.from, node.to, text, marks, out, options, context)
  }
}

function walkAutolink(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const urlNode = node.children.find((child) => child.type === LEZER_NODE_IDS.URL)
  const href = urlNode ? (getAutolinkHref(text.slice(urlNode.from, urlNode.to)) ?? '') : ''
  const base = createUnitPack(marks, out, parentMarks, node.from, {
    key: 'link-angle',
    data: { href },
    revealInFocus: true,
  }).addToSet(parentMarks)
  let pos = node.from
  for (const child of node.children) {
    if (child.from > pos) {
      emit(out, pos, child.from, base)
    }
    const childMark =
      child.type === LEZER_NODE_IDS.URL
        ? href
          ? marks.mdLinkText.create({ href } satisfies MdLinkTextAttrs)
          : marks.mdLinkUri.create()
        : marks.mdMark.create()
    emit(out, child.from, child.to, childMark.addToSet(base))
    pos = child.to
  }
  if (pos < node.to) {
    emit(out, pos, node.to, base)
  }
}

function walkURL(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const href = getAutolinkHref(text.slice(node.from, node.to))
  if (!href) {
    emit(out, node.from, node.to, marks.mdLinkUri.create().addToSet(parentMarks))
    return
  }
  emit(
    out,
    node.from,
    node.to,
    addMarks(
      parentMarks,
      createUnitPack(marks, out, parentMarks, node.from, {
        key: 'link-bare',
        data: { href },
      }),
      marks.mdLinkText.create({ href } satisfies MdLinkTextAttrs),
    ),
  )
}

function walkUnlinkedURL(
  node: InlineElement,
  trailing: FoldedMagicComments,
  parentMarks: Mark.Set,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const base = createUnitPack(marks, out, parentMarks, node.from, {
    key: 'noLink',
    revealInFocus: true,
  }).addToSet(parentMarks)
  emit(out, node.from, node.to, base)
  emit(out, node.to, trailing.to, marks.mdMark.create().addToSet(base))
}

function walkLink(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  const parts = scanLinkParts(node)
  const resolution = resolveLink(parts, text, context)
  if (resolution == null) {
    walkUnresolvedLink(node, parentMarks, text, marks, out, options, context)
    return
  }
  const fileMark = claimFileLink(parts, resolution, text, marks, options)
  if (fileMark) {
    emit(
      out,
      node.from,
      node.to,
      addMarks(
        parentMarks,
        createUnitPack(marks, out, parentMarks, node.from, { key: 'file' }),
        fileMark,
      ),
    )
    return
  }
  walkResolvedLink(node, parts, resolution, parentMarks, text, marks, out, options, context)
}

interface LinkParts {
  labelFrom: number
  labelTo: number
  urlNode: InlineElement | null
  titleNode: InlineElement | null
  referenceLabelNode: InlineElement | null
  linkMarkCount: number
}

function scanLinkParts(node: InlineElement): LinkParts {
  let labelFrom = -1
  let labelTo = -1
  let urlNode: InlineElement | null = null
  let titleNode: InlineElement | null = null
  let referenceLabelNode: InlineElement | null = null
  let bracketCount = 0
  let linkMarkCount = 0
  for (const child of node.children) {
    const childType = child.type
    if (childType === LEZER_NODE_IDS.LinkMark) {
      linkMarkCount++
      bracketCount++
      if (bracketCount === 1) labelFrom = child.to
      if (bracketCount === 2) labelTo = child.from
    } else if (urlNode == null && bracketCount >= 2 && childType === LEZER_NODE_IDS.URL) {
      urlNode = child
    } else if (titleNode == null && childType === LEZER_NODE_IDS.LinkTitle) {
      titleNode = child
    } else if (referenceLabelNode == null && childType === LEZER_NODE_IDS.LinkLabel) {
      referenceLabelNode = child
    }
  }
  return {
    labelFrom,
    labelTo,
    urlNode,
    titleNode,
    referenceLabelNode,
    linkMarkCount,
  }
}

interface ResolvedLink {
  href: string
  title: string
  isReference: boolean
}

function resolveLink(
  parts: LinkParts,
  text: string,
  context: InlineMarkContext | undefined,
): ResolvedLink | undefined {
  if (parts.linkMarkCount >= 3) {
    return {
      href: parts.urlNode == null ? '' : text.slice(parts.urlNode.from, parts.urlNode.to),
      title:
        parts.titleNode == null
          ? ''
          : unquoteTitle(text.slice(parts.titleNode.from, parts.titleNode.to)),
      isReference: false,
    }
  }

  if (parts.labelFrom < 0 || parts.labelTo < 0) return
  if (context?.isReferenceDefinition === true) return
  const visibleLabel = text.slice(parts.labelFrom, parts.labelTo)
  const explicitLabel =
    parts.referenceLabelNode == null
      ? visibleLabel
      : text.slice(parts.referenceLabelNode.from + 1, parts.referenceLabelNode.to - 1) ||
        visibleLabel
  const key = normalizeReferenceLabel(explicitLabel)
  if (key === '') return

  context?.referencedKeys?.add(key)
  const definition: ReferenceDefinition | undefined = context?.referenceDefinitions?.get(key)
  if (definition == null) return
  return { href: definition.href, title: definition.title, isReference: true }
}

function walkUnresolvedLink(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  const children = node.children.filter((child) => {
    return child.type !== LEZER_NODE_IDS.LinkMark && child.type !== LEZER_NODE_IDS.LinkLabel
  })
  walk(children, parentMarks, node.from, node.to, text, marks, out, options, context)
}

function hrefBasename(href: string): string {
  const path = href.split(/[?#]/, 1)[0]
  const segment = path.split(/[/\\]/).findLast(Boolean) ?? path
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function claimFileLink(
  parts: LinkParts,
  resolution: ResolvedLink,
  text: string,
  marks: TypedMarkBuilders,
  options: InlineMarkOptions | undefined,
): Mark | undefined {
  const resolveFileLink = options?.resolveFileLink
  if (!resolveFileLink) return undefined
  const { labelFrom, labelTo } = parts
  if (labelFrom < 0 || labelTo < 0) return undefined
  const { href, title } = resolution
  if (!href) return undefined
  const label = text.slice(labelFrom, labelTo)
  if (!resolveFileLink({ href, label, title })) return undefined
  const name = label || hrefBasename(href)
  return marks.mdFile.create({ href, name, title } satisfies MdFileAttrs)
}

function walkResolvedLink(
  node: InlineElement,
  parts: LinkParts,
  resolution: ResolvedLink,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  const { labelTo: labelEnd } = parts
  const { href, title, isReference } = resolution
  const linkTextMark = marks.mdLinkText.create({
    href,
  } satisfies MdLinkTextAttrs)
  const inLabel = (pos: number): boolean => labelEnd >= 0 && pos < labelEnd
  const pack = createUnitPack(marks, out, parentMarks, node.from, {
    key: isReference ? 'link-reference' : 'link-inline',
    data: { href, title },
    revealInFocus: true,
  })
  const base = pack.addToSet(parentMarks)

  let pos = node.from
  for (let index = 0; index < node.children.length; index++) {
    const child = node.children[index]
    if (child.to <= pos) continue
    if (child.from > pos) {
      const gapMarks = inLabel(pos)
        ? linkTextMark.addToSet(base)
        : marks.mdMark.create().addToSet(base)
      emit(out, pos, child.from, gapMarks)
    }
    const baseForChild = inLabel(child.from) ? linkTextMark.addToSet(base) : base
    const atomEnd = walkAtomChild(
      node.children,
      index,
      baseForChild,
      text,
      marks,
      out,
      options,
      context,
    )
    if (atomEnd != null) {
      pos = atomEnd
      continue
    }
    if (isReference && child.type === LEZER_NODE_IDS.LinkLabel) {
      emit(out, child.from, child.to, marks.mdMark.create().addToSet(baseForChild))
      pos = child.to
      continue
    }
    if (child.type === LEZER_NODE_IDS.URL && inLabel(child.from)) {
      emit(out, child.from, child.to, baseForChild)
      pos = child.to
      continue
    }
    const maybeMarkName = MARK_NAME_BY_TYPE_ID.get(child.type)
    const childMarks = maybeMarkName
      ? marks[maybeMarkName].create().addToSet(baseForChild)
      : baseForChild
    if (child.children.length === 0) {
      emit(out, child.from, child.to, childMarks)
    } else {
      walk(child.children, childMarks, child.from, child.to, text, marks, out, options, context)
    }
    pos = child.to
  }
  if (pos < node.to) {
    emit(out, pos, node.to, base)
  }
}

interface FoldedMagicComments {
  magic: MagicComment
  to: number
}

function takeMagicComments(
  nodes: readonly InlineElement[],
  index: number,
  text: string,
): FoldedMagicComments | undefined {
  let magic: MagicComment | undefined
  let to = nodes[index].to
  for (let i = index + 1; i < nodes.length; i++) {
    const next = nodes[i]
    if (next.type !== LEZER_NODE_IDS.Comment || next.from !== to) break
    const parsed = parseMagicComment(text.slice(next.from, next.to))
    if (!parsed) break
    magic ??= parsed
    to = next.to
  }
  if (!magic) return undefined
  return { magic, to }
}

function walkImage(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
  trailing?: FoldedMagicComments,
): void {
  const parts = scanLinkParts(node)
  const resolution = resolveLink(parts, text, context)
  if (resolution == null) {
    walkUnresolvedLink(node, parentMarks, text, marks, out, options, context)
    if (trailing != null) emit(out, node.to, trailing.to, parentMarks)
    return
  }

  const bracketNodes = node.children.filter((child) => child.type === LEZER_NODE_IDS.LinkMark)

  const src: string = resolution.href
  const alt: string =
    bracketNodes.length >= 2 ? text.slice(bracketNodes[0].to, bracketNodes[1].from) : ''
  const title: string = resolution.title
  const width = trailing?.magic.width ?? null
  const height = trailing?.magic.height ?? null
  const snapshot = trailing?.magic.snapshot ?? null
  const to = trailing?.to ?? node.to

  emit(
    out,
    node.from,
    to,
    addMarks(
      parentMarks,
      createUnitPack(marks, out, parentMarks, node.from, { key: 'image' }),
      marks.mdImage.create({
        src,
        alt,
        title,
        width,
        height,
        snapshot,
        syntax: null,
        wikiTarget: null,
      }),
    ),
  )
}

function walkMath(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const markNodes = node.children.filter((child) => child.type === LEZER_NODE_IDS.InlineMathMark)
  if (markNodes.length < 2) {
    emit(out, node.from, node.to, parentMarks)
    return
  }
  const formula = text.slice(markNodes[0].to, markNodes[1].from)
  const base = addMarks(
    parentMarks,
    createUnitPack(marks, out, parentMarks, node.from, {
      key: 'math',
      revealInFocus: true,
      revealInHide: true,
    }),
    marks.mdMath.create({ formula } satisfies MdMathAttrs),
  )
  emit(out, node.from, markNodes[0].to, marks.mdMark.create().addToSet(base))
  emit(out, markNodes[0].to, markNodes[1].from, base)
  emit(out, markNodes[1].from, node.to, marks.mdMark.create().addToSet(base))
}

function walkWikilink(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: WikilinkOptions | undefined,
): void {
  const source = text.slice(node.from + 2, node.to - 2).trim()
  const resolution = options?.resolveWikilink?.({ target: source })

  emit(
    out,
    node.from,
    node.to,
    addMarks(
      parentMarks,
      createUnitPack(marks, out, parentMarks, node.from, { key: 'wikilink' }),
      marks.mdWikilink.create({
        target: resolution?.target ?? source,
        display: resolution?.display ?? '',
      }),
    ),
  )
}

function walkWikiEmbed(
  node: InlineElement,
  parentMarks: Mark.Set,
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: WikiEmbedOptions | undefined,
): void {
  const embed = parseWikiEmbed(text.slice(node.from, node.to))
  const resolution = options?.resolveWikiEmbed?.(embed)
  if (!resolution) {
    emit(out, node.from, node.to, parentMarks)
    return
  }

  if (resolution.kind === 'image') {
    const src = resolution.src ?? embed.target
    const alt = (resolution.alt ?? embed.display) || wikiEmbedBasename(embed.target)
    emit(
      out,
      node.from,
      node.to,
      addMarks(
        parentMarks,
        createUnitPack(marks, out, parentMarks, node.from, { key: 'image' }),
        marks.mdImage.create({
          src,
          alt,
          title: '',
          width: embed.width,
          height: embed.height,
          snapshot: null,
          syntax: 'wikiEmbed',
          wikiTarget: embed.target,
        }),
      ),
    )
    return
  }

  if (resolution.kind === 'file') {
    const href = resolution.href ?? embed.target
    const name = (resolution.name ?? embed.display) || wikiEmbedBasename(embed.target)
    emit(
      out,
      node.from,
      node.to,
      addMarks(
        parentMarks,
        createUnitPack(marks, out, parentMarks, node.from, { key: 'file' }),
        marks.mdFile.create({ href, name, title: resolution.title ?? '' }),
      ),
    )
    return
  }

  const target = resolution.target ?? embed.target
  const display = resolution.display ?? embed.display
  emit(
    out,
    node.from,
    node.to,
    addMarks(
      parentMarks,
      createUnitPack(marks, out, parentMarks, node.from, { key: 'wikilink' }),
      marks.mdWikilink.create({ target, display }),
    ),
  )
}

function emit(out: MarkChunk[], from: number, to: number, marks: Mark.Set): void {
  if (from >= to) return

  const last = out.at(-1)
  if (last && last[1] === from && marksEqual(last[2], marks)) {
    out[out.length - 1] = [last[0], to, last[2]]
    return
  }
  out.push([from, to, marks])
}
