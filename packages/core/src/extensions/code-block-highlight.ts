import type { ThemedToken } from '@pierre/highlights/core'
import type { Extension } from '@prosekit/core'
import { defineCodeBlockHighlight, type HighlightParser } from '@prosekit/extensions/code-block'
import { createParser } from 'prosemirror-highlight/pierre-highlights'

import { resolveCodeBlockLanguage } from './code-block-languages.ts'
import type { NodeName } from './node-names.ts'

interface CodeHighlighter {
  languages: ReadonlySet<string>
  parser: HighlightParser
  tokenize: (code: string, language: string) => CodeToken[]
}

// `undefined` until the first load settles, `null` when it failed. Shared by
// the editor highlight plugin and the static `getCodeTokens` renderer.
let highlighter: CodeHighlighter | null | undefined
let loading: Promise<void> | undefined

async function createCodeHighlighter(): Promise<CodeHighlighter> {
  const [{ createHighlighter }, { langs }, { default: light }, { default: dark }] =
    await Promise.all([
      import('@pierre/highlights/core'),
      import('@pierre/highlights/langs'),
      import('@pierre/highlights/themes/ayu-light'),
      import('@pierre/highlights/themes/one-dark-pro'),
    ])
  const themes = { light, dark }
  const options = { themes, defaultColor: 'light-dark()' }
  const registered = await createHighlighter({ langs, themes: [light, dark] })
  return {
    languages: new Set(registered.getLoadedLanguages()),
    parser: createParser(registered, options),
    tokenize: (code, language) => {
      const { tokens } = registered.codeToTokens(code, { ...options, lang: language })
      return tokens
        .flat()
        .map((token) => [token.offset, token.offset + token.content.length, getTokenStyle(token)])
    },
  }
}

async function loadHighlighter(): Promise<void> {
  try {
    highlighter = await createCodeHighlighter()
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
  if (!highlighter) return ensureHighlighter()

  if (!highlighter.languages.has(language)) return []
  return highlighter.parser({ ...options, language })
}

/**
 * Adds syntax highlighting to `codeBlock` nodes with `@pierre/highlights`,
 * loaded on demand. Token colors follow the page's `color-scheme`.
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
  color?: string | undefined
  fontStyle?: string | undefined
  fontWeight?: string | undefined
  textDecoration?: string | undefined
}

/**
 * A highlighted span of code: `[from, to)` carries the inline style.
 */
export type CodeToken = readonly [from: number, to: number, style: CodeTokenStyle]

function getTokenStyle({ htmlStyle = {} }: ThemedToken): CodeTokenStyle {
  return {
    color: htmlStyle['color'],
    fontStyle: htmlStyle['font-style'],
    fontWeight: htmlStyle['font-weight'],
    textDecoration: htmlStyle['text-decoration'],
  }
}

function tokenize(code: string, language: string): CodeToken[] {
  return highlighter?.languages.has(language) ? highlighter.tokenize(code, language) : []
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
