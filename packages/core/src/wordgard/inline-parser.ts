import {
  gfmParser,
  type SyntaxNode,
  getAutolinkHref,
  LEZER_NODE_IDS,
  parseInline,
  type InlineElement,
} from '@meowdown/markdown'
import { decodeString } from 'micromark-util-decode-string'
import { normalizeIdentifier } from 'micromark-util-normalize-identifier'

import { parseMagicComment, type MagicComment } from '../extensions/magic-comment.ts'
import {
  parseWikiEmbed,
  wikiEmbedBasename,
  type WikiEmbedOptions,
} from '../extensions/wiki-embed.ts'
export interface ReferenceDefinition {
  key: string
  href: string
  title: string
}

export type ReferenceDefinitions = ReadonlyMap<string, ReferenceDefinition>

const MAX_DEFINITION_LENGTH = 1_024

export function normalizeReferenceLabel(label: string): string {
  return normalizeIdentifier(label)
}

function mayBeReferenceDefinition(text: string): boolean {
  if (text.length > MAX_DEFINITION_LENGTH) return false
  const first = text.search(/\S/)
  if (first < 0 || text.charCodeAt(first) !== 91) return false
  return text.includes(']:', first + 1)
}

function getReferenceNode(text: string): SyntaxNode | undefined {
  if (!mayBeReferenceDefinition(text)) return

  const root = gfmParser.parse(text).topNode
  const reference = root.firstChild
  if (reference?.type.id !== LEZER_NODE_IDS.LinkReference) return
  if (reference.nextSibling != null) return
  return reference
}

function decodeDestination(raw: string): string {
  const value = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw
  return decodeString(value)
}

function decodeTitle(raw: string): string {
  return raw.length < 2 ? '' : decodeString(raw.slice(1, -1))
}

export function parseReferenceDefinition(text: string): ReferenceDefinition | undefined {
  const reference = getReferenceNode(text)
  if (reference == null) return

  const label = reference.getChild('LinkLabel')
  const destination = reference.getChild('URL')
  if (label == null || destination == null) return

  const key = normalizeReferenceLabel(text.slice(label.from + 1, label.to - 1))
  if (key === '') return

  const title = reference.getChild('LinkTitle')
  return {
    key,
    href: decodeDestination(text.slice(destination.from, destination.to)),
    title: title == null ? '' : decodeTitle(text.slice(title.from, title.to)),
  }
}

export interface WikilinkPayload {
  /**
   * The text between the brackets, trimmed. Meowdown reads no syntax inside
   * it: an alias form such as `[[target|alias]]` arrives here whole.
   */
  target: string
}

/**
 * A resolved wikilink.
 */
export interface WikilinkResolution {
  /**
   * Target passed to click and hover handlers. Defaults to the bracketed text.
   */
  target?: string | undefined
  /**
   * Label shown in place of the source. Defaults to the target.
   */
  display?: string | undefined
}

/**
 * Resolves one `[[...]]` wikilink into the target its handlers receive and
 * the label its chip shows; the Markdown source stays as written. Return
 * `undefined` to use the bracketed text as both. The resolver participates
 * in the parse cache, so it must be pure: the same payload must always
 * return the same result.
 */
export type WikilinkResolver = (link: WikilinkPayload) => WikilinkResolution | undefined

/**
 * Host options for wikilink parsing.
 */
export interface WikilinkOptions {
  resolveWikilink?: WikilinkResolver | undefined
}

