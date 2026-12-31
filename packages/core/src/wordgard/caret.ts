import { noop } from '@ocavue/utils'
import {
  Command,
  deleteUnit,
  deleteWord,
  insertText,
  moveByUnit,
  moveByWord,
  moveToLineSide,
} from 'wordgard/command'
import type { Plot } from 'wordgard/doc'
import { Wordgard, Decoration, Widget } from 'wordgard/editor'
import { GardSelection, Transaction, GardState } from 'wordgard/state'

import { virtualCaret } from './caret-virtual.ts'
import {
  getInlineRuns,
  isAtom,
  isSyntax,
  type InlineOptions,
  type InlineRun,
} from './inline-runs.ts'
import { updateReferences } from './references.ts'

interface Span {
  from: number
  to: number
}

function syntaxSpans(runs: readonly InlineRun[]): Span[] {
  const spans: Span[] = []
  for (const { from, to, mark } of runs) {
    if (!isSyntax(mark)) continue
    const last = spans.at(-1)
    if (last && from <= last.to) last.to = Math.max(last.to, to)
    else spans.push({ from, to })
  }
  return spans
}

function innerPack(runs: readonly InlineRun[], offset: number) {
  return runs.findLast((run) => run.mark.name === 'mdPack' && run.from <= offset && run.to > offset)
}

export function caretPosition(
  doc: Plot.Doc,
  position: number,
  forward: boolean,
  pointer: boolean,
  options: InlineOptions,
): number {
  const block = doc.resolve(position).textblockParent
  if (!block) return position
  const offset = position - block.start
  const runs = getInlineRuns(block.node, options, doc)
  for (const { from, to, mark } of runs) {
    if (from < offset && offset < to && isAtom(mark)) {
      return block.start + ((pointer ? offset - from > to - offset : forward) ? to : from)
    }
  }
  if (options.markMode !== 'hide') return position
  return block.start + syntaxPosition(runs, offset, forward, pointer)
}

function syntaxPosition(
  runs: readonly InlineRun[],
  offset: number,
  forward: boolean,
  pointer: boolean,
): number {
  for (const { from, to } of syntaxSpans(runs)) {
    if (offset < from || offset > to) continue
    if (pointer) {
      const leading = innerPack(runs, from)?.from === from
      const trailing = innerPack(runs, to - 1)?.to === to
      if (leading !== trailing) return leading ? from : to
      return offset - from <= to - offset ? from : to
    }
    if (offset > from && offset < to) return forward ? to : from
  }
  return offset
}

export function deleteInlineUnit(
  state: GardState,
  direction: 'backward' | 'forward',
  options: InlineOptions,
): Transaction.Spec | false {
  const { selection, doc } = state
  if (state.readOnly || !selection.empty || !(selection instanceof GardSelection.Text)) return false
  const block = doc.resolve(selection.head).textblockParent
  if (!block) return false
  const runs = getInlineRuns(block.node, options, doc)
  const offset = selection.head - block.start - (direction === 'backward' ? 1 : 0)
  const atom = runs.find((run) => isAtom(run.mark) && run.from <= offset && offset < run.to)
  const changes: Span[] = []
  if (atom) {
    changes.push({ from: atom.from, to: atom.to })
  } else {
    if (options.markMode !== 'hide') return false
    const spans = syntaxSpans(runs)
    const adjacent = spans.find((run) => run.from <= offset && offset < run.to)
    if (!adjacent) return false
    const unit = innerPack(runs, offset)
    if (unit) {
      for (const span of spans) {
        if (
          (span.from <= unit.from && span.to > unit.from) ||
          (span.from < unit.to && span.to >= unit.to)
        ) {
          changes.push({ from: Math.max(span.from, unit.from), to: Math.min(span.to, unit.to) })
        }
      }
    }
    if (changes.length === 0) changes.push(adjacent)
  }
  return {
    changes: changes.map(({ from, to }) => ({
      from: from + block.start,
      to: to + block.start,
      insert: [],
    })),
    userEvent: 'delete.' + direction,
    scrollIntoView: true,
  }
}

const endComposition = Transaction.Effect.define<null>()
const composingRange = GardState.Field.define<(Span & { ended?: boolean }) | undefined>({
  create: noop,
  update(previous, transaction) {
    if (previous && transaction.effects.some((effect) => effect.is(endComposition)))
      return { ...previous, ended: true }
    if (!transaction.isUserEvent('input.type.compose'))
      return transaction.docChanged ||
        (transaction.selection && !transaction.newSelection.eq(transaction.startState.selection))
        ? undefined
        : previous
    let range: Span | undefined
    transaction.changes.iterChangedRanges((_from, _to, from, to) => {
      if (from < to) range = { from, to }
    })
    return range
  },
})

