import { Mark, type Schema } from 'wordgard/doc'

import {
  FILE_MARK_CLASS,
  IMAGE_MARK_CLASS,
  LINK_TEXT_MARK_CLASS,
  LINK_TITLE_MARK_CLASS,
  LINK_URI_MARK_CLASS,
  MATH_MARK_CLASS,
  PACK_MARK_CLASS,
  SYNTAX_MARK_CLASS,
  TAG_MARK_CLASS,
  WIKILINK_MARK_CLASS,
} from '../class-names.ts'
import { NON_PROSE_ATTRS } from '../utils/non-prose-attrs.ts'

export interface MdImageAttrs {
  src: string
  alt: string
  title: string
  width: number | null
  height: number | null
  snapshot: object | null
  syntax: 'wikiEmbed' | null
  wikiTarget: string | null
}

export interface MdLinkTextAttrs {
  href: string
}

export interface MdWikilinkAttrs {
  target: string
  display: string
}

export interface MdFileAttrs {
  href: string
  name: string
  title: string
}

export interface MdMathAttrs {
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
      key: 'link-bare'
      data: { href: string }
      slot?: 1 | null | undefined
      revealInFocus?: null | undefined
      revealInHide?: null | undefined
    }
  | {
      key: 'noLink'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide?: null | undefined
    }
  | {
      key: 'math'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus: true
      revealInHide: true
    }
  | {
      key: 'wikilink' | 'image' | 'file'
      data?: null | undefined
      slot?: 1 | null | undefined
      revealInFocus?: null | undefined
      revealInHide?: null | undefined
    }

function comparePackAttrs(a: MdPackAttrs, b: MdPackAttrs): number {
  if (a.key !== b.key) return a.key < b.key ? -1 : 1
  const slotA = a.slot ?? 0
  const slotB = b.slot ?? 0
  if (slotA !== slotB) return slotA - slotB
  const hrefA = 'data' in a && a.data ? a.data.href : ''
  const hrefB = 'data' in b && b.data ? b.data.href : ''
  if (hrefA !== hrefB) return hrefA < hrefB ? -1 : 1
  const titleA = 'data' in a && a.data && 'title' in a.data ? a.data.title : ''
  const titleB = 'data' in b && b.data && 'title' in b.data ? b.data.title : ''
  if (titleA !== titleB) return titleA < titleB ? -1 : 1
  return 0
}

// Lower rank = outermost DOM wrapper.
// Order matches meowdown's ProseMirror mark hierarchy:
// mdPack (outermost) -> mdMath/mdFile/mdImage/mdWikilink -> mdTag..mdEm -> mdMark (innermost)
export const MdPack = Mark.Type.define<readonly MdPackAttrs[]>('mdPack', {
  rank: 10,
  inclusive: false,
  set: { compare: comparePackAttrs },
  shape: {
    element: 'span',
    attributes: (packs) => ({
      class: PACK_MARK_CLASS,
      'data-key': packs[0]?.key ?? '',
    }),
  },
})

export const MdMath = Mark.Type.define<MdMathAttrs>('mdMath', {
  rank: 20,
  inclusive: false,
  shape: { element: 'span', attributes: { class: MATH_MARK_CLASS } },
})

export const MdFile = Mark.Type.define<MdFileAttrs>('mdFile', {
  rank: 22,
  inclusive: false,
  shape: { element: 'span', attributes: { class: FILE_MARK_CLASS } },
})

export const MdImage = Mark.Type.define<MdImageAttrs>('mdImage', {
  rank: 24,
  inclusive: false,
  shape: { element: 'span', attributes: { class: IMAGE_MARK_CLASS } },
})

export const MdWikilink = Mark.Type.define<MdWikilinkAttrs>('mdWikilink', {
  rank: 26,
  inclusive: false,
  shape: { element: 'span', attributes: { class: WIKILINK_MARK_CLASS } },
})

export const MdTag = Mark.define('mdTag', {
  rank: 35,
  shape: { element: 'span', attributes: { class: TAG_MARK_CLASS } },
})

export const MdHighlight = Mark.define('mdHighlight', {
  rank: 40,
  shape: { element: 'mark' },
})

export const MdDel = Mark.define('mdDel', {
  rank: 42,
  shape: { element: 'del' },
})

export const MdLinkTitle = Mark.define('mdLinkTitle', {
  rank: 44,
  inclusive: false,
  shape: { element: 'span', attributes: { class: LINK_TITLE_MARK_CLASS } },
})

export const MdLinkUri = Mark.define('mdLinkUri', {
  rank: 46,
  inclusive: false,
  shape: { element: 'span', attributes: { class: LINK_URI_MARK_CLASS, ...NON_PROSE_ATTRS } },
})

export const MdLinkText = Mark.Type.define<MdLinkTextAttrs>('mdLinkText', {
  rank: 48,
  inclusive: false,
  shape: {
    element: 'a',
    attributes: (attrs) => ({ class: LINK_TEXT_MARK_CLASS, href: attrs.href }),
  },
})

export const MdCode = Mark.define('mdCode', {
  rank: 52,
  shape: { element: 'code', attributes: { ...NON_PROSE_ATTRS } },
})

export const MdStrong = Mark.define('mdStrong', {
  rank: 54,
  shape: { element: 'strong' },
})

export const MdEm = Mark.define('mdEm', {
  rank: 56,
  shape: { element: 'em' },
})

export const MdMark = Mark.define('mdMark', {
  rank: 80,
  inclusive: false,
  shape: { element: 'span', attributes: { class: SYNTAX_MARK_CLASS } },
})

export const MEOWDOWN_MARK_ELEMENTS: readonly Schema.Element[] = [
  MdPack,
  MdMath,
  MdFile,
  MdImage,
  MdWikilink,
  MdTag,
  MdHighlight,
  MdDel,
  MdLinkTitle,
  MdLinkUri,
  MdLinkText,
  MdCode,
  MdStrong,
  MdEm,
  MdMark,
]
