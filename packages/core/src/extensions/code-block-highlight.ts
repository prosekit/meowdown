import { Decoration, Wordgard, decoratePlots } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { union } from '../editor.ts'
import type { ThemedToken } from '../import-chunks/pierre-highlights-chunk.ts'
import { MeowdownCodeBlock, getPlotText, type MeowdownCodeBlockParam } from '../schema/index.ts'

import { resolveCodeBlockLanguage } from './code-block-languages.ts'

interface CodeHighlighter {
  languages: ReadonlySet<string>
  tokenize: (code: string, language: string) => CodeToken[]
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

// `undefined` until the first load settles, `null` when it failed. Shared by
// the editor highlight plugin and the static `getCodeTokens` renderer.
let highlighter: CodeHighlighter | null | undefined
let loading: Promise<void> | undefined

const highlighterLoadedEffect = Transaction.Effect.define<null>({
  name: 'meowdown-code-highlighter-loaded',
})

const activeEditors = new Set<Wordgard>()

const highlightTrackerPlugin = Wordgard.Plugin.define((wg) => {
  activeEditors.add(wg)
  return {
    remove() {
      activeEditors.delete(wg)
    },
  }
})

function notifyEditorsLoaded(): void {
  for (const wg of activeEditors) {
    wg.dispatch({ effects: highlighterLoadedEffect.of(null) })
  }
}

function getTokenStyle({ htmlStyle = {} }: ThemedToken): CodeTokenStyle {
  return {
    color: htmlStyle['color'],
    fontStyle: htmlStyle['font-style'],
    fontWeight: htmlStyle['font-weight'],
    textDecoration: htmlStyle['text-decoration'],
  }
}

function styleToCssText(style: CodeTokenStyle): string {
  let css = ''
  if (style.color) css += `color:${style.color};`
  if (style.fontStyle) css += `font-style:${style.fontStyle};`
  if (style.fontWeight) css += `font-weight:${style.fontWeight};`
  if (style.textDecoration) css += `text-decoration:${style.textDecoration};`
  return css
}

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
  notifyEditorsLoaded()
}

function ensureHighlighter(): Promise<void> {
  loading ??= loadHighlighter()
  return loading
}

function tokenize(code: string, language: string): CodeToken[] {
  return highlighter?.languages.has(language) ? highlighter.tokenize(code, language) : []
}

const decoCache = new Map<string, Decoration.Range>()

function getTokenDecoration(css: string): Decoration.Range {
  let deco = decoCache.get(css)
  if (!deco) {
    deco = Decoration.Range.wrapper('span', { attributes: { style: css } })
    decoCache.set(css, deco)
  }
  return deco
}

export function defineCodeBlockSyntaxHighlight(): GardState.Extension {
  return union(
    highlightTrackerPlugin.extension,
    decoratePlots({
      type: MeowdownCodeBlock,
      ranges(node, range) {
        const param = node.tag.param as MeowdownCodeBlockParam
        const language = resolveCodeBlockLanguage(param.language ?? '')
        if (!language || highlighter === null) return
        if (!highlighter) {
          void ensureHighlighter()
          return
        }
        if (!highlighter.languages.has(language)) return

        const code = getPlotText(node)
        if (!code) return

        const tokens = highlighter.tokenize(code, language)
        for (const [from, to, style] of tokens) {
          if (from >= to || to > node.contentLength) continue
          const css = styleToCssText(style)
          if (!css) continue
          range(getTokenDecoration(css), from, to)
        }
      },
      refresh: (tr) => tr.effects.some((effect) => effect.is(highlighterLoadedEffect)),
    }),
  )
}

const codeBlockPreviewHiddenDecoration = Decoration.Point.attributes({
  'data-code-block-preview-hidden': '',
})

/**
 * Checks whether a decoration is the code-block preview-hidden marker.
 */
export function isCodeBlockPreviewHiddenDecoration(decoration: unknown): boolean {
  return decoration === codeBlockPreviewHiddenDecoration
}

/**
 * Returns whether the selection currently sits inside the code block starting
 * at `pos`.
 */
export function isSelectionInCodeBlockAt(state: GardState, pos: number): boolean {
  const block = state.sel.from.textblockParent
  return block != null && block.type === MeowdownCodeBlock && block.before === pos
}

const codeBlockPreviewDecorations = GardState.Field.define<Decoration.Point.Set>({
  name: 'meowdown-code-block-preview',
  create(state) {
    return computeCodeBlockPreviewDecos(state)
  },
  update(value, tr) {
    if (!tr.docChanged && !tr.selection) return value
    return computeCodeBlockPreviewDecos(tr.state)
  },
  provide: (field) => Decoration.Point.source.from(field, (set) => () => set),
})

function computeCodeBlockPreviewDecos(state: GardState): Decoration.Point.Set {
  const block = state.sel.from.textblockParent
  if (!block || block.type !== MeowdownCodeBlock) return Decoration.Point.none
  return Decoration.Point.set([[codeBlockPreviewHiddenDecoration, block.before]])
}

/**
 * Adds a point decoration on the code block that currently holds the cursor so
 * custom code-block views (e.g. Mermaid) can hide their preview while editing.
 */
export function defineCodeBlockPreviewPlugin(): GardState.Extension {
  return codeBlockPreviewDecorations.extension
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
