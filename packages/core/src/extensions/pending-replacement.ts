import type { Command } from 'wordgard/command'
import { Slice } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

import { PENDING_REPLACEMENT_CLASS } from '../class-names.ts'
import { markdownToDoc } from '../converters/md-to-pm.ts'
import { defineKeymap, union } from '../editor.ts'
import { MeowdownParagraph } from '../schema/index.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'
import type { PositionRange } from '../utils/range.ts'

export type PendingReplacementMode = 'replace' | 'append'
export type PendingReplacementOutcome = 'accepted' | 'discarded'

export interface PendingReplacement {
  from: number
  to: number
  text: string
  mode: PendingReplacementMode
}

interface PendingReplacementPluginState {
  pending: PendingReplacement | null
  ended?: { pending: PendingReplacement; outcome: PendingReplacementOutcome }
}

type PendingReplacementMeta =
  | { type: 'start'; from: number; to: number; mode: PendingReplacementMode }
  | { type: 'append'; text: string }
  | { type: 'accept' }
  | { type: 'discard' }

const pendingReplacementEffect = Transaction.Effect.define<PendingReplacementMeta>({
  name: 'meowdown-pending-replacement',
})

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

const pendingReplacementField = GardState.Field.define<PendingReplacementPluginState>({
  name: 'meowdown-pending-replacement',
  create: () => ({ pending: null }),
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(pendingReplacementEffect)) {
        return applyMeta(effect.value, value)
      }
    }
    if (tr.docChanged && value.pending) {
      const from = tr.changes.mapPos(value.pending.from, 1)
      const to = tr.changes.mapPos(value.pending.to, -1)
      const clampedFrom = Math.min(from, to)
      const clampedTo = Math.max(from, to)
      const sourceGone = clampedFrom >= clampedTo
      if (sourceGone && value.pending.mode === 'replace') {
        return { pending: null, ended: { pending: value.pending, outcome: 'discarded' } }
      }
      return { pending: { ...value.pending, from: clampedFrom, to: clampedTo } }
    }
    return value
  },
})

export function getPendingReplacement(state: GardState): PendingReplacement | null {
  return state.field(pendingReplacementField, false)?.pending ?? null
}

const pendingReplacementDeco = Decoration.Range.wrapper('span', {
  attributes: { class: PENDING_REPLACEMENT_CLASS },
})

export interface StartPendingReplacementOptions extends PositionRange {
  mode: PendingReplacementMode
}

export function startPendingReplacement(options: StartPendingReplacementOptions): Command {
  return (wg: Wordgard) => {
    const { from, to, mode } = options
    if (from < 0 || to > wg.state.doc.length || from > to) return false
    if (from === to && mode === 'replace') return false
    wg.dispatch({
      effects: pendingReplacementEffect.of({ type: 'start', from, to, mode }),
    })
    return true
  }
}

export function appendPendingReplacementText(text: string): Command {
  return (wg: Wordgard) => {
    if (!getPendingReplacement(wg.state)) return false
    wg.dispatch({
      effects: pendingReplacementEffect.of({ type: 'append', text }),
    })
    return true
  }
}

export function discardPendingReplacement(): Command {
  return (wg: Wordgard) => {
    if (!getPendingReplacement(wg.state)) return false
    wg.dispatch({
      effects: pendingReplacementEffect.of({ type: 'discard' }),
    })
    return true
  }
}

export interface AcceptPendingReplacementOptions {
  mode?: PendingReplacementMode | undefined
}

export function acceptPendingReplacement(options: AcceptPendingReplacementOptions = {}): Command {
  return (wg: Wordgard) => {
    const { state } = wg
    const pending = getPendingReplacement(state)
    if (!pending || !pending.text.trim()) return false

    const mode = options.mode ?? pending.mode
    const parsed = markdownToDoc(pending.text, { schema: state.schema })

    if (mode === 'append') {
      const $to = state.doc.resolve(pending.to)
      const insertPos = $to.depth >= 1 ? $to.parentAt(1).after : state.doc.length
      const slice = Slice.of(parsed.content)
      wg.dispatch({
        changes: { from: insertPos, to: insertPos, fit: slice },
        effects: pendingReplacementEffect.of({ type: 'accept' }),
        selection: (cx, changes) => GardSelection.near(cx, changes.mapPos(insertPos, 1), -1, -1),
        scrollIntoView: true,
      })
      return true
    }

    const $from = state.doc.resolve(pending.from)
    const $to = state.doc.resolve(pending.to)
    const first = parsed.content.length === 1 ? parsed.content[0] : null
    if (
      first != null &&
      first.isPlot &&
      first.type === MeowdownParagraph.type &&
      $from.parent.start === $to.parent.start &&
      $from.parent.node.isTextblock
    ) {
      wg.dispatch({
        changes: { from: pending.from, to: pending.to, insert: first.content },
        effects: pendingReplacementEffect.of({ type: 'accept' }),
        selection: (cx, changes) => GardSelection.near(cx, changes.mapPos(pending.to, 1), -1, -1),
        scrollIntoView: true,
      })
      return true
    }

    wg.dispatch({
      changes: { from: pending.from, to: pending.to, fit: Slice.of(parsed.content) },
      effects: pendingReplacementEffect.of({ type: 'accept' }),
      selection: (cx, changes) => GardSelection.near(cx, changes.mapPos(pending.to, 1), -1, -1),
      scrollIntoView: true,
    })
    return true
  }
}

function definePendingReplacementKeymap(): GardState.Extension {
  const accept = acceptPendingReplacement()
  const discard = discardPendingReplacement()
  return defineKeymap({
    'Mod-Enter': (wg) => accept(wg, null),
    Escape: (wg) => discard(wg, null),
  })
}

export function definePendingReplacement(): GardState.Extension {
  return union(
    pendingReplacementField,
    Decoration.Range.source.of(
      guardDecorations((state) => {
        const pending = getPendingReplacement(state)
        if (!pending || pending.from >= pending.to) return Decoration.Range.none
        return Decoration.Range.set([[pendingReplacementDeco, pending.from, pending.to]])
      }, Decoration.Range.none),
    ),
    definePendingReplacementKeymap(),
  )
}

export type PendingReplacementEvent =
  | { type: 'update'; pending: PendingReplacement }
  | { type: 'ended'; pending: PendingReplacement; outcome: PendingReplacementOutcome }

export type PendingReplacementHandler = (event: PendingReplacementEvent) => void

export function definePendingReplacementHandler(
  handler: PendingReplacementHandler,
): GardState.Extension {
  return Wordgard.updateListener.of((update) => {
    const prev = update.startState.field(pendingReplacementField, false)
    const next = update.state.field(pendingReplacementField, false)
    if (!next || prev === next) return
    try {
      if (next.pending) {
        if (next.pending !== prev?.pending) {
          handler({ type: 'update', pending: next.pending })
        }
      } else if (next.ended && next.ended !== prev?.ended) {
        handler({ type: 'ended', pending: next.ended.pending, outcome: next.ended.outcome })
      }
    } catch (error) {
      reportError(error)
    }
  })
}
