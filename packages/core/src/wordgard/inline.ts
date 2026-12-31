import { Node } from 'wordgard/doc'
import { Decoration, Widget, Wordgard, decoratePlots } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

import { loadKaTeX, renderMathInto } from '../utils/katex.ts'

import { defineInlineCaret } from './caret.ts'
import type { InlineMark } from './inline-parser.ts'
import {
  getInlineRuns,
  isAtom,
  isSyntax,
  type AtomMark,
  type InlineOptions,
} from './inline-runs.ts'
import { renderFile, renderImage } from './media.ts'
import { updateReferences } from './references.ts'

export { getInlineRuns, type InlineOptions, type InlineRun } from './inline-runs.ts'
export type { InlineMark } from './inline-parser.ts'

const reveal = Decoration.Range.wrapper('span', { rank: 0, attributes: { 'data-md-reveal': '' } })
const syntax = Decoration.Range.wrapper('span', { attributes: { 'data-md-syntax': '' } })

const mathSource = Decoration.Range.wrapper('span', { attributes: { 'data-md-math-source': '' } })
const tags = { mdEm: 'em', mdStrong: 'strong', mdCode: 'code', mdDel: 'del', mdHighlight: 'mark' }
const styles = new Map(
  Object.entries(tags).map(([name, tag]) => [name, Decoration.Range.wrapper(tag, { rank: 20 })]),
)
const tagStyle = Decoration.Range.wrapper('span', {
  attributes: { 'data-md-tag': '', class: 'md-tag' },
})

function decoration(mark: InlineMark, options: InlineOptions, from: number) {
  if (isAtom(mark))
    return Decoration.Range.wrapper('span', { attributes: { 'data-md-source': String(from) } })
  if (isSyntax(mark)) return options.markMode === 'show' ? undefined : syntax
  if (mark.name === 'mdTag') return tagStyle
  if (mark.name === 'mdMath') return options.markMode === 'show' ? undefined : mathSource
  if (mark.name === 'mdLinkText') {
    const href = mark.attrs.href
    const attributes: Record<string, string> = { class: 'md-link', 'data-md-href': href }
    if (!/^(?:javascript|data|vbscript):/i.test(href.replaceAll(/\s/g, ''))) attributes.href = href
    return Decoration.Range.wrapper('a', { rank: 10, attributes })
  }
  return styles.get(mark.name)
}

function createPreview(options: InlineOptions) {
  return Widget.define<AtomMark | Extract<InlineMark, { name: 'mdMath' }>>({
    render(mark) {
      const element = document.createElement('span')
      element.dataset.mdPreview = mark.name
      switch (mark.name) {
        case 'mdWikilink':
          element.dataset.testid = 'wikilink'
          element.dataset.target = mark.attrs.target
          element.textContent = mark.attrs.display || mark.attrs.target
          break
        case 'mdFile':
          renderFile(element, mark.attrs, options)
          break
        case 'mdImage':
          renderImage(element, mark.attrs, options)
          break
        case 'mdMath':
          element.textContent = mark.attrs.formula
          void loadKaTeX().then((render) => {
            return renderMathInto(render, element, mark.attrs.formula, false)
          })
          break
      }
      return element
    },
  })
}
function revealSelection(state: GardState, options: InlineOptions) {
  const { from, to } = state.selection
  return Decoration.Range.set((add) => {
    let previous = -1
    for (const position of [from - 1, to]) {
      if (position < 0 || position >= state.doc.length) continue
      const block = state.doc.resolve(position).textblockParent
      if (!block) continue
      const offset = position - block.start
      const unit = getInlineRuns(block.node, options, state.doc).find(({ mark, from, to }) => {
        return (
          mark.name === 'mdPack' &&
          from <= offset &&
          offset < to &&
          (options.markMode === 'hide' ? mark.attrs.revealInHide : mark.attrs.revealInFocus)
        )
      })
      if (unit && block.start + unit.from !== previous) {
        previous = block.start + unit.from
        add(reveal, previous, block.start + unit.to)
      }
    }
  })
}

function inlineRanges(options: InlineOptions) {
  const field = GardState.Field.define<Decoration.Range.Set>({
    create(state) {
      return Decoration.Range.set((add) => {
        state.doc.iterate((plot, pos) => {
          if (!plot.isPlot || !plot.isTextblock) return
          for (const { mark, from, to } of getInlineRuns(plot, options, state.doc)) {
            const wrapper = decoration(mark, options, from)
            if (wrapper) add(wrapper, pos + 1 + from, pos + 1 + to)
          }
          return false
        })
      })
    },
    update(value, transaction) {
      if (!transaction.docChanged) return value
      const refresh = updateReferences(transaction)
      const blocks = new Map<number, import('wordgard/doc').Plot>()
      transaction.changes.iterChangedRanges((_from, _to, start, end) => {
        transaction.newDoc.iterate(
          refresh ? 0 : start,
          refresh ? transaction.newDoc.length : end,
          (plot, pos) => {
            if (!plot.isPlot || !plot.isTextblock) return
            blocks.set(pos, plot)
            return false
          },
        )
      })
      const replace = Array.from(blocks, ([pos, plot]) => ({ from: pos, to: pos + plot.length }))
      return value.map(transaction.changes, replace).modify({
        add(add) {
          for (const [pos, plot] of blocks) {
            for (const { mark, from, to } of getInlineRuns(plot, options, transaction.newDoc)) {
              const wrapper = decoration(mark, options, from)
              if (wrapper) add(wrapper, pos + 1 + from, pos + 1 + to)
            }
          }
        },
      })
    },
  })
  return [field, Decoration.Range.source.of((state) => state.field(field))]
}

export function defineInline(options: InlineOptions = {}): GardState.Extension {
  const preview = createPreview(options)
  return [
    defineInlineCaret(options),
    Wordgard.theme({
      '[data-md-source], [data-md-syntax], [data-md-math-source]': { display: 'none' },
      '[data-md-reveal] [data-md-syntax], [data-md-reveal] [data-md-math-source]': {
        display: 'inline',
      },
      '[data-md-preview]': { userSelect: 'none', '-webkit-user-select': 'none' },
      '[data-md-preview="mdMath"]:has(+ [data-md-reveal])': { display: 'none' },
      '[data-md-preview="mdWikilink"], [data-md-preview="mdFile"], [data-md-tag]': {
        color: 'var(--meowdown-accent, LinkText)',
      },
    }),
    inlineRanges(options),
    decoratePlots({
      type: Node.Group.Textblock,
      points(plot, add) {
        for (const { mark, from } of getInlineRuns(plot, options)) {
          if (isAtom(mark) || (mark.name === 'mdMath' && options.markMode !== 'show')) {
            add(Decoration.Point.widget(preview.of(mark), { side: 1 }), from)
          }
        }
      },
    }),
    Decoration.Range.source.of((state) => {
      return options.markMode === 'show' ? Decoration.Range.none : revealSelection(state, options)
    }),
  ]
}
