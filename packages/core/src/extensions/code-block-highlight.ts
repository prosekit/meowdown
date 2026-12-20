import type { RegisteredHighlighter, Theme, ThemedToken } from '@pierre/highlights/core'
import type { Extension } from '@prosekit/core'
import { defineCodeBlockHighlight, type HighlightParser } from '@prosekit/extensions/code-block'
import { createParser } from 'prosemirror-highlight/pierre-highlights'

import { resolveCodeBlockLanguage } from './code-block-languages.ts'
import type { NodeName } from './node-names.ts'

/**
 * Maps syntax scopes to the `--meowdown-code-*` variables in `style.css`. A
 * scope without an entry uses its parent scope (`keyword.import` uses
 * `keyword`), then `foreground`.
 */
const theme: Theme = {
  name: 'meowdown',
  appearance: 'light',
  cssVariables: { prefix: '--meowdown-code-' },
  style: {
    foreground: 'foreground',
    background: 'bg',
    syntax: {
      attribute: 'constant',
      boolean: 'constant',
      comment: { color: 'comment', font_style: 'italic' },
      constant: 'constant',
      constructor: 'type',
      'diff.minus': 'deleted',
      'diff.plus': 'inserted',
      emphasis: { font_style: 'italic' },
      'emphasis.strong': { font_weight: 600 },
      enum: 'type',
      function: 'function',
      keyword: 'keyword',
      link_uri: 'string',
      namespace: 'type',
      number: 'constant',
      preproc: 'keyword',
      selector: 'tag',
      string: 'string',
      tag: 'tag',
      title: { color: 'heading', font_weight: 600 },
      type: 'type',
    },
  },
}

// `undefined` until the first load settles, `null` when it failed. Shared by
// the editor highlight plugin and the static `getCodeTokens` renderer.
let highlighter: RegisteredHighlighter | null | undefined
let highlighterParser: HighlightParser | undefined
let loading: Promise<void> | undefined

async function loadHighlighter(): Promise<void> {
  try {
    const [{ createHighlighter }, { langs }] = await Promise.all([
      import('@pierre/highlights/core'),
      import('@pierre/highlights/langs'),
    ])
    highlighter = await createHighlighter({ langs, themes: [theme] })
    highlighterParser = createParser(highlighter, { theme })
  } catch (error) {
    console.error('[meowdown] Failed to load the syntax highlighter:', error)
    highlighter = null
  }
}

function ensureHighlighter(): Promise<void> {
  loading ??= loadHighlighter()
  return loading
}

const lazyParser: HighlightParser = (options) => {
  const language = resolveCodeBlockLanguage(options.language ?? '')
  if (!language || highlighter === null) return []

  // Not loaded yet: trigger the load and let the plugin re-run once it resolves.
  if (!highlighter || !highlighterParser) return ensureHighlighter()

  if (!highlighter.getLoadedLanguages().includes(language)) return []
  return highlighterParser({ ...options, language })
}

/**
 * Adds syntax highlighting to `codeBlock` nodes with `@pierre/highlights`,
 * loaded on demand. Token colors are the `--meowdown-code-*` CSS variables.
 *
 * The lexers are WebAssembly. A page with a Content Security Policy needs
 * `'wasm-unsafe-eval'` in `script-src`; without it, code stays plain.
 */
export function defineCodeBlockSyntaxHighlight(): Extension {
  return defineCodeBlockHighlight({
    parser: lazyParser,
    nodeTypes: ['codeBlock' satisfies NodeName],
  })
}

/**
 * The inline style of a code token. The keys match the DOM and React `style`
 * properties.
 */
export interface CodeTokenStyle {
  color?: string
  fontStyle?: 'italic'
  fontWeight?: 'bold'
  textDecoration?: 'line-through'
}

/**
 * A highlighted span of code: `[from, to)` carries the inline style.
 */
export type CodeToken = readonly [from: number, to: number, style: CodeTokenStyle]

function getTokenStyle({ color, fontStyle = 0 }: ThemedToken): CodeTokenStyle {
  const style: CodeTokenStyle = {}
  if (color) style.color = color
  if (fontStyle & 1) style.fontStyle = 'italic'
  if (fontStyle & 2) style.fontWeight = 'bold'
  if (fontStyle & 8) style.textDecoration = 'line-through'
  return style
}

function tokenize(code: string, language: string): CodeToken[] {
  if (!highlighter?.getLoadedLanguages().includes(language)) return []
  const { tokens } = highlighter.codeToTokens(code, { lang: language, theme })
  return tokens
    .flat()
    .map((token) => [token.offset, token.offset + token.content.length, getTokenStyle(token)])
}

/**
 * Highlight `code` in `language` into styled token spans, with the same colors
 * as the editor's decorations. Returns synchronously when the highlighter is
 * already loaded (the common path, no render flash), and a `Promise` only when
 * it must load on demand. Returns `[]` for an empty or unsupported language.
 */
export function getCodeTokens(code: string, language: string): CodeToken[] | Promise<CodeToken[]> {
  const resolved = resolveCodeBlockLanguage(language)
  if (!resolved || highlighter === null) return []
  if (highlighter) return tokenize(code, resolved)
  return ensureHighlighter().then(() => tokenize(code, resolved))
}
