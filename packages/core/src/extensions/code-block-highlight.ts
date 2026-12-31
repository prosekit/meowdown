import type { Plot } from 'wordgard/doc'
import { Decoration, decoratePlots, Wordgard } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import type { ThemedToken } from '../import-chunks/pierre-highlights-chunk.ts'

import { resolveCodeBlockLanguage } from './code-block-languages.ts'
import { getCodeBlockAttrs } from './code-block-tag.ts'
import { CodeBlock } from './schema.ts'

interface CodeHighlighter {
  languages: ReadonlySet<string>
  tokenize: (code: string, language: string) => ThemedToken[]
}

// `undefined` until the first load settles, `null` when it failed. Shared by
// the editor highlight plugin and the static `getCodeTokens` renderer.
let highlighter: CodeHighlighter | null | undefined
let loading: Promise<void> | undefined

const loadListeners = new Set<VoidFunction>()

async function createCodeHighlighter(): Promise<CodeHighlighter> {
  const { createHighlighter, langs, light, dark } =
    await import('../import-chunks/pierre-highlights-chunk.ts')
  const themes = { light, dark }
  const options = { themes, defaultColor: 'light-dark()' }
  const registered = await createHighlighter({ langs, themes: [light, dark] })
  return {
    languages: new Set(registered.getLoadedLanguages()),
    tokenize: (code, language) => {
      return registered.codeToTokens(code, { ...options, lang: language }).tokens.flat()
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
  for (const listener of loadListeners) listener()
}

function ensureHighlighter(): Promise<void> {
  loading ??= loadHighlighter()
  return loading
}

interface DecoratedRange {
  readonly from: number
  readonly to: number
  readonly decoration: Decoration.Range
}

const emptyRanges: readonly DecoratedRange[] = []

const rangeCache = new WeakMap<Plot, readonly DecoratedRange[]>()
const decorationCache = new Map<string, Decoration.Range>()

function getTokenDecoration(token: ThemedToken): Decoration.Range {
  const style = Object.entries(token.htmlStyle ?? {})
    .map(([key, value]) => `${key}:${value}`)
    .join(';')
  let decoration = decorationCache.get(style)
  if (!decoration) {
    decoration = Decoration.Range.wrapper('span', {
      attributes: { class: 'pierre-highlights', style },
      scope: 'all',
    })
    decorationCache.set(style, decoration)
  }
  return decoration
}

function highlightCodeBlock(codeBlock: Plot): readonly DecoratedRange[] {
  const language = resolveCodeBlockLanguage(getCodeBlockAttrs(codeBlock)?.language ?? '')
  if (!language || highlighter === null || codeBlock.contentLength === 0) return emptyRanges

  // Not loaded yet: trigger the load. `refreshPlugin` decorates again after it.
  if (!highlighter) {
    void ensureHighlighter()
    return emptyRanges
  }

  if (!highlighter.languages.has(language)) return emptyRanges
  const cached = rangeCache.get(codeBlock)
  if (cached) return cached
  let ranges = emptyRanges
  try {
    ranges = highlighter
      .tokenize(codeBlock.textContent(), language)
      .filter((token) => token.content.length > 0)
      .map((token) => ({
        from: token.offset,
        to: token.offset + token.content.length,
        decoration: getTokenDecoration(token),
      }))
  } catch (error) {
    console.error('[meowdown] Failed to highlight a code block:', error)
  }
  rangeCache.set(codeBlock, ranges)
  return ranges
}

const refreshEffect = /* @__PURE__ */ Transaction.Effect.define<null>()

function hasRefreshEffect(transaction: Transaction): boolean {
  return transaction.effects.some((effect) => effect.is(refreshEffect))
}

/**
 * Whether the decorations were built after the highlighter load settled.
 */
const settledField: GardState.Field<boolean> = /* @__PURE__ */ GardState.Field.define({
  name: 'meowdown-code-block-highlight-settled',
  create: () => highlighter !== undefined,
  update: (value, transaction) => value || hasRefreshEffect(transaction),
})

const refreshPlugin = /* @__PURE__ */ Wordgard.Plugin.define((view) => {
  let removed = false
  const refresh = (): void => {
    if (removed || view.state.field(settledField, false) !== false) return
    view.dispatch({
      effects: refreshEffect.of(null),
      annotations: Transaction.addToHistory.of(false),
    })
  }
  if (highlighter === undefined) {
    loadListeners.add(refresh)
  } else {
    // A view cannot dispatch while it creates its plugins.
    queueMicrotask(refresh)
  }
  return {
    remove: () => {
      removed = true
      loadListeners.delete(refresh)
    },
  }
})

export function defineCodeBlockSyntaxHighlight(): GardState.Extension {
  return [
    settledField,
    decoratePlots({
      type: CodeBlock,
      ranges: (codeBlock, add) => {
        for (const { from, to, decoration } of highlightCodeBlock(codeBlock)) {
          add(decoration, from, to)
        }
      },
      refresh: hasRefreshEffect,
    }),
    refreshPlugin.extension,
  ]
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
  if (!highlighter?.languages.has(language)) return []
  return highlighter
    .tokenize(code, language)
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
