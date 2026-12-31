import type { GardState } from 'wordgard/state'

import type { PositionRange } from '../utils/range.ts'

import type { InlineMark } from './inline-mark.ts'
import { getMarkRange, getMarksAfter, getMarksBefore } from './inline-query.ts'
import { findOwnPackMark } from './inline-runs.ts'
import { ATOM_MARK_NAMES, isMarkOfType, type MarkName } from './mark-names.ts'

/**
 * A continuous range of text that carries one mark.
 */
export interface MarkRange extends PositionRange {
  mark: InlineMark
}

function isInDocument(state: GardState, pos: number): boolean {
  return pos >= 0 && pos <= state.doc.contentLength
}

/**
 * Returns the run of the mark covering `pos`, or `undefined` when none covers
 * it. When a run ends and another starts at `pos`, the run to the right wins.
 * `predicate` narrows the match to marks it accepts, which is how a
 * caller picks one level out of a nested stack of the same mark.
 */
export function getMarkRangeAt(
  state: GardState,
  pos: number,
  markName: MarkName,
  predicate?: (mark: InlineMark) => boolean,
): MarkRange | undefined {
  if (!isInDocument(state, pos)) return

  const matches = (mark: InlineMark): boolean => {
    return isMarkOfType(mark, markName) && (!predicate || predicate(mark))
  }
  let marks = getMarksAfter(state, pos)
  let mark = marks.find(matches)
  let charPos = pos
  if (!mark) {
    marks = getMarksBefore(state, pos)
    mark = marks.find(matches)
    charPos = pos - 1
  }
  if (!mark) return

  // Two identical adjacent atom units carry equal atom marks, so expanding the
  // atom mark would run across both. The unit boundary comes from the innermost
  // pack instead, which `slot` keeps distinct.
  const pack = ATOM_MARK_NAMES.includes(markName) ? findOwnPackMark(marks) : undefined
  const range = getMarkRange(state, charPos, pack ?? mark)
  return range && { ...range, mark }
}

/**
 * Returns the run ending exactly at `pos`, the one immediately to its left.
 * Probes from inside the left neighbour (`pos - 1`): probing `pos` itself
 * cannot see that run when another run starts exactly there, because
 * `getMarkRangeAt` prefers the run to the right.
 */
export function getMarkRangeBefore(
  state: GardState,
  pos: number,
  markNames: readonly MarkName[],
): MarkRange | undefined {
  for (const name of markNames) {
    const range = getMarkRangeAt(state, pos - 1, name)
    if (range && range.to === pos) return range
  }
  return
}

/**
 * Returns the run starting exactly at `pos`, the one immediately to its right.
 * Checks the edge once per mark name: the first name to return any run may be
 * a mark of another name ending at `pos`, shadowing the one that starts there.
 */
export function getMarkRangeAfter(
  state: GardState,
  pos: number,
  markNames: readonly MarkName[],
): MarkRange | undefined {
  for (const name of markNames) {
    const range = getMarkRangeAt(state, pos, name)
    if (range && range.from === pos) return range
  }
  return
}

/**
 * Returns the run strictly containing `pos`, so the characters on both sides
 * of `pos` carry the mark. A run that only touches `pos` with one of its edges
 * does not count.
 */
export function getMarkRangeStrictlyAround(
  state: GardState,
  pos: number,
  markNames: readonly MarkName[],
): MarkRange | undefined {
  for (const name of markNames) {
    const range = getMarkRangeAt(state, pos, name)
    if (range && range.from < pos && pos < range.to) return range
  }
  return
}
