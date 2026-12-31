import { ChangeSet, Plot, type Node, type Pos, type Token } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

import { PENDING_REPLACEMENT_CLASS } from '../class-names.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'
import { guardDecorations } from '../utils/guard-extension.ts'
import type { PositionRange } from '../utils/range.ts'

import { isNodeOfType } from './node-names.ts'
import { LineBreak } from './schema.ts'
import { deleteTableEdgeRange } from './table-edge-selection.ts'
import { findCell } from './table-utils.ts'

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

interface PendingReplacementState {
  readonly pending: PendingReplacement | null
  /**
   * The replacement that ended last and how. Lets watchers distinguish an
   * accept from a discard without re-deriving it from the document.
   */
  readonly ended?: {
    readonly pending: PendingReplacement
    readonly outcome: PendingReplacementOutcome
  }
}

type PendingReplacementAction =
  | { type: 'start'; from: number; to: number; mode: PendingReplacementMode }
  | { type: 'append'; text: string }
  | { type: 'accept' }
  | { type: 'discard' }

const pendingReplacementEffect =
  /* @__PURE__ */ Transaction.Effect.define<PendingReplacementAction>({
    name: 'meowdown-pending-replacement',
  })

const pendingDecoration = /* @__PURE__ */ Decoration.Range.wrapper('span', {
  attributes: { class: PENDING_REPLACEMENT_CLASS },
  rank: 99,
})

function applyAction(
  action: PendingReplacementAction,
  value: PendingReplacementState,
): PendingReplacementState {
  const { pending } = value
  switch (action.type) {
    case 'start':
      return { pending: { from: action.from, to: action.to, mode: action.mode, text: '' } }
    case 'append':
      return pending ? { pending: { ...pending, text: pending.text + action.text } } : value
    case 'accept':
      return pending ? { pending: null, ended: { pending, outcome: 'accepted' } } : value
    case 'discard':
      return pending ? { pending: null, ended: { pending, outcome: 'discarded' } } : value
  }
}

// Other document changes (typing) remap the staged range. Insertions at the
// edges stay outside the range; a replace stage whose source content is deleted
// or collapsed away is discarded.
function mapPending(value: PendingReplacementState, changes: ChangeSet): PendingReplacementState {
  const { pending } = value
  if (!pending) return value
  const start = changes.mapPos(pending.from, 1)
  const end = changes.mapPos(pending.to, -1)
  const from = Math.min(start, end)
  const to = Math.max(start, end)
  const isSourceDeleted =
    changes.mapPos(pending.from, 1, 'after') == null &&
    changes.mapPos(pending.to, -1, 'before') == null
  if ((isSourceDeleted || from >= to) && pending.mode === 'replace') {
    return { pending: null, ended: { pending, outcome: 'discarded' } }
  }
  return { pending: { ...pending, from, to } }
}

const pendingReplacementField: GardState.Field<PendingReplacementState> =
  /* @__PURE__ */ GardState.Field.define<PendingReplacementState>({
    name: 'meowdown-pending-replacement',
    create: () => ({ pending: null }),
    update: (value, transaction) => {
      const effects = transaction.effects.filter((effect) => effect.is(pendingReplacementEffect))
      if (effects.length > 0) {
        return effects.reduce((current, effect) => applyAction(effect.value, current), value)
      }
      return transaction.docChanged ? mapPending(value, transaction.changes) : value
    },
    provide: (field) => {
      return Decoration.Range.source.of(
        guardDecorations('decorate the pending replacement', (state) => {
          const { pending } = state.field(field)
          if (!pending || pending.from >= pending.to) return Decoration.Range.none
          return Decoration.Range.set([[pendingDecoration, pending.from, pending.to]])
        }),
      )
    },
  })

/**
 * The active pending replacement, or null when there is none.
 */
export function getPendingReplacement(state: GardState): PendingReplacement | null {
  return state.field(pendingReplacementField, false)?.pending ?? null
}

/**
 * Options for the `startPendingReplacement` command.
 */
export interface StartPendingReplacementOptions extends PositionRange {
  mode: PendingReplacementMode
}