export function hasSelectedAtom(state: GardState, options: InlineOptions) {
  const { from, to } = state.selection
  if (from === to || !(state.selection instanceof GardSelection.Text)) return false
  const block = state.doc.resolve(from).textblockParent
  return (
    block &&
    getInlineRuns(block.node, options, state.doc).some(
      (run) => isAtom(run.mark) && block.start + run.from === from && block.start + run.to === to,
    )
  )
}

function emptyParagraphAfter(state: GardState, pos: number) {
  const next = state.doc.resolve(pos + 1).textblockParent
  if (next?.node.contentLength === 0) return next.start
}

function wordMotion(state: GardState, options: InlineOptions, forward: boolean) {
  const { head } = state.selection
  const block = state.doc.resolve(head).textblockParent
  if (!block) return
  const runs = getInlineRuns(block.node, options, state.doc)
  if (!runs.some((run) => isAtom(run.mark))) return
  const offset = head - block.start
  if (forward && head === block.end && block.after < state.doc.length)
    return emptyParagraphAfter(state, block.after)
  const text = block.node.textContent()
  const syntax = options.markMode === 'hide' ? syntaxSpans(runs) : []
  let cursor = offset
  while (cursor >= 0 && cursor <= text.length) {
    const marker = syntax.find((run) => (forward ? run.from === cursor : run.to === cursor))
    if (marker) {
      cursor = forward ? marker.to : marker.from
      continue
    }
    const atom = runs.find((run) => isAtom(run.mark) && (forward ? run.from : run.to) === cursor)
    if (atom) return block.start + (forward ? atom.to : atom.from)
    if (!/\s/.test(text[forward ? cursor : cursor - 1] ?? '')) break
    cursor += forward ? 1 : -1
  }
  if (forward && /^\p{Extended_Pictographic}/u.test(text.slice(cursor))) {
    const segment = new Intl.Segmenter().segment(text).containing(cursor)
    if (segment) return block.start + cursor + segment.segment.length
  }
}

function crossedHiddenContent(
  state: GardState,
  options: InlineOptions,
  from: number,
  input: number,
) {
  const block = state.doc.resolve(from).textblockParent
  if (!block) return false
  if (
    options.markMode === 'hide' &&
    input < from &&
    getInlineRuns(block.node, options, state.doc).some(
      (run) => isSyntax(run.mark) && run.to + block.start === input,
    )
  )
    return true
  if (input === from - 1 && block.node.textContent()[from - block.start - 1] === '\n') return true
  return getInlineRuns(block.node, options, state.doc).some((run) => {
    return (
      (isAtom(run.mark) || (options.markMode === 'hide' && isSyntax(run.mark))) &&
      run.from + block.start >= Math.min(from, input) &&
      run.to + block.start <= Math.max(from, input)
    )
  })
}

const ZERO_WIDTH_SPACE = '\u{200B}'
const imeAnchor = Widget.create({
  render: () => document.createTextNode(ZERO_WIDTH_SPACE),
  editable: true,
})

function staleCompositionSelection(transaction: Transaction, options: InlineOptions) {
  if (transaction.docChanged || transaction.annotation(Transaction.userEvent) !== 'select')
    return false
  const range = transaction.startState.field(composingRange)
  return (
    range &&
    !range.ended &&
    range.to === transaction.startState.selection.head &&
    transaction.newSelection.empty &&
    (range.from === transaction.newSelection.head ||
      crossedHiddenContent(
        transaction.startState,
        options,
        range.from,
        transaction.newSelection.head,
      ))
  )
}

