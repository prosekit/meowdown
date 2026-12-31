import { Node } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

import { isTextLeaf, MdLinkText, MdPack, type MdPackAttrs } from '../schema/index.ts'
import type { PositionRange } from '../utils/range.ts'

import { isMarkOfType, type MarkName } from './mark-names.ts'

interface LinkUnitBase {
  state: GardState

  /**
   * Whole inline link, reference link, or autolink range.
   */
  unit: PositionRange

  /**
   * The visible text of the link: the `[ ]` interior for a full link, the URL
   * between `< >` for an angle autolink, the whole unit for a bare autolink.
   */
  text: PositionRange

  /**
   * The link URL. Could be an empty string.
   */
  href: string

  /**
   * The link title, unquoted. Could be an empty string.
   */
  title: string
}

export type LinkUnit =
  | (LinkUnitBase & {
      form: 'inline'
      label: PositionRange
      dest: PositionRange
    })
  | (LinkUnitBase & {
      form: 'reference' | 'angle' | 'bare'
      label?: undefined
      dest?: undefined
    })

type LinkPackAttrs = Extract<MdPackAttrs, { key: `link-${string}` }>

function isLinkPackAttrs(entry: MdPackAttrs): entry is LinkPackAttrs {
  return entry.key.startsWith('link-')
}

function sameLinkPack(a: LinkPackAttrs, b: MdPackAttrs): boolean {
  if (a.key !== b.key || (a.slot ?? 0) !== (b.slot ?? 0)) return false
  if (!isLinkPackAttrs(b)) return false
  if (a.data.href !== b.data.href) return false
  const titleA = 'title' in a.data ? a.data.title : ''
  const titleB = 'title' in b.data ? b.data.title : ''
  return titleA === titleB
}

function leafHasLinkPack(node: Node, target: LinkPackAttrs): boolean {
  if (!isTextLeaf(node)) return false
  const pack = MdPack.isInSet(node.marks)
  return pack != null && pack.value.some((entry) => sameLinkPack(target, entry))
}

function findLinkPackRange(
  state: GardState,
  pos: number,
): { from: number; to: number; attrs: LinkPackAttrs } | undefined {
  if (pos < 0 || pos > state.doc.length) return undefined
  const $pos = state.doc.resolve(pos)
  const parent = $pos.parent
  if (!parent.node.isTextblock || parent.type.hasRole(Node.Role.Code)) return undefined

  const content = parent.content
  let idx = $pos.index
  let inText = $pos.inText

  // Find the leaf touching `pos`, preferring the right side (or inside text),
  // falling back to the leaf immediately before `pos`.
  let matchedIdx = -1
  let matchedAttrs: LinkPackAttrs | undefined

  const checkLeaf = (index: number): LinkPackAttrs | undefined => {
    const child = content[index]
    if (!child || !isTextLeaf(child)) return undefined
    const pack = MdPack.isInSet(child.marks)
    if (!pack) return undefined
    for (let i = pack.value.length - 1; i >= 0; i--) {
      const entry = pack.value[i]
      if (isLinkPackAttrs(entry)) return entry
    }
    return undefined
  }

  if (inText > 0 && idx < content.length) {
    matchedAttrs = checkLeaf(idx)
    if (matchedAttrs) matchedIdx = idx
  } else {
    if (idx < content.length) {
      matchedAttrs = checkLeaf(idx)
      if (matchedAttrs) matchedIdx = idx
    }
    if (!matchedAttrs && idx > 0) {
      matchedAttrs = checkLeaf(idx - 1)
      if (matchedAttrs) matchedIdx = idx - 1
    }
  }

  if (matchedIdx < 0 || !matchedAttrs) return undefined

  let startIdx = matchedIdx
  while (startIdx > 0 && leafHasLinkPack(content[startIdx - 1], matchedAttrs)) {
    startIdx--
  }
  let endIdx = matchedIdx
  while (endIdx + 1 < content.length && leafHasLinkPack(content[endIdx + 1], matchedAttrs)) {
    endIdx++
  }

  let offset = parent.start
  let from = offset
  let to = offset
  for (let i = 0; i <= endIdx; i++) {
    if (i === startIdx) from = offset
    offset += content[i].length
    if (i === endIdx) to = offset
  }
  return { from, to, attrs: matchedAttrs }
}

/**
 * The last text run carrying `markName` inside `range`.
 */
function lastMarkRunIn(
  state: GardState,
  range: PositionRange,
  markName: MarkName,
): PositionRange | undefined {
  let found: PositionRange | undefined
  state.doc.iterate(range.from, range.to, (node, nodePos) => {
    if (isTextLeaf(node) && node.marks.some((mark) => isMarkOfType(mark, markName))) {
      found = {
        from: Math.max(nodePos, range.from),
        to: Math.min(nodePos + node.length, range.to),
      }
    }
  })
  return found
}

function findLinkTextRangeIn(state: GardState, range: PositionRange): PositionRange | undefined {
  let from: number | undefined
  let to: number | undefined
  state.doc.iterate(range.from, range.to, (node, nodePos) => {
    if (isTextLeaf(node) && MdLinkText.isInSet(node.marks)) {
      const start = Math.max(nodePos, range.from)
      const end = Math.min(nodePos + node.length, range.to)
      if (from == null) from = start
      to = end
    }
  })
  return from != null && to != null ? { from, to } : undefined
}

/**
 * The link covering `pos`, with its sub-ranges (`label`, `dest`) and parsed
 * `href`/`title`.
 */
export function getLinkUnitAt(state: GardState, pos: number): LinkUnit | undefined {
  const unit = findLinkPackRange(state, pos)
  if (!unit) return

  const { attrs } = unit
  const unitRange = { from: unit.from, to: unit.to }

  switch (attrs.key) {
    case 'link-bare':
      return {
        state,
        form: 'bare',
        unit: unitRange,
        text: unitRange,
        href: attrs.data.href,
        title: '',
      }

    case 'link-angle': {
      const text = { from: unit.from + 1, to: unit.to - 1 }
      return { state, form: 'angle', unit: unitRange, text, href: attrs.data.href, title: '' }
    }

    case 'link-reference': {
      const linkText = findLinkTextRangeIn(state, unitRange)
      const text = linkText == null ? unitRange : { from: linkText.from + 1, to: linkText.to }
      return {
        state,
        form: 'reference',
        unit: unitRange,
        text,
        href: attrs.data.href,
        title: attrs.data.title,
      }
    }

    case 'link-inline': {
      const uri = lastMarkRunIn(state, unitRange, 'mdLinkUri')
      const closeBracket = uri ? uri.from - 2 : unit.to - 3
      const destFrom = uri ? uri.from : unit.to - 1

      const label = { from: unit.from + 1, to: closeBracket }
      return {
        state,
        form: 'inline',
        unit: unitRange,
        text: label,
        label,
        dest: { from: destFrom, to: unit.to - 1 },
        href: attrs.data.href,
        title: attrs.data.title,
      }
    }
  }
}