function startPendingReplacement(options: StartPendingReplacementOptions): EditorCommand {
  return (state, dispatch) => {
    const { from, to, mode } = options
    if (from < 0 || to > state.doc.contentLength || from > to) return false
    if (from === to && mode === 'replace') return false
    dispatch?.({ effects: pendingReplacementEffect.of({ type: 'start', from, to, mode }) })
    return true
  }
}

function appendPendingReplacementText(text: string): EditorCommand {
  return (state, dispatch) => {
    if (!getPendingReplacement(state)) return false
    dispatch?.({ effects: pendingReplacementEffect.of({ type: 'append', text }) })
    return true
  }
}

function discardPendingReplacement(): EditorCommand {
  return (state, dispatch) => {
    if (!getPendingReplacement(state)) return false
    dispatch?.({ effects: pendingReplacementEffect.of({ type: 'discard' }) })
    return true
  }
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
 * Insert `blocks` after the top-level block that contains `position`.
 */
function appendBlocks(doc: Plot.Doc, position: number, blocks: Plot.Doc): Transaction.Spec {
  let blockEnd = 0
  for (const block of doc.content) {
    blockEnd += block.length
    if (blockEnd >= position) break
  }
  return {
    changes: { from: blockEnd, insert: blocks.content },
    selection: (context) => {
      return GardSelection.near(context, blockEnd + blocks.contentLength, -1, -1)
    },
  }
}

function replaceWithInline(from: number, to: number, paragraph: Plot): Transaction.Spec {
  return {
    changes: { from, to, insert: paragraph.content },
    selection: { anchor: from + paragraph.contentLength },
  }
}

/**
 * The inline content of every textblock in `blocks`, with a line break between
 * two textblocks.
 */
function joinTextblocks(blocks: Plot.Doc): Node[] {
  const content: Node[] = []
  blocks.iterate((node) => {
    if (!node.isPlot || !node.isTextblock) return true
    if (node.contentLength === 0) return false
    if (content.length > 0) content.push(LineBreak)
    content.push(...node.content)
    return false
  })
  return content
}

/**
 * Replace a range that starts in a table cell. A cell holds only inline content,
 * so the blocks join into one text. The other cells in the range become empty.
 */
function replaceInCell(from: Pos, to: Pos, blocks: Plot.Doc): Transaction.Spec {
  const content = joinTextblocks(blocks)
  const length = content.reduce((total, node) => total + node.length, 0)
  const deletion = deleteTableEdgeRange(from, to, true)
  const insertion = ChangeSet.create(deletion.apply(from.doc), { from: from.pos, insert: content })
  return {
    changes: deletion.compose(insertion),
    selection: GardSelection.cursor(from.pos + length),
  }
}

/**
 * Replace the range with `blocks`. A textblock that the range cuts keeps its
 * remaining text in its own block; a textblock that the range covers is
 * replaced as a whole.
 */
function replaceWithBlocks(
  doc: Plot.Doc,
  { from, to }: PositionRange,
  blocks: Plot.Doc,
): Transaction.Spec {
  const start = doc.resolve(from)
  const end = doc.resolve(to)
  const startBlock = start.textblockParent
  const endBlock = end.textblockParent
  const startContainer = startBlock ? startBlock.parent : start.parent
  const endContainer = endBlock ? endBlock.parent : end.parent
  const canHoldBlocks =
    startContainer != null &&
    startContainer.start === endContainer?.start &&
    blocks.content.every((block) => doc.schema.canContain(startContainer.type, block.type))
  if (!canHoldBlocks) {
    return {
      changes: { from, to, fit: blocks.content },
      selection: (context, changes) => GardSelection.near(context, changes.mapPos(to, 1), -1, -1),
    }
  }

  const tokens: Token[] = [...blocks.content]
  const keepsStart = startBlock != null && from > startBlock.start
  const keepsEnd = endBlock != null && to < endBlock.end
  if (keepsStart) tokens.unshift(Plot.End)
  if (keepsEnd) tokens.push(endBlock.node.tag)
  const changeFrom = startBlock && !keepsStart ? startBlock.before : from
  const changeTo = endBlock && !keepsEnd ? endBlock.after : to
  const blocksEnd = changeFrom + (keepsStart ? 1 : 0) + blocks.contentLength
  return {
    changes: { from: changeFrom, to: changeTo, insert: tokens },
    selection: (context) => GardSelection.near(context, blocksEnd, -1, -1),
  }
}

function createReplacement(
  doc: Plot.Doc,
  { from, to }: PositionRange,
  parsed: Plot.Doc,
): Transaction.Spec {
  const textblock = doc.resolve(from).textblockParent
  const isInTextblock = textblock?.start === doc.resolve(to).textblockParent?.start
  const block = parsed.content.length === 1 ? parsed.content[0] : undefined
  // A single-paragraph result inside one textblock stays inline, so a
  // sentence-level fix does not split the surrounding paragraph.
  if (textblock && isInTextblock && block?.isPlot && isNodeOfType(block, 'paragraph')) {
    return replaceWithInline(from, to, block)
  }
  if (findCell(doc.resolve(from))) return replaceInCell(doc.resolve(from), doc.resolve(to), parsed)
  return replaceWithBlocks(doc, { from, to }, parsed)
}

function acceptPendingReplacement(options: AcceptPendingReplacementOptions = {}): EditorCommand {
  return (state, dispatch) => {
    const pending = getPendingReplacement(state)
    if (!pending || !pending.text.trim()) return false
    if (dispatch) {
      const mode = options.mode ?? pending.mode
      const parsed = markdownToDoc(pending.text)
      const spec =
        mode === 'append'
          ? appendBlocks(state.doc, pending.to, parsed)
          : createReplacement(state.doc, pending, parsed)
      dispatch({
        ...spec,
        effects: pendingReplacementEffect.of({ type: 'accept' }),
        scrollIntoView: true,
      })
    }
    return true
  }
}

export const pendingReplacementCommands = {
  startPendingReplacement,
  appendPendingReplacementText,
  acceptPendingReplacement,
  discardPendingReplacement,
}

/**
 * Accept on Mod-Enter and discard on Escape, only while a replacement is
 * pending. The high precedence puts Escape before the selection collapse.
 */
function definePendingReplacementKeymap(): GardState.Extension {
  return GardState.prec.high(
    defineKeymap({
      'Mod-Enter': acceptPendingReplacement(),
      Escape: discardPendingReplacement(),
    }),
  )
}

/**
 * The pending-replacement primitive: staged Markdown over a source range,
 * previewed without touching the document. `startPendingReplacement` stages a
 * range (restarting resets the accumulated text, which is how a retry begins),
 * `appendPendingReplacementText` accumulates streamed text,
 * `acceptPendingReplacement` applies the result as one transaction (inline
 * when a single-paragraph result lands inside one textblock, as blocks
 * otherwise) and `discardPendingReplacement` clears the stage without a
 * document change. Other edits remap the staged range; a replace stage whose
 * source range is deleted is discarded.
 */
export function definePendingReplacement(): GardState.Extension {
  return [pendingReplacementField, definePendingReplacementKeymap()]
}

/**
 * A pending-replacement change: text/range updates, or how the stage ended.
 */
export type PendingReplacementEvent =
  | { type: 'update'; pending: PendingReplacement }
  | { type: 'ended'; pending: PendingReplacement; outcome: PendingReplacementOutcome }

export type PendingReplacementHandler = (event: PendingReplacementEvent) => void

/**
 * Watches pending-replacement state and reports changes, so a UI layer can
 * render the preview and know whether the stage was accepted or discarded.
 */
export function definePendingReplacementHandler(
  handler: PendingReplacementHandler,
): GardState.Extension {
  return Wordgard.transactionListener.of((transactions) => {
    for (const { startState, state } of transactions) {
      const prev = startState.field(pendingReplacementField, false)
      const next = state.field(pendingReplacementField, false)
      if (!next || prev === next) continue
      try {
        if (next.pending) {
          handler({ type: 'update', pending: next.pending })
        } else if (next.ended && next.ended !== prev?.ended) {
          handler({ type: 'ended', ...next.ended })
        }
      } catch (error) {
        reportError(error)
      }
    }
  })
}
