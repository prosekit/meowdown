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

import type { InlineMark } from './inline-mark.ts'

/**
 * Attributes of the `mdImage` mark, derived from either `![alt](src "title")`
 * (plus an optional trailing size comment) or a resolved wiki image embed.
 */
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

/**
 * Syntax characters: `*`, `_`, `` ` ``, `[`, `]`, `(`, `)`, `~`
 */

export interface MdLinkTextAttrs {
  href: string
}

/**
 * Covers the whole `#tag`, `#` included: the `#` is tag content, not
 * removable syntax, so it never carries `mdMark`.
 */

/**
 * Covers the whole `[[...]]` source.
 */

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

/**
 * Attributes of the `mdFile` mark: a whole `[label](url)` link that the host's
 * `resolveFileLink` claimed as a file attachment, rendered as a file pill.
 */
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

/**
 * Attributes of the `mdMath` mark: a whole `$formula$` / `$$formula$$` inline
 * math expression, rendered by `MathMarkView`.
 */
export interface MdMathAttrs {
  /**
   * The TeX source between the dollar delimiters.
   */
  formula: string
}

/**
 * Covers the whole `$formula$` source, dollars included.
 */

/**
 * Content-derived identity of one inline syntax unit.
 *
 * - `key`: the unit's kind. It keeps adjacent same-kind units apart and stays
 *   stable when unrelated text in the block is edited, so editing one unit
 *   never re-marks the others.
 * - `data`: the unit's parsed data, read off the mark instead of
 *   re-parsing the text.
 * - `slot`: `1` when the pack would otherwise equal the pack of the unit
 *   ending exactly where this one starts; equal packs would merge the two
 *   units into one mark run and one mark view.
 * - `revealInFocus`/`revealInHide`: the mark modes in which the unit's
 *   source reveals around the caret.
 */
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

/**
 * Wraps a whole inline unit. For a revealable unit (emphasis, strong, code,
 * strikethrough, inline and angle link, math) focus mode reveals the unit
 * with one range lookup instead of stitching its punctuation back together;
 * a unit that never reveals (wikilink, image, file, bare autolink) carries
 * it as unit identity. `excludes: ''` lets nested units carry two of these
 * marks at once.
 */

/**
 * The element that renders one inline mark over its range.
 */
export interface MarkWrapper {
  tagName: string
  attributes?: Record<string, string> | undefined
  /**
   * Nesting order. A lower rank wraps a higher rank.
   */
  rank: number
}

const SPAN_CLASS_BY_MARK = {
  mdMark: SYNTAX_MARK_CLASS,
  mdLinkTitle: LINK_TITLE_MARK_CLASS,
  mdTag: TAG_MARK_CLASS,
  mdWikilink: WIKILINK_MARK_CLASS,
  mdImage: IMAGE_MARK_CLASS,
  mdFile: FILE_MARK_CLASS,
  mdMath: MATH_MARK_CLASS,
} as const

/**
 * Get the element for `mark`. `depth` is the count of `mdPack` marks before it
 * in the same chunk, so that an outer unit wraps an inner unit.
 */
export function getMarkWrapper(mark: InlineMark, depth: number): MarkWrapper {
  const name = mark.type.name
  switch (name) {
    case 'mdPack':
      return {
        tagName: 'span',
        attributes: { class: PACK_MARK_CLASS, 'data-key': (mark.attrs as MdPackAttrs).key },
        rank: 10 + Math.min(depth, 30),
      }
    case 'mdWikilink':
    case 'mdImage':
    case 'mdFile':
    case 'mdMath':
      return { tagName: 'span', attributes: { class: SPAN_CLASS_BY_MARK[name] }, rank: 50 }
    case 'mdLinkText':
      return {
        tagName: 'a',
        attributes: {
          class: LINK_TEXT_MARK_CLASS,
          href: (mark.attrs as { href: string }).href,
        },
        rank: 64,
      }
    case 'mdEm':
      return { tagName: 'em', rank: 67 }
    case 'mdStrong':
      return { tagName: 'strong', rank: 66 }
    case 'mdDel':
      return { tagName: 'del', rank: 61 }
    case 'mdHighlight':
      return { tagName: 'mark', rank: 60 }
    case 'mdCode':
      return { tagName: 'code', attributes: { ...NON_PROSE_ATTRS }, rank: 65 }
    case 'mdLinkUri':
      return {
        tagName: 'span',
        attributes: { class: LINK_URI_MARK_CLASS, ...NON_PROSE_ATTRS },
        rank: 63,
      }
    case 'mdTag':
      return { tagName: 'span', attributes: { class: SPAN_CLASS_BY_MARK[name] }, rank: 59 }
    case 'mdLinkTitle':
      return { tagName: 'span', attributes: { class: SPAN_CLASS_BY_MARK[name] }, rank: 62 }
    case 'mdMark':
      return { tagName: 'span', attributes: { class: SPAN_CLASS_BY_MARK[name] }, rank: 68 }
  }
}
