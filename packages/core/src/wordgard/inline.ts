import type { Plot } from 'wordgard/doc'
import { Decoration, Widget, Wordgard } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import { loadKaTeX, renderMathInto } from '../utils/katex.ts'

import { defineInlineCaret, hasSelectedAtom } from './caret.ts'
import type { InlineMark } from './inline-parser.ts'
import {
  getInlineRuns,
  isAtom,
  isSyntax,
  type AtomMark,
  type InlineOptions,
} from './inline-runs.ts'
import { defineEmbedHistory, renderFile, renderImage } from './media.ts'
import { updateReferences } from './references.ts'

export { getInlineRuns, type InlineOptions, type InlineRun } from './inline-runs.ts'
export type { InlineMark } from './inline-parser.ts'

const selected = Decoration.Range.wrapper('span', {
  rank: 0,
  attributes: { 'data-md-selected': '' },
})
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
    eq(left, right) {
      if (left.name === 'mdWikilink' && right.name === 'mdWikilink')
        return (
          left.attrs.target === right.attrs.target && left.attrs.display === right.attrs.display
        )
      if (left.name !== 'mdImage' || right.name !== 'mdImage') return left === right
      const keys = ['src', 'alt', 'title', 'width', 'height', 'syntax', 'wikiTarget'] as const
      return keys.every((key) => left.attrs[key] === right.attrs[key])
    },
    render(mark, editor) {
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
          renderImage(element, mark.attrs, options, editor)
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
    if (hasSelectedAtom(state, options)) add(selected, from, to)
    if (options.markMode === 'show') return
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

export const flushReferences = Transaction.Effect.define<boolean>()

function inlineRanges(options: InlineOptions) {
  const preview = createPreview(options)
  function build(doc: Plot.Doc, blocks: Map<number, Plot>) {
    const points: [Decoration.Point, number][] = []
    const delimiters: [Decoration.Range, number, number][] = []
    const ranges: [Decoration.Range, number, number][] = []
    for (const [pos, plot] of blocks) {
      for (const { mark, from, to } of getInlineRuns(plot, options, doc)) {
        const start = pos + 1 + from
        const wrapper = decoration(mark, options, from)
        if (wrapper) (wrapper === syntax ? delimiters : ranges).push([wrapper, start, pos + 1 + to])
        if (isAtom(mark) || (mark.name === 'mdMath' && options.markMode !== 'show')) {
          points.push([Decoration.Point.widget(preview.of(mark), { side: 1 }), start])
        }
      }
    }
    return { ranges, points, delimiters }
  }
  function collect(doc: Plot.Doc, blocks: Map<number, Plot>, from: number, to: number) {
    doc.iterate(from, to, (plot, pos) => {
      if (!plot.isPlot || !plot.isTextblock) return
      blocks.set(pos, plot)
      return false
    })
  }
  function full(doc: Plot.Doc, blocks: Map<number, Plot>) {
    const { ranges, points, delimiters } = build(doc, blocks)
    return {
      pending: false,
      ranges: Decoration.Range.set(ranges),
      delimiters: Decoration.Range.set(delimiters),
      points: Decoration.Point.set(points),
    }
  }
  const field = GardState.Field.define<ReturnType<typeof full>>({
    create(state) {
      const blocks = new Map<number, Plot>()
      collect(state.doc, blocks, 0, state.doc.length)
      return full(state.doc, blocks)
    },
    update(value, transaction) {
      const flush =
        value.pending && transaction.effects.some((effect) => effect.is(flushReferences))
      if (!transaction.docChanged && !flush) return value
      const blocks = new Map<number, Plot>()
      const doc = transaction.newDoc
      const pending = (transaction.docChanged && updateReferences(transaction)) || value.pending
      if (flush) {
        collect(doc, blocks, 0, doc.length)
        return full(doc, blocks)
      }
      transaction.changes.iterChangedRanges((_from, _to, start, end) => {
        return collect(doc, blocks, start, end)
      })
      const replace = Array.from(blocks, ([pos, plot]) => ({ from: pos, to: pos + plot.length }))
      const next = build(doc, blocks)
      return {
        pending,
        delimiters: value.delimiters
          .map(transaction.changes, replace)
          .modify({ add: next.delimiters }),
        ranges: value.ranges.map(transaction.changes, replace).modify({ add: next.ranges }),
        points: value.points.map(transaction.changes, replace).modify({ add: next.points }),
      }
    },
  })
  return [
    field,
    Wordgard.Plugin.define((editor) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      function schedule() {
        clearTimeout(timer)
        if (editor.state.field(field).pending)
          timer = setTimeout(() => {
            editor.dispatch({ effects: flushReferences.of(true) })
          }, 200)
      }
      return {
        connect: schedule,
        update({ state, startState }) {
          if (state.field(field) !== startState.field(field, false)) schedule()
        },
        disconnect() {
          clearTimeout(timer)
        },
      }
    }),
    Decoration.Range.source.of((state) => state.field(field).ranges),
    Decoration.Range.source.of((state) => state.field(field).delimiters),
    Decoration.Point.source.of((state) => state.field(field).points),
  ]
}

export function defineInline(options: InlineOptions = {}): GardState.Extension {
  return [
    defineInlineCaret(options),
    defineEmbedHistory(options),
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
    Decoration.Range.source.of((state) => {
      return revealSelection(state, options)
    }),
  ]
}
