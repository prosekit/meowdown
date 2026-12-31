import type { Plot } from 'wordgard/doc'

import type { PositionRange } from '../utils/range.ts'

export interface SearchQueryOptions {
  /**
   * The search string (or regular expression).
   */
  search: string

  /**
   * The replace text.
   */
  replace?: string

  /**
   * Indicates whether the search is case-sensitive
   *
   * @default false
   */
  caseSensitive?: boolean

  /**
   * By default, string search will replace `\n`, `\r`, and `\t` in the query
   * with newline, return, and tab characters. When this is set to true, that
   * behavior is disabled.
   *
   * @default false
   */
  literal?: boolean

  /**
   * When true, the search string is interpreted as a regular expression.
   *
   * @default false
   */
  regexp?: boolean

  /**
   * Enable whole-word matching.
   *
   * @default false
   */
  wholeWord?: boolean
}

export interface SearchMatch extends PositionRange {
  /**
   * The text of the match, then the text of each regular expression group.
   */
  readonly groups: ReadonlyArray<string | undefined>
}

type TextMatcher = (text: string) => SearchMatch[]

function unescapeText(text: string): string {
  return text.replaceAll(/\\([nrt\\])/g, (_match, character: string) => {
    if (character === 'n') return '\n'
    if (character === 'r') return '\r'
    return character === 't' ? '\t' : '\\'
  })
}

function createRegExp(source: string, flags: string): RegExp | undefined {
  try {
    return new RegExp(source, flags)
  } catch {
    return undefined
  }
}

function isInsideWord(text: string, offset: number): boolean {
  return /\p{L}$/u.test(text.slice(0, offset)) && /^\p{L}/u.test(text.slice(offset))
}

function createStringMatcher(search: string, caseSensitive: boolean): TextMatcher {
  const needle = caseSensitive ? search : search.toLowerCase()
  return (text) => {
    const content = caseSensitive ? text : text.toLowerCase()
    const matches: SearchMatch[] = []
    let from = content.indexOf(needle)
    while (from >= 0) {
      const to = from + needle.length
      matches.push({ from, to, groups: [text.slice(from, to)] })
      from = content.indexOf(needle, to)
    }
    return matches
  }
}

function createRegExpMatcher(expression: RegExp): TextMatcher {
  return (text) => {
    return Array.from(text.matchAll(expression), (match) => {
      return { from: match.index, to: match.index + match[0].length, groups: [...match] }
    })
  }
}

export class SearchQuery {
  readonly #options: SearchQueryOptions
  readonly #findInText: TextMatcher | undefined

  constructor(options: SearchQueryOptions) {
    this.#options = options
    const { search, caseSensitive = false, literal = false, regexp = false } = options
    if (!search) return
    if (regexp) {
      const expression = createRegExp(search, caseSensitive ? 'gu' : 'giu')
      this.#findInText = expression && createRegExpMatcher(expression)
    } else {
      this.#findInText = createStringMatcher(literal ? search : unescapeText(search), caseSensitive)
    }
  }

  /**
   * Whether the query is non-empty and, for a regular expression, valid.
   */
  get valid(): boolean {
    return this.#findInText != null
  }

  eq(other: SearchQuery): boolean {
    const left = this.#options
    const right = other.#options
    return (
      left.search === right.search &&
      (left.replace ?? '') === (right.replace ?? '') &&
      !!left.caseSensitive === !!right.caseSensitive &&
      !!left.literal === !!right.literal &&
      !!left.regexp === !!right.regexp &&
      !!left.wholeWord === !!right.wholeWord
    )
  }

  /**
   * Find every match in document order. A match never crosses a textblock.
   */
  findAll(doc: Plot.Doc): SearchMatch[] {
    const findInText = this.#findInText
    if (!findInText) return []
    const matches: SearchMatch[] = []
    doc.iterate((node, position) => {
      if (!node.isPlot) return false
      if (!node.isTextblock) return true
      const text = node.textContent()
      const start = position + 1
      for (const { from, to, groups } of findInText(text)) {
        if (this.#options.wholeWord && (isInsideWord(text, from) || isInsideWord(text, to))) {
          continue
        }
        matches.push({ from: from + start, to: to + start, groups })
      }
      return false
    })
    return matches
  }

  /**
   * The text that replaces `match`. `$&` stands for the match, `$1` to `$9`
   * for a group, and `$$` for a dollar sign.
   */
  getReplacement(match: SearchMatch): string {
    const { replace = '', literal } = this.#options
    const template = literal ? replace : unescapeText(replace)
    return template.replaceAll(/\$([$&\d])/g, (_match, key: string) => {
      if (key === '$') return '$'
      return match.groups[key === '&' ? 0 : Number(key)] ?? ''
    })
  }
}
