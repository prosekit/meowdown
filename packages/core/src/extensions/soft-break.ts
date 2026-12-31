import { insertLineBreak, splitTextblock, type Command } from 'wordgard/command'
import { Node, type Pos } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

import { defineKeymap, union } from '../editor.ts'
import { Cell, HeaderCell, MeowdownParagraph, isLineBreakLeaf } from '../schema/index.ts'

import { exitCodeBlockAtEnd } from './code-block-exit.ts'
import { splitList } from './list.ts'

function canHoldSoftBreak(pos: Pos): boolean {
  const block = pos.textblockParent
  if (!block || block.type !== MeowdownParagraph.type) return false
  const container = block.parent
  if (!container) return true
  return container.type !== Cell.type && container.type !== HeaderCell.type
}

function isAfterLineBreak(pos: Pos): boolean {
  const before = pos.nodeBefore
  return before != null && isLineBreakLeaf(before)
}

function isBeforeLineBreak(pos: Pos): boolean {
  const after = pos.nodeAfter
  return after != null && isLineBreakLeaf(after)
}

const splitPendingSoftBreak: Command.Pure = (target) => {
  const { state } = target
  if (!state.selection.isCursor) return false
  const pos = state.sel.from
  if (!canHoldSoftBreak(pos)) return false

  const inFront = isAfterLineBreak(pos)
  if (!inFront && !isBeforeLineBreak(pos)) return false

  const splitSpec = splitList()(target, null) || splitTextblock(state)
  if (!splitSpec) return false

  const tr = state.update(splitSpec)
  const breakPos = inFront ? pos.pos - 1 : pos.pos
  const side = inFront ? -1 : 1
  const from = tr.changes.mapPos(breakPos, side)
  const to = tr.changes.mapPos(breakPos + 1, side)

  return {
    changes: tr.changes.compose(
      tr.newDoc.length >= to ? tr.state.update({ changes: { from, to } }).changes : tr.changes,
    ),
    selection: tr.newSelection.map(tr.state.update({ changes: { from, to } }).changes, tr.state),
    scrollIntoView: true,
    userEvent: 'split',
  }
}

/**
 * Insert a markdown soft line break at the caret (`LineBreak` leaf).
 * In a code block it inserts a line break; on a caret already beside a line
 * break in a paragraph it splits the block instead so a paragraph cannot hold a
 * blank line.
 */
export const insertSoftBreak: Command.Pure = (target) => {
  const { state } = target
  const pos = state.sel.from
  const block = pos.textblockParent
  if (block?.type.hasRole(Node.Role.Code)) {
    return insertLineBreak(target, null)
  }
  const split = splitPendingSoftBreak(target, null)
  if (split) return split
  if (!canHoldSoftBreak(pos)) return false
  return insertLineBreak(target, null)
}

export function defineSoftBreak(): GardState.Extension {
  return union(
    defineKeymap({
      'Shift-Enter': (wg) => exitCodeBlockAtEnd(wg, null) || insertSoftBreak(wg, null),
    }),
  )
}
