import { deleteSelection } from 'wordgard/command'
import { Plot, type ChangeSet, type Leaf, type Pos, type Token } from 'wordgard/doc'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'

import { getHiddenRunAfter, getHiddenRunBefore } from './hidden-run.ts'
import {
  getIndexAt,
  getSharedDepth,
  isBlockContainer,
  isWholeDocSelected,
  ListTransform,
} from './list-transform.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { Paragraph } from './schema.ts'
import { deleteTableEdgeRange, isTableEdgeRange } from './table-edge-selection.ts'
import { findCell } from './table-utils.ts'

/**
 * The two ends of a text selection that starts and ends in different blocks.
 */
function getCrossBlockEnds(state: GardState): [from: Pos, to: Pos] | undefined {
  const { selection } = state
  const { from, to } = state.sel
  if (!(selection instanceof GardSelection.Text) || isWholeDocSelected(state)) return undefined
  if (!from.parent.node.isTextblock || !to.parent.node.isTextblock) return undefined
  if (from.parent.start === to.parent.start) return undefined
  const shared = getSharedDepth(from, to.pos)
  for (const pos of [from, to]) {
    for (let depth = shared; depth < pos.depth; depth++) {
      if (!isBlockContainer(pos.parentAt(depth).node)) return undefined
    }
  }
  return [from, to]
}

function isAtStartOf(pos: Pos, depth: number): boolean {
  return pos.pos - pos.parentAt(depth).start === pos.depth - depth
}

function isAtEndOf(pos: Pos, depth: number): boolean {
  return pos.parentAt(depth).end - pos.pos === pos.depth - depth
}

/**
 * Move a position out of every plot that it is at the start of.
 */
function moveBeforePlots(pos: Pos): Pos {
  let result = pos
  while (result.depth > 0 && result.pos === result.parent.start) {
    result = pos.doc.resolve(result.parent.before)
  }
  return result
}

/**
 * Remove everything between two block boundaries. What follows `to` stays at its
 * depth, inside the plots around `from`.
 */
function deleteBlocksBetween(from: Pos, to: Pos): ChangeSet.Spec {
  const insert: Token[] = []
  for (let depth = from.depth; depth > to.depth; depth--) insert.push(Plot.End)
  for (let depth = from.depth + 1; depth <= to.depth; depth++) insert.push(to.parentAt(depth).tag)
  return { from: from.pos, to: to.pos, insert }
}

/**
 * Join the end of the block at `to` to the start of the block at `from`. What
 * follows the block at `to` stays at its depth, inside the plots around `from`.
 */
function createJoin(from: Pos, to: Pos): ChangeSet.Spec {
  const { after } = to.parent
  const insert: Token[] = []
  for (let depth = from.depth; depth > to.depth; depth--) insert.push(Plot.End)

  // The plots around `to` that have no counterpart around `from`.
  let end = after
  for (let depth = to.depth - 1; depth >= from.depth; depth--) {
    const plot = to.parentAt(depth)
    if (insert.length === 0 && plot.end === end) end++
    else insert.unshift(plot.tag)
  }
  return [
    { from: from.pos, to: to.pos },
    { from: after, to: end, insert },
  ]
}

function createDeletion(from: Pos, to: Pos): ChangeSet.Spec {
  const shared = getSharedDepth(from, to.pos)
  const startsAtStart = from.pos === from.parent.start

  // From the start of a block to the start of another block: keep the second one.
  if (startsAtStart && to.pos === to.parent.start) {
    return deleteBlocksBetween(moveBeforePlots(from), moveBeforePlots(to))
  }

  const isSiblings = from.depth === to.depth && from.depth === shared + 1
  if (!isSiblings && isAtStartOf(from, shared) && isAtEndOf(to, shared)) {
    // The range covers a whole container. Delete it with every ancestor that it fills.
    let depth = shared
    while (depth > 0 && from.parentAt(depth - 1).content.length === 1) depth--
    const container = from.parentAt(depth)
    return depth > 0
      ? { from: container.before, to: container.after }
      : { from: container.start, to: container.end, insert: [Paragraph.create()] }
  }

  if (isAtStartOf(from, shared + 1) && !isAtEndOf(to, shared + 1)) {
    return deleteBlocksBetween(from.doc.resolve(from.parentAt(shared + 1).before), to)
  }
  return createJoin(from, to)
}

/**
 * Whether the selection is text with an end in a table that does not contain the
 * other end.
 */
export function isTableEdgeSelection({ selection, sel }: GardState): boolean {
  return selection instanceof GardSelection.Text && isTableEdgeRange(sel.from, sel.to)
}

