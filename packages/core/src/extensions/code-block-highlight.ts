import type { Parser } from '@lezer/common'
import { classHighlighter, highlightTree } from '@lezer/highlight'
import { noop } from '@ocavue/utils'
import type { Extension } from '@prosekit/core'
import { defineCodeBlockHighlight, type HighlightParser } from '@prosekit/extensions/code-block'
import { createParser } from 'prosemirror-highlight/lezer'

import { loadCodeBlockParser } from './code-block-parsers.ts'
import type { NodeName } from './node-names.ts'

// Per language attribute: the loaded Lezer parser, or `null` once we know the
// language is unsupported so we stop retrying it. Shared by the editor
// highlight plugin and the static `getCodeTokens` renderer, so both load each
// grammar once and tag tokens with the same `@lezer/highlight` classes.
const lezerParserCache = new Map<string, Parser | null>()

// Per language attribute: the prosemirror-highlight parser, derived from the
// cached Lezer parser, for the editor's decoration path.
const parserCache = new Map<string, HighlightParser>()

async function loadLezerParser(language: string): Promise<Parser | null> {
  const cached = lezerParserCache.get(language)
  if (cached !== undefined) return cached

  let lezerParser: Parser | null = null
  try {
    lezerParser = (await loadCodeBlockParser(language)) ?? null
  } catch (error) {
    console.error(`[meowdown] Failed to load language "${language}":`, error)
  }

  lezerParserCache.set(language, lezerParser)
  return lezerParser
}

function getParser(language: string, lezerParser: Parser): HighlightParser {
  const cached = parserCache.get(language)
  if (cached) return cached
  const parser = createParser({
    parse: (options) => lezerParser.parse(options.content),
    highlighter: classHighlighter,
  })
  parserCache.set(language, parser)
  return parser
}

const lazyParser: HighlightParser = (options) => {
  const language = options.language?.trim()
  if (!language) return []

  const lezerParser = lezerParserCache.get(language)
  if (lezerParser === null) return []
  if (lezerParser) return getParser(language, lezerParser)(options)

  // Not loaded yet: trigger the load and let the plugin re-run once it resolves.
  return loadLezerParser(language).then(noop)
}

/**
 * Adds syntax highlighting to `codeBlock` nodes, parsing each block with the
 * matching Lezer grammar (loaded on demand). Tokens are tagged with `@lezer/highlight`
 * `tok-*` classes; the default theme colors them per color scheme.
 */
export function defineCodeBlockSyntaxHighlight(): Extension {
  return defineCodeBlockHighlight({
    parser: lazyParser,
    nodeTypes: ['codeBlock' satisfies NodeName],
  })
}

/**
 * A highlighted span of code: `[from, to)` carries the `@lezer/highlight` classes.
 */
export type CodeToken = readonly [from: number, to: number, classes: string]

function tokenize(code: string, lezerParser: Parser): CodeToken[] {
  const tree = lezerParser.parse(code)
  const tokens: CodeToken[] = []
  highlightTree(tree, classHighlighter, (from, to, classes) => {
    tokens.push([from, to, classes])
  })
  return tokens
}

/**
 * Highlight `code` in `language` into `tok-*` token spans, the same classes the
 * editor's decorations use. Returns synchronously when the grammar is already
 * loaded (the common path, no render flash), and a `Promise` only when a grammar
 * must load on demand. Returns `[]` for an empty or unsupported language.
 */
export function getCodeTokens(code: string, language: string): CodeToken[] | Promise<CodeToken[]> {
  const trimmed = language.trim()
  if (!trimmed) return []

  const lezerParser = lezerParserCache.get(trimmed)
  if (lezerParser === null) return []
  if (lezerParser) return tokenize(code, lezerParser)

  return loadLezerParser(trimmed).then((loaded) => (loaded ? tokenize(code, loaded) : []))
}