export interface MdImageAttrs {
  /**
   * The image destination, exactly as written in the source.
   */
  src: string
  /**
   * The image alt text.
   */
  alt: string
  /**
   * The image title, or `''` when the source has none.
   */
  title: string
  /**
   * Display width in CSS pixels from the trailing comment, or `null`.
   */
  width: number | null
  /**
   * Display height in CSS pixels from the trailing comment, or `null`.
   */
  height: number | null
  /**
   * The saved post-embed snapshot from the trailing comment, or `null`.
   */
  snapshot: object | null
  /**
   * `wikiEmbed` when the source is `![[target]]`; otherwise `null`.
   */
  syntax: 'wikiEmbed' | null
  /**
   * Original wiki-embed target used when persisting a resized image, or `null`.
   */
  wikiTarget: string | null
}
export interface MdLinkTextAttrs {
  href: string
}
export interface MdFileAttrs {
  /**
   * The link destination, exactly as written in the source.
   */
  href: string
  /**
   * The display name: the raw label slice, or the `href` basename when the label is empty.
   */
  name: string
  /**
   * The link title, or `''` when the source has none.
   */
  title: string
}
export interface MdWikilinkAttrs {
  /**
   * Target passed to click and hover handlers: the bracketed text unless the
   * host's `resolveWikilink` replaced it.
   */
  target: string
  /**
   * Label shown in place of the source, or `''` to show the target.
   */
  display: string
}
export interface MdMathAttrs {
  /**
   * The TeX source between the dollar delimiters.
   */
  formula: string
}
export type MdPackAttrs =
  | {
      key: 'italic' | 'bold' | 'code' | 'del' | 'highlight'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide?: null | undefined
    }
  | {
      key: 'link-inline' | 'link-reference'
      data: { href: string; title: string }
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide?: null | undefined
    }
  | {
      key: 'link-angle'
      data: { href: string }
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide?: null | undefined
    }
  | {
      // A bare autolink (`https://a.com`, `www.a.com`, `a@b.com`) is all
      // visible content with no hidden syntax, so no mode reveals it; the
      // pack only carries the resolved `href`.
      key: 'link-bare'
      data: { href: string }
      slot?: 1 | null | undefined
      revealInFocus?: null | undefined
      revealInHide?: null | undefined
    }
  | {
      // A URL opted out of autolinking by a trailing `<!-- {"noLink":true} -->`
      // magic comment (written by `removeLink`): the address is plain visible
      // text, and the comment is hidden syntax revealed in focus so it can be
      // edited in place.
      key: 'noLink'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide?: null | undefined
    }
  | {
      // Math hides the formula source (not just syntax) behind its preview,
      // so it also reveals in hide mode; otherwise it could not be edited in
      // place there.
      key: 'math'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide: true
    }
  | {
      // A preview unit reveals in no mode: its source hides behind the
      // preview, so revealing it would change nothing visible.
      key: 'wikilink' | 'image' | 'file'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus?: null | undefined
      revealInHide?: null | undefined
    }

export const MARK_NAMES = [
  'mdWikilink',
  'mdImage',
  'mdFile',
  'mdMath',
  'mdMark',
  'mdEm',
  'mdStrong',
  'mdCode',
  'mdLinkText',
  'mdLinkUri',
  'mdLinkTitle',
  'mdDel',
  'mdHighlight',
  'mdTag',
  'mdPack',
] as const

export type MarkName = (typeof MARK_NAMES)[number]

interface InlineAttrs {
  mdImage: MdImageAttrs
  mdLinkText: MdLinkTextAttrs
  mdFile: MdFileAttrs
  mdWikilink: MdWikilinkAttrs
  mdMath: MdMathAttrs
  mdPack: MdPackAttrs
}

export type InlineMark = {
  [Name in MarkName]: Name extends keyof InlineAttrs
    ? { name: Name; attrs: InlineAttrs[Name] }
    : { name: Name }
}[MarkName]
type Mark = InlineMark
export type MarkChunk = readonly [from: number, to: number, marks: readonly Mark[]]

