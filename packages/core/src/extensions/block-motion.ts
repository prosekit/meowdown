import { Command, moveByLine, moveByUnit, moveByWord, moveToLineSide } from 'wordgard/command'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { getMotionDirection, type MotionName } from './atom-mark-navigation.ts'
import { findNextBlockCaret } from './native-geometry.ts'

interface Motion<Name extends string> {
  dir: Name
  extend?: boolean
}

function createSelect(
  selection: GardSelection,
  next: GardSelection,
  extend: boolean,
): Transaction.Spec {
  return {
    selection: extend
      ? GardSelection.range(selection.anchor, next.head, next.headSide, next.goalColumn)
      : next,
    scrollIntoView: true,
    userEvent: 'select',
  }
}

// The default handler moves to the document edge when no line follows. That edge
// can be in a block that is not visible.
const moveByVisibleLine: Command<Motion<'up' | 'down'>> = (view, { dir, extend = false }) => {
  const { state } = view
  const { selection } = state
  const forward = dir === 'down'
  let start: GardSelection
  if (selection instanceof GardSelection.Node) {
    const edge = forward ? selection.to : selection.from
    const beside = GardSelection.near(state, edge, forward ? -1 : 1)
    if (!extend && !state.doc.resolve(beside.head).textblockParent) return false
    start = GardSelection.cursor(edge, undefined, selection.goalColumn)
  } else if (selection instanceof GardSelection.Text) {
    const { from, to, directional } = selection
    start = directional
      ? selection
      : forward
        ? GardSelection.range(from, to)
        : GardSelection.range(to, from)
  } else {
    return false
  }
  const next = view.moveVertically(start, forward, 0, !extend)
  return next ? createSelect(start, next, extend) : true
}

/**
 * Where a horizontal motion that leaves its textblock lands when the next
 * textblock is not visible, as the source of a rendered formula.
 */
function skipHiddenBlock(
  view: Wordgard,
  target: GardSelection | null,
  forward: boolean,
  extend: boolean,
): Transaction.Spec | boolean {
  const { state } = view
  const { selection } = state
  const block = state.sel.head.textblockParent
  if (!block || !target || (target.head >= block.start && target.head <= block.end)) return false
  const next = findNextBlockCaret(
    view,
    forward ? block.end : block.start,
    forward,
    !extend,
    undefined,
  )
  if (!next) return true
  const isPassed = forward ? next.head > target.head : next.head < target.head
  return isPassed ? createSelect(selection, next, extend) : false
}

const moveByVisibleUnit: Command<Motion<MotionName>> = (view, { dir, extend = false }) => {
  const { state } = view
  const { selection } = state
  if (!(selection instanceof GardSelection.Text) || (!selection.empty && !extend)) return false
  const forward = getMotionDirection(state, dir) === 1
  return skipHiddenBlock(view, selection.nextNormalCursor(state, forward), forward, extend)
}

const moveByVisibleWord: Command<Motion<'left' | 'right'>> = (view, { dir, extend = false }) => {
  const { state } = view
  const forward = getMotionDirection(state, dir) === 1
  return skipHiddenBlock(view, state.selection.skipWord(state, forward), forward, extend)
}

// From a selected block, the line is the one below it.
const moveToSideOfNextLine: Command<Motion<MotionName>> = (view, { dir, extend = false }) => {
  const { state } = view
  const { selection } = state
  if (!(selection instanceof GardSelection.Node) || extend) return false
  const line = findNextBlockCaret(view, selection.to, true, false, undefined)
  const next = line && view.moveToLineBoundary(line, getMotionDirection(state, dir) === 1)
  return next ? createSelect(selection, next, false) : false
}

/**
 * Keep the caret in blocks that are visible when it leaves its textblock.
 */
export function defineBlockMotion(): GardState.Extension {
  return GardState.prec.low([
    Command.handler(moveByLine, moveByVisibleLine),
    Command.handler(moveByUnit, moveByVisibleUnit),
    Command.handler(moveByWord, moveByVisibleWord),
    Command.handler(moveToLineSide, moveToSideOfNextLine),
  ])
}
