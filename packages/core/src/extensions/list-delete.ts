import { deleteSelection } from 'wordgard/command'
import { Plot, type ChangeSet, type Pos, type Token } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { fromWordgardCommand, type EditorCommand } from '../editor/command.ts'

import {
  getIndexAt,
  getSharedDepth,
  isBlockContainer,
  isWholeDocSelected,
  ListTransform,
} from './list-transform.ts'
import { Paragraph } from './schema.ts'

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
 * Delete a selection that starts and ends in different blocks. The Wordgard
 * `deleteSelection` keeps the text of the last block when the two blocks have
 * different depths.
 */
function deleteCrossBlockSelection(state: GardState): ListTransform | undefined {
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

const deleteOtherSelection: EditorCommand = /* @__PURE__ */ fromWordgardCommand(({ state }) => {
  return deleteSelection(state)
})

export const deleteSelectedContent: EditorCommand = (state, dispatch, view) => {
  const transform = deleteCrossBlockSelection(state)
  if (!transform) return deleteOtherSelection(state, dispatch, view)
  dispatch?.(transform.toSpec({ userEvent: 'delete.selection', scrollIntoView: true }))
  return true
}

/**
 * Replace a selection that starts and ends in different blocks with a block break.
 */
export const splitSelectedBlocks: EditorCommand = (state, dispatch) => {
  const transform = deleteCrossBlockSelection(state)
  if (!transform) return false
  if (dispatch) {
    const { from, to } = state.sel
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