function simpleMark<Name extends MarkName>(name: Name) {
  const mark = { name }
  return { create: () => mark }
}
function attributedMark<Name extends keyof InlineAttrs>(name: Name) {
  return { create: (attrs: InlineAttrs[Name]) => ({ name, attrs }) }
}
const builders = {
  mdWikilink: attributedMark('mdWikilink'),
  mdImage: attributedMark('mdImage'),
  mdFile: attributedMark('mdFile'),
  mdMath: attributedMark('mdMath'),
  mdMark: simpleMark('mdMark'),
  mdEm: simpleMark('mdEm'),
  mdStrong: simpleMark('mdStrong'),
  mdCode: simpleMark('mdCode'),
  mdLinkText: attributedMark('mdLinkText'),
  mdLinkUri: simpleMark('mdLinkUri'),
  mdLinkTitle: simpleMark('mdLinkTitle'),
  mdDel: simpleMark('mdDel'),
  mdHighlight: simpleMark('mdHighlight'),
  mdTag: simpleMark('mdTag'),
  mdPack: attributedMark('mdPack'),
}
type TypedMarkBuilders = typeof builders
const MARK_NAME_BY_TYPE_ID: ReadonlyMap<number, Exclude<MarkName, keyof InlineAttrs>> = new Map([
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

// The pack key of a generic wrapper unit, or undefined for a marker or child
// node (they reach the generic walker too).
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

export function parseInlineRuns(
  text: string,
  options?: InlineMarkOptions,
  context?: InlineMarkContext,
): MarkChunk[] {
  const marks = builders
  const elements = parseInline(text)
  const out: MarkChunk[] = []
  walk(elements, [], 0, text.length, text, marks, out, options, context)
  return out
}

function unquoteTitle(raw: string): string {
  return raw.slice(1, -1).replaceAll(/\\(.)/g, '$1')
}

function walk(
  nodes: readonly InlineElement[],
  parentMarks: readonly Mark[],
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
    // A previous child may have consumed this one (e.g. an image folding its
    // trailing magic comments), so anything fully behind `pos` is done.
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
  parentMarks: readonly Mark[],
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
  parentMarks: readonly Mark[],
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
  parentMarks: readonly Mark[],
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: InlineMarkOptions | undefined,
  context: InlineMarkContext | undefined,
): void {
  const packKey = getGenericPackKey(node.type)
  const packMark = packKey && marks.mdPack.create({ key: packKey, revealInFocus: true })
  const base = packMark ? [...parentMarks, packMark] : parentMarks
  const maybeMarkName = MARK_NAME_BY_TYPE_ID.get(node.type)
  const childMarks = maybeMarkName ? [...base, marks[maybeMarkName].create()] : base
  if (node.children.length === 0) {
    emit(out, node.from, node.to, childMarks)
  } else {
    walk(node.children, childMarks, node.from, node.to, text, marks, out, options, context)
  }
}

function walkAutolink(
  node: InlineElement,
  parentMarks: readonly Mark[],
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const urlNode = node.children.find((child) => child.type === LEZER_NODE_IDS.URL)
  const href = urlNode ? (getAutolinkHref(text.slice(urlNode.from, urlNode.to)) ?? '') : ''
  const base = [
    ...parentMarks,
    marks.mdPack.create({
      key: 'link-angle',
      data: { href },
      revealInFocus: true,
    }),
  ]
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
    emit(out, child.from, child.to, [...base, childMark])
    pos = child.to
  }
  if (pos < node.to) {
    emit(out, pos, node.to, base)
  }
}

function walkURL(
  node: InlineElement,
  parentMarks: readonly Mark[],
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const href = getAutolinkHref(text.slice(node.from, node.to))
  if (!href) {
    emit(out, node.from, node.to, [...parentMarks, marks.mdLinkUri.create()])
    return
  }
  emit(out, node.from, node.to, [
    ...parentMarks,
    marks.mdPack.create({
      key: 'link-bare',
      data: { href },
    }),
    marks.mdLinkText.create({ href } satisfies MdLinkTextAttrs),
  ])
}

function walkUnlinkedURL(
  node: InlineElement,
  trailing: FoldedMagicComments,
  parentMarks: readonly Mark[],
  marks: TypedMarkBuilders,
  out: MarkChunk[],
): void {
  const base = [...parentMarks, marks.mdPack.create({ key: 'noLink', revealInFocus: true })]
  emit(out, node.from, node.to, base)
  emit(out, node.to, trailing.to, [...base, marks.mdMark.create()])
}

function walkLink(
  node: InlineElement,
  parentMarks: readonly Mark[],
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
    emit(out, node.from, node.to, [...parentMarks, marks.mdPack.create({ key: 'file' }), fileMark])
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
  parentMarks: readonly Mark[],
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
  parentMarks: readonly Mark[],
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
  const pack = marks.mdPack.create({
    key: isReference ? 'link-reference' : 'link-inline',
    data: { href, title },
    revealInFocus: true,
  })
  const base = [...parentMarks, pack]

  let pos = node.from
  for (let index = 0; index < node.children.length; index++) {
    const child = node.children[index]
    // A previous child may have consumed this one (e.g. an image folding its
    // trailing magic comments), so anything fully behind `pos` is done.
    if (child.to <= pos) continue
    if (child.from > pos) {
      const gapMarks = inLabel(pos) ? [...base, linkTextMark] : [...base, marks.mdMark.create()]
      emit(out, pos, child.from, gapMarks)
    }
    const baseForChild = inLabel(child.from) ? [...base, linkTextMark] : base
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
      emit(out, child.from, child.to, [...baseForChild, marks.mdMark.create()])
      pos = child.to
      continue
    }
    // An autolink inside the label is plain label text: the outer link owns
    // the href, and the muted `mdLinkUri` styling belongs to the destination.
    if (child.type === LEZER_NODE_IDS.URL && inLabel(child.from)) {
      emit(out, child.from, child.to, baseForChild)
      pos = child.to
      continue
    }
    const maybeMarkName = MARK_NAME_BY_TYPE_ID.get(child.type)
    const childMarks = maybeMarkName
      ? [...baseForChild, marks[maybeMarkName].create()]
      : baseForChild
    if (child.children.length === 0) {
      emit(out, child.from, child.to, childMarks)
    } else {
      // A link label cannot contain another `[label](url)` link, but custom
      // atom syntax inside the label still uses the host resolvers.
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
  parentMarks: readonly Mark[],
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

  emit(out, node.from, to, [
    ...parentMarks,
    marks.mdPack.create({ key: 'image' }),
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
  ])
}

function walkMath(
  node: InlineElement,
  parentMarks: readonly Mark[],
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
  const base = [
    ...parentMarks,
    marks.mdPack.create({
      key: 'math',
      revealInFocus: true,
      revealInHide: true,
    }),
    marks.mdMath.create({ formula } satisfies MdMathAttrs),
  ]
  emit(out, node.from, markNodes[0].to, [...base, marks.mdMark.create()])
  emit(out, markNodes[0].to, markNodes[1].from, base)
  emit(out, markNodes[1].from, node.to, [...base, marks.mdMark.create()])
}

function walkWikilink(
  node: InlineElement,
  parentMarks: readonly Mark[],
  text: string,
  marks: TypedMarkBuilders,
  out: MarkChunk[],
  options: WikilinkOptions | undefined,
): void {
  const source = text.slice(node.from + 2, node.to - 2).trim()
  const resolution = options?.resolveWikilink?.({ target: source })

  emit(out, node.from, node.to, [
    ...parentMarks,
    marks.mdPack.create({ key: 'wikilink' }),
    marks.mdWikilink.create({
      target: resolution?.target ?? source,
      display: resolution?.display ?? '',
    }),
  ])
}

function walkWikiEmbed(
  node: InlineElement,
  parentMarks: readonly Mark[],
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
    emit(out, node.from, node.to, [
      ...parentMarks,
      marks.mdPack.create({ key: 'image' }),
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
    ])
    return
  }

  if (resolution.kind === 'file') {
    const href = resolution.href ?? embed.target
    const name = (resolution.name ?? embed.display) || wikiEmbedBasename(embed.target)
    emit(out, node.from, node.to, [
      ...parentMarks,
      marks.mdPack.create({ key: 'file' }),
      marks.mdFile.create({ href, name, title: resolution.title ?? '' }),
    ])
    return
  }

  const target = resolution.target ?? embed.target
  const display = resolution.display ?? embed.display
  emit(out, node.from, node.to, [
    ...parentMarks,
    marks.mdPack.create({ key: 'wikilink' }),
    marks.mdWikilink.create({ target, display }),
  ])
}

function emit(out: MarkChunk[], from: number, to: number, marks: readonly Mark[]): void {
  if (from >= to) {
    // Should not happen.
    return
  }

  const last = out.at(-1)
  if (
    last &&
    last[1] === from &&
    last[2].length === marks.length &&
    last[2].every((mark, index) => mark === marks[index])
  ) {
    out[out.length - 1] = [last[0], to, last[2]]
    return
  }
  out.push([from, to, marks])
}