function selectionUnchanged(transaction: Transaction) {
  const { selection, doc } = transaction.startState
  if (!selection.eq(transaction.newSelection)) return false
  if (!transaction.docChanged) return true
  function unchanged(pos: number) {
    const before = doc.resolve(pos).textblockParent
    const after = transaction.newDoc.resolve(pos).textblockParent
    return before?.node === after?.node && before?.start === after?.start
  }
  return unchanged(selection.head) && (selection.empty || unchanged(selection.anchor))
}
export function defineInlineCaret(options: InlineOptions): GardState.Extension {
  return [
    virtualCaret,
    Decoration.Point.source.of((state) => {
      return Decoration.Point.set((add) => {
        const { head } = state.selection
        const block = state.doc.resolve(head).textblockParent
        if (
          block &&
          block.node.textContent()[head - block.start - 1] === '\n' &&
          (head === block.end ||
            getInlineRuns(block.node, options, state.doc).some(
              (run) => isAtom(run.mark) && run.from + block.start === head,
            ))
        ) {
          add(Decoration.Point.widget(imeAnchor, { side: -1 }), head)
        }
      })
    }),
    Wordgard.domEventHandler('keydown', (event, editor) => {
      if (
        options.markMode !== 'hide' ||
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        editor.compositionStarted
      )
        return false
      const { state } = editor
      if (state.readOnly || !state.selection.isCursor) return false
      const { head } = state.selection
      const next = caretPosition(state.doc, head, true, true, options)
      if (next !== head) editor.dispatch({ selection: GardSelection.cursor(next) })
      return false
    }),
    Command.handler(deleteWord, (editor, direction) => {
      return deleteInlineUnit(editor.state, direction, options)
    }),
    Command.handler(moveByWord, ({ state }, motion) => {
      const target = wordMotion(state, options, motion.dir === 'right')
      return target == null
        ? false
        : {
            selection: GardSelection.range(motion.extend ? state.selection.anchor : target, target),
            scrollIntoView: true,
          }
    }),
    Transaction.extender.of((transaction) => {
      if (transaction.docChanged) updateReferences(transaction)
      const selection = transaction.newSelection
      if (
        staleCompositionSelection(transaction, options) ||
        (!transaction.docChanged &&
          !transaction.selection &&
          !selection.eq(transaction.startState.selection))
      ) {
        return { sequential: true, selection: transaction.startState.selection }
      }
      if (
        !(selection instanceof GardSelection.Text) ||
        transaction.isUserEvent('input.type.compose') ||
        selectionUnchanged(transaction) ||
        transaction.isUserEvent('select.search')
      )
        return null
      const { anchor, head, empty } = selection
      if (!empty && transaction.annotation(Transaction.userEvent) == null) {
        const block = transaction.newDoc.resolve(head).textblockParent
        if (
          block &&
          getInlineRuns(block.node, options, transaction.newDoc).some((run) => {
            return isAtom(run.mark) && run.from + block.start < head && head < run.to + block.start
          })
        )
          return null
      }
      const pointer = empty && transaction.isUserEvent('select.pointer')
      const forward = empty ? head >= transaction.startState.selection.head : head > anchor
      const nextHead = caretPosition(transaction.newDoc, head, forward, pointer, options)
      const nextAnchor = empty
        ? nextHead
        : caretPosition(transaction.newDoc, anchor, !forward, false, options)
      if (head === nextHead && anchor === nextAnchor) return null
      return { sequential: true, selection: { anchor: nextAnchor, head: nextHead } }
    }),
    composingRange,
    Wordgard.domEventHandler('compositionend', (_event, view) => {
      if (view.state.field(composingRange)) view.dispatch({ effects: endComposition.of(null) })
      return false
    }),
    Command.handler(insertText, (editor, input) => {
      const { from, to } = editor.state.selection
      const previous = editor.state.field(composingRange)
      if (input.from !== input.to) return false
      if (
        previous &&
        previous.to === to &&
        (!previous.ended || input.from === previous.from) &&
        input.userEvent?.startsWith('input.type')
      ) {
        return insertText(editor, { ...input, from: previous.from, to: previous.to })
      }
      if (from === to && input.from !== from && input.userEvent?.startsWith('input.type')) {
        if (
          input.userEvent === 'input.type' ||
          crossedHiddenContent(editor.state, options, from, input.from)
        )
          return insertText(editor, { ...input, from, to })
      }
      if (
        input.userEvent === 'input.type' &&
        (input.from === from || input.from === to) &&
        hasSelectedAtom(editor.state, options)
      ) {
        return insertText(editor, { ...input, from, to })
      }
      return false
    }),
    Command.handler(moveToLineSide, (editor, motion) => {
      const { state } = editor
      if (motion.dir !== 'forward' || editor.compositionStarted) return false
      const block = state.sel.head.textblockParent
      if (!block) return false
      const atom = getInlineRuns(block.node, options, state.doc).find(
        (run) => isAtom(run.mark) && run.to + block.start === block.end,
      )
      if (!atom) return false
      const next = moveToLineSide(editor, motion)
      if (
        !next ||
        next === true ||
        !(next.selection instanceof GardSelection.Text) ||
        next.selection.head < block.start + atom.from
      )
        return next
      return {
        ...next,
        selection: GardSelection.range(
          motion.extend ? state.selection.anchor : block.end,
          block.end,
        ),
      }
    }),
    Command.handler(moveByUnit, (editor, motion) => {
      const { state } = editor
      const { selection } = state
      if (motion.extend || !selection.empty || editor.compositionStarted) return false
      const block = state.doc.resolve(selection.head).textblockParent
      if (!block) return false
      const runs = getInlineRuns(block.node, options, state.doc)
      const offset = selection.head - block.start
      if (!runs.some((run) => isAtom(run.mark) && (run.from === offset || run.to === offset)))
        return false
      const next = moveByUnit(editor, motion)
      if (!next || !(next.selection instanceof GardSelection.Text)) return false
      const forward = next.selection.head > selection.head
      const atom = runs.find((run) => isAtom(run.mark) && (forward ? run.from : run.to) === offset)
      if (!atom) return false
      return {
        ...next,
        selection: GardSelection.range(
          selection.head,
          block.start + (forward ? atom.to : atom.from),
        ),
      }
    }),
    Command.handler(deleteUnit, (editor, direction) => {
      return !editor.compositionStarted && deleteInlineUnit(editor.state, direction, options)
    }),
  ]
}