/**
 * Delete a selection that starts and ends in different blocks. The Wordgard
 * `deleteSelection` keeps the text of the last block when the two blocks have
 * different depths, and it removes the cells of a table.
 */
function deleteCrossBlockSelection(state: GardState): ListTransform | undefined {
  if (isTableEdgeSelection(state)) {
    const { from, to } = state.sel
    const transform = new ListTransform(state)
    const getEnd = transform.track(to.pos)
    transform.change(deleteTableEdgeRange(from, to, false))
    const removesFirstBlock = !findCell(from) && from.pos === from.parent.start
    transform.selection = GardSelection.cursor(removesFirstBlock ? getEnd() : from.pos)
    return transform
  }
  const ends = getCrossBlockEnds(state)
  if (!ends) return undefined
  const [from, to] = ends
  const transform = new ListTransform(state)
  const getPosition = transform.track(to.pos)
  transform.change(createDeletion(from, to))
  const position = getPosition()
  if (transform.doc.resolve(position).parent.node.inlineContent) {
    transform.selection = GardSelection.cursor(position)
  } else {
    transform.selectNear(position)
  }
  return transform
}

/**
 * Replace a selection that starts and ends in different blocks with inline
 * content. The first block keeps its type and takes the rest of the last one.
 * Returns `undefined` for any other selection.
 */
export function replaceCrossBlockSelection(
  state: GardState,
  content: readonly Leaf[],
): Pick<Transaction.Spec, 'changes' | 'selection'> | undefined {
  const { from, to } = state.sel
  const isTableEdge = isTableEdgeSelection(state)
  if (!isTableEdge && !getCrossBlockEnds(state)) return undefined
  const transform = new ListTransform(state)
  transform.change(isTableEdge ? deleteTableEdgeRange(from, to, true) : createJoin(from, to))
  transform.change({ from: from.pos, insert: content })
  const length = content.reduce((total, leaf) => total + leaf.length, 0)
  transform.selection = GardSelection.cursor(from.pos + length, -1)
  return transform.toSpec()
}

/**
 * In hide mode, a deletion of the complete content of a styled run leaves its
 * two marker runs side by side. The caret goes before both of them.
 */
function findEmptiedRunStart(state: GardState): number | undefined {
  const { selection } = state
  if (!(selection instanceof GardSelection.Text) || getMarkMode(state) !== 'hide') return undefined
  const runBefore = getHiddenRunBefore(state, selection.from)
  const runAfter = getHiddenRunAfter(state, selection.to)
  return runBefore && runAfter ? runBefore.from : undefined
}

/**
 * Delete the selected content. Returns `false` when the selection is empty.
 */
export function createSelectionDeletion(state: GardState): Transaction.Spec | false {
  if (state.readOnly) return false
  const transform = deleteCrossBlockSelection(state)
  if (transform) return transform.toSpec({ userEvent: 'delete.selection', scrollIntoView: true })
  const deletion = deleteSelection(state)
  if (!deletion) return false
  const caret = findEmptiedRunStart(state)
  return caret == null ? deletion : { ...deletion, selection: GardSelection.cursor(caret) }
}

export const deleteSelectedContent: EditorCommand = (state, dispatch) => {
  const spec = createSelectionDeletion(state)
  if (!spec) return false
  dispatch?.(spec)
  return true
}

/**
 * Replace a selection that starts and ends in different blocks with a block break.
 */
export const splitSelectedBlocks: EditorCommand = (state, dispatch) => {
  const { from, to } = state.sel
  if (isTableEdgeSelection(state)) {
    const transform = new ListTransform(state)
    transform.change(deleteTableEdgeRange(from, to, true))
    transform.change({ from: from.pos, insert: [Plot.End, Paragraph] })
    transform.selection = GardSelection.cursor(from.pos + 2)
    dispatch?.(transform.toSpec({ userEvent: 'split.textblock', scrollIntoView: true }))
    return true
  }
  const transform = deleteCrossBlockSelection(state)
  if (!transform) return false
  if (dispatch) {
    const { pos, parent: block } = transform.from
    const atEnd = to.pos === to.parent.end
    transform.change({ from: pos, insert: [Plot.End, atEnd ? Paragraph : block.tag] })
    if (!atEnd && getIndexAt(from, from.depth) === 0 && from.pos === from.parent.start) {
      transform.change({ from: block.before, to: block.start, insert: [Paragraph] })
    }
    transform.selection = GardSelection.cursor(pos + 2)
    dispatch(transform.toSpec({ userEvent: 'split.textblock', scrollIntoView: true }))
  }
  return true
}
