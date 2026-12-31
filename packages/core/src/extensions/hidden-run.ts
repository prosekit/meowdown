import type { GardState } from 'wordgard/state'

import type { PositionRange } from '../utils/range.ts'

import type { InlineMark } from './inline-mark.ts'
import { isInlineMarkTextblock } from './inline-mark-plugin.ts'
import { getMarkRange, getMarksAfter } from './inline-query.ts'
import { isMarkOfType, isMarkOfTypes, SYNTAX_MARK_NAMES } from './mark-names.ts'

export type HiddenRun = PositionRange

// Marks of the character occupying [pos, pos + 1), or undefined when that slot
// is outside the text of a textblock.
function getCharMarks(state: GardState, pos: number): readonly InlineMark[] | undefined {
  if (pos < 0 || pos + 1 > state.doc.contentLength) return
  return getMarksAfter(state, pos)
}

export function isHiddenChar(state: GardState, pos: number): boolean {
  const marks = getCharMarks(state, pos)
  if (marks == null) return false
  return marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))
}

/**
 * The content range of the textblock around `pos` when inline marks apply to
 * it, or undefined.
 */
export function getMarkTextblockRange(state: GardState, pos: number): PositionRange | undefined {
  if (pos < 0 || pos > state.doc.contentLength) return
  const textblock = state.doc.resolve(pos).textblockParent
  if (!textblock || !isInlineMarkTextblock(textblock.node)) return
  return { from: textblock.start, to: textblock.end }
}

/**
 * The maximal contiguous hidden run ending exactly at `pos`, or undefined.
 */
export function getHiddenRunBefore(state: GardState, pos: number): HiddenRun | undefined {
  const textblock = getMarkTextblockRange(state, pos)
  if (!textblock) return
  let from = pos
  while (from > textblock.from && isHiddenChar(state, from - 1)) from--
  return from < pos ? { from, to: pos } : undefined
}

/**
 * The maximal contiguous hidden run starting exactly at `pos`, or undefined.
 */
export function getHiddenRunAfter(state: GardState, pos: number): HiddenRun | undefined {
  const textblock = getMarkTextblockRange(state, pos)
  if (!textblock) return
  let to = pos
  while (to < textblock.to && isHiddenChar(state, to)) to++
  return to > pos ? { from: pos, to } : undefined
}

// A position is a hidden-run interior (never a caret rest position in hide
// mode) when the characters on both sides are hidden.
export function isHiddenRunInterior(state: GardState, pos: number): boolean {
  return isHiddenChar(state, pos - 1) && isHiddenChar(state, pos)
}

/**
 * The full run around an interior position, or undefined for rest positions.
 */
export function getHiddenRunAround(state: GardState, pos: number): HiddenRun | undefined {
  if (!isHiddenRunInterior(state, pos)) return
  const before = getHiddenRunBefore(state, pos)
  if (!before) return
  const after = getHiddenRunAfter(state, pos)
  if (!after) return
  return { from: before.from, to: after.to }
}

// The range of the smallest mdPack unit containing the character at `charPos`.
// A nested unit's character carries one pack mark per level.
export function getInnermostPackRangeAt(state: GardState, charPos: number): HiddenRun | undefined {
  const marks = getCharMarks(state, charPos)
  if (marks == null) return
  let innermost: HiddenRun | undefined
  for (const mark of marks) {
    if (!isMarkOfType(mark, 'mdPack')) continue
    const range = getMarkRange(state, charPos, mark)
    if (range == null) continue
    if (innermost == null || range.to - range.from < innermost.to - innermost.from) {
      innermost = range
    }
  }
  return innermost
}

function isPackOuterEdge(state: GardState, run: HiddenRun, edge: 'from' | 'to'): boolean {
  const charPos = edge === 'from' ? run.from : run.to - 1
  const pack = getInnermostPackRangeAt(state, charPos)
  if (pack == null) return false
  return edge === 'from' ? pack.from === run.from : pack.to === run.to
}

// A pointer caret inside a run lands on the unit's outer edge (a click at a
// word's visible edge means "outside the unit"). A merged run between two
// adjacent units has no outer edge and falls back to the nearest end.
function getPointerEdge(state: GardState, run: HiddenRun, pos: number): number {
  const fromIsOuter = isPackOuterEdge(state, run, 'from')
  const toIsOuter = isPackOuterEdge(state, run, 'to')
  if (fromIsOuter && !toIsOuter) return run.from
  if (toIsOuter && !fromIsOuter) return run.to
  return pos - run.from <= run.to - pos ? run.from : run.to
}

/**
 * The rest position for a caret that landed at `newPos`. `oldPos` supplies the
 * travel direction for keyboard motion; `isPointer` selects the click rules.
 */
export function getRestPosition(
  state: GardState,
  oldPos: number,
  newPos: number,
  isPointer: boolean,
): number {
  if (!getMarkTextblockRange(state, newPos)) return newPos
  const run = getHiddenRunAround(state, newPos)
  if (run != null) {
    if (!isPointer) return newPos >= oldPos ? run.to : run.from
    return getPointerEdge(state, run, newPos)
  }
  if (!isPointer) return newPos
  const runBefore = getHiddenRunBefore(state, newPos)
  if (runBefore != null && isPackOuterEdge(state, runBefore, 'from')) return runBefore.from
  const runAfter = getHiddenRunAfter(state, newPos)
  if (runAfter != null && isPackOuterEdge(state, runAfter, 'to')) return runAfter.to
  return newPos
}

export type CaretTail = 'left' | 'right'

// Typing affinity: the tail points to the side whose formatting a typed
// character would adopt, which is the opposite side of the hidden run.
export function getCaretTail(state: GardState, pos: number): CaretTail | undefined {
  if (!getMarkTextblockRange(state, pos)) return
  const hiddenBefore = isHiddenChar(state, pos - 1)
  const hiddenAfter = isHiddenChar(state, pos)
  if (hiddenBefore === hiddenAfter) return
  return hiddenAfter ? 'left' : 'right'
}

/**
 * The leading and trailing hidden runs of the innermost unit whose marker
 * character sits at `charPos`, trailing first so callers can delete them in
 * order without remapping. A fully hidden unit yields one run.
 */
export function getUnitMarkerRuns(state: GardState, charPos: number): HiddenRun[] {
  const pack = getInnermostPackRangeAt(state, charPos)
  if (pack == null) return []
  const leading = getHiddenRunAfter(state, pack.from)
  const trailing = getHiddenRunBefore(state, pack.to)
  const runs: HiddenRun[] = []
  if (trailing != null) runs.push(trailing)
  if (leading != null && (trailing == null || leading.from !== trailing.from)) {
    runs.push(leading)
  }
  return runs
}
