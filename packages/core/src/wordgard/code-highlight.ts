import { Decoration, Wordgard, decoratePlots } from 'wordgard/editor'
import { Transaction } from 'wordgard/state'
import { CodeBlock, CodeBlockLanguage } from 'wordgard/types'

import { resolveCodeBlockLanguage } from '../extensions/code-block-languages.ts'
import type { ThemedToken } from '../import-chunks/pierre-highlights-chunk.ts'

interface CodeHighlighter {
  languages: ReadonlySet<string>
  tokenize: (code: string, language: string) => CodeToken[]
}

// `undefined` until the first load settles, `null` when it failed. Shared by
// the editor decorations and the static `getCodeTokens` renderer.
let highlighter: CodeHighlighter | null | undefined
let loading: Promise<void> | undefined

async function createCodeHighlighter(): Promise<CodeHighlighter> {
  const { createHighlighter, langs, light, dark } =
    await import('../import-chunks/pierre-highlights-chunk.ts')
  const themes = { light, dark }
  const options = { themes, defaultColor: 'light-dark()' }
  const registered = await createHighlighter({ langs, themes: [light, dark] })
  return {
    languages: new Set(registered.getLoadedLanguages()),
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

const ready = Transaction.Annotation.define<boolean>()

export function defineCodeBlockSyntaxHighlight() {
  return [
    decoratePlots({
      type: CodeBlock,
      ranges(node, add) {
        const language = node.mark(CodeBlockLanguage)
        if (!language) return
        const tokens = getCodeTokens(node.textContent(), language)
        if (tokens instanceof Promise) return
        for (const [from, to, style] of tokens) {
          if (from === to) continue
          const css = [
            style.color && 'color:' + style.color,
            style.fontWeight && 'font-weight:' + style.fontWeight,
            style.fontStyle && 'font-style:' + style.fontStyle,
            style.textDecoration && 'text-decoration:' + style.textDecoration,
          ]
            .filter(Boolean)
            .join(';')
          if (css) add(Decoration.Range.wrapper('span', { attributes: { style: css } }), from, to)
        }
      },
      refresh: (transaction) => !!transaction.annotation(ready),
    }),
    Wordgard.Plugin.define((editor) => {
      let watching = false
      function refresh() {
        if (watching || !loading || highlighter !== undefined) return
        watching = true
        void loading.then(() => {
          if (editor.dom.isConnected) editor.dispatch({ annotations: ready.of(true) })
          watching = false
        })
      }
      return { connect: refresh, update: refresh }
    }),
  ]
}
