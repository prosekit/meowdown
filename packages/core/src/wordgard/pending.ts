import type { Command } from 'wordgard/command'
import type { ChangeSet } from 'wordgard/doc'
import { Decoration, KeyBinding, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

import { PENDING_REPLACEMENT_CLASS } from '../class-names.ts'
import type { PositionRange } from '../utils/range.ts'

import { markdownToDoc } from './converters.ts'
import { Paragraph } from './schema.ts'

/**
 * Where an accepted replacement lands relative to the source range.
 */
export type PendingReplacementMode = 'replace' | 'append'

/**
 * How a pending replacement ended.
 */
export type PendingReplacementOutcome = 'accepted' | 'discarded'

/**
 * A staged replacement: Markdown text accumulating over `[from, to]` that is
 * only written into the document when accepted. Until then the document is
 * untouched; discarding is a no-op.
 */
export interface PendingReplacement {
  /**
   * Start of the source range the replacement targets.
   */
  from: number
  /**
   * End of the source range the replacement targets.
   */
  to: number
  /**
   * The Markdown accumulated so far (e.g. streamed from an AI provider).
   */
  text: string
  /**
   * Whether accepting replaces the source range or inserts after its block.
   */
  mode: PendingReplacementMode
}

interface PendingReplacementPluginState {
  pending: PendingReplacement | null
  /**
   * The replacement that just ended and how, present only on the state
   * produced by the transaction that ended it. Lets watchers distinguish an
   * accept from a discard without re-deriving it from the document.
   */
  ended?: { pending: PendingReplacement; outcome: PendingReplacementOutcome }
}

type PendingReplacementMeta =
  | { type: 'start'; from: number; to: number; mode: PendingReplacementMode }
  | { type: 'append'; text: string }
  | { type: 'accept' }
  | { type: 'discard' }

function applyMeta(
  meta: PendingReplacementMeta,
  value: PendingReplacementPluginState,
): PendingReplacementPluginState {
  switch (meta.type) {
    case 'start':
      return { pending: { from: meta.from, to: meta.to, mode: meta.mode, text: '' } }
    case 'append':
      if (!value.pending) return value
      return { pending: { ...value.pending, text: value.pending.text + meta.text } }
    case 'accept':
      if (!value.pending) return value
      return { pending: null, ended: { pending: value.pending, outcome: 'accepted' } }
    case 'discard':
      if (!value.pending) return value
      return { pending: null, ended: { pending: value.pending, outcome: 'discarded' } }
  }
}

/**
 * Options for the `startPendingReplacement` command.
 */
export interface StartPendingReplacementOptions extends PositionRange {
  mode: PendingReplacementMode
}

/**
 * Options for the `acceptPendingReplacement` command.
 */
export interface AcceptPendingReplacementOptions {
  /**
   * Overrides the staged mode for this accept (e.g. "Insert below" on a replace stage).
   */
  mode?: PendingReplacementMode | undefined
}

/**
 * A pending-replacement change: text/range updates, or how the stage ended.
 */
export type PendingReplacementEvent =
  | { type: 'update'; pending: PendingReplacement }
  | { type: 'ended'; pending: PendingReplacement; outcome: PendingReplacementOutcome }

export type PendingReplacementHandler = (event: PendingReplacementEvent) => void

const action = Transaction.Annotation.define<PendingReplacementMeta>()
const pendingField = GardState.Field.define<PendingReplacementPluginState>({
  create: () => ({ pending: null }),
  update(value, transaction) {
    const meta = transaction.annotation(action)
    if (meta) return applyMeta(meta, value)
    const { pending } = value
    if (!transaction.docChanged || !pending) return value
    const { changes } = transaction
    const start = changes.mapPos(pending.from, 1)
    const end = changes.mapPos(pending.to, -1)
    if (
      pending.mode === 'replace' &&
      (start >= end ||
        (changes.mapPos(pending.from, 1, 'after') == null &&
          changes.mapPos(pending.to, -1, 'before') == null))
    ) {
      return applyMeta({ type: 'discard' }, value)
    }
    return { pending: { ...pending, from: Math.min(start, end), to: Math.max(start, end) } }
  },
})

export function getPendingReplacement(state: GardState) {
  return state.field(pendingField, false)?.pending ?? null
}

export const startPendingReplacement: Command.Pure<StartPendingReplacementOptions> = (
  { state },
  { from, to, mode },
) => {
  if (
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(to) ||
    from < 0 ||
    to > state.doc.length ||
    from > to ||
    (from === to && mode === 'replace')
  )
    return false
  return { annotations: action.of({ type: 'start', from, to, mode }) }
}

export const appendPendingReplacementText: Command.Pure<string> = ({ state }, text) => {
  if (!getPendingReplacement(state)) return false
  return { annotations: action.of({ type: 'append', text }) }
}

export const discardPendingReplacement: Command.Pure = ({ state }) => {
  if (!getPendingReplacement(state)) return false
  return { annotations: action.of({ type: 'discard' }) }
}

function replacementChange(
  state: GardState,
  pending: PendingReplacement,
  mode: PendingReplacementMode,
): ChangeSet.Spec {
  const { from, to, text } = pending
  const parsed = markdownToDoc(text, { schema: state.schema })
  const end = state.doc.resolve(to)
  if (mode === 'append')
    return { from: end.depth ? end.parentAt(1).after : to, insert: parsed.content }
  const start = state.doc.resolve(from)
  const paragraph = parsed.content[0]
  if (
    parsed.content.length === 1 &&
    paragraph?.isPlot &&
    paragraph.type === Paragraph.type &&
    start.parent.node.isTextblock &&
    start.parent.start === end.parent.start
  ) {
    return { from, to, insert: paragraph.content }
  }
  return {
    from: start.textblockParent?.start === from ? start.textblockParent.before : from,
    to: end.textblockParent?.end === to ? end.textblockParent.after : to,
    fit: parsed.content,
  }
}

export const acceptPendingReplacement: Command.Pure<AcceptPendingReplacementOptions | null> = (
  { state },
  options,
) => {
  const pending = getPendingReplacement(state)
  if (state.readOnly || !pending?.text.trim()) return false
  const mode = options?.mode ?? pending.mode
  const changes = replacementChange(state, pending, mode)
  const end = state.doc.resolve(pending.to)
  const target = mode === 'append' && end.depth ? end.parentAt(1).after : pending.to
  return {
    changes,
    annotations: action.of({ type: 'accept' }),
    selection: (context, mapping) => GardSelection.near(context, mapping.mapPos(target, 1), -1, -1),
    scrollIntoView: true,
  }
}

const highlight = Decoration.Range.wrapper('span', {
  attributes: { class: PENDING_REPLACEMENT_CLASS, 'data-testid': 'pending-replacement-source' },
})

export const pendingEditing: GardState.Extension = [
  pendingField,
  KeyBinding.of({ key: 'Mod-Enter', run: (target) => acceptPendingReplacement(target, null) }),
  KeyBinding.of({ key: 'Escape', run: discardPendingReplacement }),
  Decoration.Range.source.of((state) => {
    const pending = getPendingReplacement(state)
    return pending && pending.from < pending.to
      ? Decoration.Range.set((add) => add(highlight, pending.from, pending.to))
      : Decoration.Range.none
  }),
]

export function definePendingReplacement() {
  return pendingEditing
}

export function definePendingReplacementHandler(handler: PendingReplacementHandler) {
  return Wordgard.transactionListener.of((transactions) => {
    for (const transaction of transactions) {
      const previous = transaction.startState.field(pendingField, false)
      const next = transaction.state.field(pendingField, false)
      if (!next || previous === next) continue
      try {
        if (next.pending) handler({ type: 'update', pending: next.pending })
        else if (next.ended) handler({ type: 'ended', ...next.ended })
      } catch (error) {
        reportError(error)
      }
    }
  })
}
