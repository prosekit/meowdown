import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { getIsComposing } from '../utils/composition.ts'
import { isAfterLineBreak, isBeforeLineBreak } from '../utils/line-break.ts'
import type { PositionRange } from '../utils/range.ts'
import { hasPointerSelectionTransaction } from '../utils/transaction.ts'

import {
  getHiddenRunAround,
  getMarkTextblockRange,
  getRestPosition,
  isHiddenChar,
} from './hidden-run.ts'
import { getMarksAfter } from './inline-query.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { getRevealedRanges } from './mark-mode.ts'
import { ATOM_SOURCE_MARK_NAMES, isMarkOfType, isMarkOfTypes } from './mark-names.ts'
import { getMarkRangeStrictlyAround } from './mark-range.ts'

interface Endpoints {
  anchor: number
  head: number
}

// The edge a caret found inside `range` belongs on. Keyboard motion and
// programmatic jumps leave in the travel direction; a pointer takes the edge it
// landed nearest, the same split `getRestPosition` makes for hidden runs.
function getUnitEdge(
  range: PositionRange,
  oldPos: number,
  newPos: number,
  isPointer: boolean,
): number {
  if (isPointer) return newPos - range.from <= range.to - newPos ? range.from : range.to
  return newPos >= oldPos ? range.to : range.from
}

function normalizeCaret(
  state: GardState,
  oldHead: number,
  head: number,
  isPointer: boolean,
): number {
  const unit = getMarkRangeStrictlyAround(state, head, ATOM_SOURCE_MARK_NAMES)
  const outside = unit ? getUnitEdge(unit, oldHead, head, isPointer) : head
  if (getMarkMode(state) !== 'hide') return outside
  return getRestPosition(state, oldHead, outside, isPointer)
}

// Move both ends outward to the edges of the ranges that `findRange` returns.
function expandRange(
  { anchor, head }: Endpoints,
  findRange: (pos: number) => PositionRange | undefined,
): Endpoints {
  const isForward = anchor <= head
  const from = isForward ? anchor : head
  const to = isForward ? head : anchor
  const nextFrom = findRange(from)?.from ?? from
  const nextTo = findRange(to)?.to ?? to
  return isForward ? { anchor: nextFrom, head: nextTo } : { anchor: nextTo, head: nextFrom }
}

function normalizeRange(state: GardState, range: Endpoints, isPointer: boolean): Endpoints {
  let result = range
  if (isPointer) {
    // Only a dragged range grows to whole units. Find deliberately selects
    // text inside a unit's source so it can highlight and replace it.
    result = expandRange(result, (pos) => {
      return getMarkRangeStrictlyAround(state, pos, ATOM_SOURCE_MARK_NAMES)
    })
  }
  if (getMarkMode(state) === 'hide') {
    result = expandRange(result, (pos) => getHiddenRunAround(state, pos))
  }
  return result
}

// Whether the character after `pos` renders at font-size 0.
function isCollapsedChar(state: GardState, pos: number): boolean {
  const marks = getMarksAfter(state, pos)
  if (marks.some((mark) => isMarkOfTypes(mark, ATOM_SOURCE_MARK_NAMES))) return true
  if (getMarkMode(state) === 'show') return false
  if (!isHiddenChar(state, pos) && !marks.some((mark) => isMarkOfType(mark, 'mdMath'))) {
    return false
  }
  return !getRevealedRanges(state).some((range) => range.from <= pos && pos < range.to)
}

// Wordgard draws the caret with the box of the character on `side` of the
// position, so the side must point at a character that has a box.
function getVisibleSide(state: GardState, pos: number, side: -1 | 1): -1 | 1 {
  const textblock = getMarkTextblockRange(state, pos)
  if (!textblock || pos === textblock.from || pos === textblock.to) return side
  const hasCollapsedBefore = isCollapsedChar(state, pos - 1)
  const hasCollapsedAfter = isCollapsedChar(state, pos)
  if (hasCollapsedBefore === hasCollapsedAfter) return side
  const resolved = state.doc.resolve(pos)
  if (hasCollapsedBefore) return isBeforeLineBreak(resolved) ? side : 1
  return isAfterLineBreak(resolved) ? side : -1
}

// `GardSelection.Text.map` in wordgard 0.8.0 puts the anchor of every mapped
// range before the head, so a transaction without a selection, such as a focus
// change, turns a backward selection around.
// TODO: Remove when Wordgard fixes this.
function keepDirection(transaction: Transaction, selection: GardSelection.Text): Endpoints {
  const { anchor, head } = selection
  const { startState } = transaction
  if (transaction.selection || startState.selection.anchor <= startState.selection.head) {
    return { anchor, head }
  }
  return { anchor: Math.max(anchor, head), head: Math.min(anchor, head) }
}

function normalizeSelection(transaction: Transaction): Transaction.Spec | null {
  // The DOM selection belongs to the input method during a composition.
  if (getIsComposing()) return null
  const state = transaction.state
  const selection = state.selection
  if (!(selection instanceof GardSelection.Text)) return null
  const isPointer = hasPointerSelectionTransaction([transaction])
  let { anchor, head } = keepDirection(transaction, selection)
  if (selection.empty) {
    anchor = head = normalizeCaret(
      state,
      transaction.startState.selection.head,
      selection.head,
      isPointer,
    )
  } else {
    ;({ anchor, head } = normalizeRange(state, { anchor, head }, isPointer))
  }
  const headSide = getVisibleSide(state, head, selection.headSide)
  if (anchor === selection.anchor && head === selection.head && headSide === selection.headSide) {
    return null
  }
  const { goalColumn, marks, directional } = selection
  return {
    selection: GardSelection.Text.create({
      anchor,
      head,
      headSide,
      goalColumn,
      marks,
      directional,
    }),
    sequential: true,
  }
}

/**
 * Keep the selection on positions that the user can see, whatever moved it:
 * arrow keys, clicks, vertical motion, Home/End, shift-extension, undo, or a
 * programmatic selection.
 *
 * - A caret never rests inside the hidden source of an atom unit. Every write
 *   from inside dissolves the unit.
 * - In hide mode, a caret never rests inside a hidden run. Keyboard motion
 *   continues through a run interior in the travel direction; a pointer caret
 *   snaps to the unit's outer edge; a range selection expands outward so it
 *   never cuts a run in half.
 * - The side of the head points at a visible character.
 */
export function defineCaretNormalization(): GardState.Extension {
  return Transaction.extender.of((transaction) => {
    try {
      return normalizeSelection(transaction)
    } catch (error) {
      console.error('[meowdown] failed to normalize the selection:', error)
      return null
    }
  })
}
