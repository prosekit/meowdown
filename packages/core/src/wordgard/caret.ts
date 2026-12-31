import { noop } from '@ocavue/utils'
import { Command, deleteUnit, insertText, moveByUnit } from 'wordgard/command'
import type { Plot } from 'wordgard/doc'
import { GardSelection, Transaction, GardState } from 'wordgard/state'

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

const composingRange = GardState.Field.define<Span | undefined>({
  create: noop,
  update(previous, transaction) {
    if (!transaction.isUserEvent('input.type.compose'))
      return transaction.docChanged || transaction.selection ? undefined : previous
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

export function defineInlineCaret(options: InlineOptions): GardState.Extension {
  return [
    Transaction.extender.of((transaction) => {
      if (transaction.docChanged) updateReferences(transaction)
      const selection = transaction.newSelection
      if (
        !transaction.docChanged &&
        !transaction.selection &&
        !selection.eq(transaction.startState.selection)
      ) {
        return { sequential: true, selection: transaction.startState.selection }
      }
      if (
        !(selection instanceof GardSelection.Text) ||
        transaction.isUserEvent('input.type.compose') ||
        (!transaction.docChanged && selection.eq(transaction.startState.selection)) ||
        transaction.isUserEvent('select.search')
      )
        return null
      const { anchor, head, empty } = selection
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
    Command.handler(insertText, (editor, input) => {
      const { from, to } = editor.state.selection
      if (
        input.userEvent === 'input.type' &&
        input.from === input.to &&
        (input.from === from || input.from === to) &&
        hasSelectedAtom(editor.state, options)
      ) {
        return insertText(editor, { ...input, from, to })
      }
      const range = editor.state.field(composingRange)
      if (
        !range ||
        input.userEvent !== 'input.type' ||
        input.from !== input.to ||
        input.from !== range.from ||
        editor.state.selection.head !== range.to
      )
        return false
      return insertText(editor, { ...input, to: range.to })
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
