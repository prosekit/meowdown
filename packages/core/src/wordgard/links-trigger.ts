import { Leaf } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { getInlineRuns, isSyntax } from './inline-runs.ts'
import { CodeBlock } from './schema.ts'

const triggers = {
  tag: /(?<!\S)#[\da-z]+$/iu,
  slash: /(?<!\S)\/(?!\/)(\S.*)?$/u,
  wikilink: /(?:\[\[[^[\]]*|(?<!\S)@(?:[^[\]\s][^[\]]*)?)$/u,
}
export type TriggerKind = keyof typeof triggers
export interface TriggerMatch {
  from: number
  to: number
  query: string
}
function matchTrigger(state: GardState, kind: TriggerKind): TriggerMatch | undefined {
  const { selection } = state
  const block = state.sel.head.textblockParent
  if (!selection.empty || !block || block.type === CodeBlock.type || state.readOnly) return
  const before = block.node.textContent().slice(0, selection.head - block.start)
  const match = triggers[kind].exec(before)
  if (!match) return
  const query =
    kind === 'wikilink'
      ? match[0].replace(/^(?:\[\[|@)/, '').trim()
      : match[0]
          .slice(1)
          .toLowerCase()
          .replaceAll(/[^\p{L}\p{N} ]/gu, '')
  return { from: block.start + match.index, to: selection.head, query }
}

export function replaceText(editor: Wordgard, from: number, to: number, text: string) {
  editor.dispatch({
    changes: { from, to, insert: text ? [Leaf.text(text)] : [] },
    selection: GardSelection.cursor(from + text.length),
    scrollIntoView: true,
  })
}

export function insertTrigger(editor: Wordgard, trigger: string) {
  if (!trigger) return false
  const { state } = editor
  const block = state.sel.from.textblockParent
  if (!block || block.type === CodeBlock.type || state.readOnly || state.selection.to > block.end)
    return false
  const { from, to } = state.selection
  const prefix = /\S$/u.test(block.node.textContent().slice(0, from - block.start)) ? ' ' : ''
  replaceText(editor, from, to, prefix + trigger)
  return true
}

function isWikilinkTrigger(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'k')
    return true
  return event.key === '[' && !event.ctrlKey && !event.metaKey && !event.altKey
}

export function openWikilink(editor: Wordgard, event: KeyboardEvent) {
  if (!isWikilinkTrigger(event)) return false
  const { state } = editor
  const { selection } = state
  if (!(selection instanceof GardSelection.Text) || state.readOnly) return false
  if (event.key === '[' && selection.empty) return false
  const block = state.sel.from.textblockParent
  if (!block || block.type === CodeBlock.type || selection.to > block.end) return false
  let query = ''
  const text = block.node.textContent()
  let cursor = selection.from - block.start
  const end = selection.to - block.start
  for (const { mark, from, to } of getInlineRuns(block.node)) {
    if (from >= end || to <= cursor) continue
    if (isSyntax(mark)) {
      query += text.slice(cursor, from)
      cursor = to
    }
  }
  query += text.slice(cursor, end)
  if (query.startsWith('[[')) return false
  replaceText(editor, selection.from, selection.to, '[[' + query.replace(/^\[/, ''))
  return true
}

export function defineWikilinkTrigger(enabled?: (state: GardState) => boolean) {
  return Wordgard.domEventHandler('keydown', (event, editor) => {
    if (enabled && !enabled(editor.state)) return false
    return !event.isComposing && !editor.compositionStarted && openWikilink(editor, event)
  })
}

export function trackTrigger(
  kind: TriggerKind,
  update: (fn: (previous: TriggerMatch | undefined) => TriggerMatch | undefined) => void,
) {
  return Wordgard.transactionListener.of((transactions, editor) => {
    const changed = transactions.some(
      (tr) => tr.docChanged && tr.annotation(Transaction.addToHistory) !== false,
    )
    if (!changed && transactions[0]?.startState.selection.eq(editor.state.selection)) return
    const next = matchTrigger(editor.state, kind)
    update((previous) => (changed || previous?.from === next?.from ? next : undefined))
  })
}
