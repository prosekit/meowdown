import type { Mark, Plot } from 'wordgard/doc'

import { isTextLeaf, MdPack, MeowdownCodeBlock, type MdPackAttrs } from '../schema/index.ts'

import { packAttrsEqual } from './inline-marks.ts'
import { isMarkOfTypes, SYNTAX_MARK_NAMES } from './mark-names.ts'

export interface HiddenRun {
  from: number
  to: number
}

export interface DocHolder {
  readonly doc: Plot.Doc
}

// Marks of the character occupying [pos, pos + 1), or undefined when that slot
// is not a text character (block boundary, line break, end of block).
function getCharMarks(state: DocHolder, pos: number): Mark.Set | undefined {
  if (pos < 0 || pos + 1 > state.doc.length) return
  const resolved = state.doc.resolve(pos)
  const parent = resolved.parent
  if (!parent.node.isTextblock || parent.type === MeowdownCodeBlock) return
  const after = resolved.nodeAfter
  if (after == null || !isTextLeaf(after)) return
  return after.marks
}

export function isHiddenChar(state: DocHolder, pos: number): boolean {
  const marks = getCharMarks(state, pos)
  if (marks == null) return false
  return marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))
}

function isInsideNonCodeTextblock(state: DocHolder, pos: number): boolean {
  if (pos < 0 || pos > state.doc.length) return false
  const resolved = state.doc.resolve(pos)
  return resolved.parent.node.isTextblock && resolved.parent.type !== MeowdownCodeBlock
}

/**
 * The maximal contiguous hidden run ending exactly at `pos`, or undefined.
 */
export function getHiddenRunBefore(state: DocHolder, pos: number): HiddenRun | undefined {
  if (!isInsideNonCodeTextblock(state, pos)) return
  const blockStart = state.doc.resolve(pos).parent.start
  let from = pos
  while (from > blockStart && isHiddenChar(state, from - 1)) from--
  return from < pos ? { from, to: pos } : undefined
}

/**
 * The maximal contiguous hidden run starting exactly at `pos`, or undefined.
 */
export function getHiddenRunAfter(state: DocHolder, pos: number): HiddenRun | undefined {
  if (!isInsideNonCodeTextblock(state, pos)) return
  const blockEnd = state.doc.resolve(pos).parent.end
  let to = pos
  while (to < blockEnd && isHiddenChar(state, to)) to++
  return to > pos ? { from: pos, to } : undefined
}

// A position is a hidden-run interior (never a caret rest position in hide
// mode) when the characters on both sides are hidden.
export function isHiddenRunInterior(state: DocHolder, pos: number): boolean {
  return isHiddenChar(state, pos - 1) && isHiddenChar(state, pos)
}

/**
 * The full run around an interior position, or undefined for rest positions.
 */
export function getHiddenRunAround(state: DocHolder, pos: number): HiddenRun | undefined {
  if (!isHiddenRunInterior(state, pos)) return
  const before = getHiddenRunBefore(state, pos)
  if (!before) return
  const after = getHiddenRunAfter(state, pos)
  if (!after) return
  return { from: before.from, to: after.to }
}

function charHasPackAttr(state: DocHolder, pos: number, packAttr: MdPackAttrs): boolean {
  const marks = getCharMarks(state, pos)
  if (marks == null) return false
  const pack = MdPack.isInSet(marks)
  return pack != null && pack.value.some((entry) => packAttrsEqual(entry, packAttr))
}

// The range of the smallest mdPack unit containing the character at `charPos`.
// `MdPack` is set-valued so a nested unit's character carries multiple pack
// attrs in `pack.value`; expand each entry separately and keep the smallest.
export function getInnermostPackRangeAt(state: DocHolder, charPos: number): HiddenRun | undefined {
  const marks = getCharMarks(state, charPos)
  if (marks == null) return
  const pack = MdPack.isInSet(marks)
  if (pack == null || pack.value.length === 0) return
  const resolved = state.doc.resolve(charPos)
  const blockStart = resolved.parent.start
  const blockEnd = resolved.parent.end
  let innermost: HiddenRun | undefined
  for (const attr of pack.value) {
    let from = charPos
    while (from > blockStart && charHasPackAttr(state, from - 1, attr)) from--
    let to = charPos + 1
    while (to < blockEnd && charHasPackAttr(state, to, attr)) to++
    if (innermost == null || to - from < innermost.to - innermost.from) {
      innermost = { from, to }
    }
  }
  return innermost
}

function isPackOuterEdge(state: DocHolder, run: HiddenRun, edge: 'from' | 'to'): boolean {
  const charPos = edge === 'from' ? run.from : run.to - 1
  const pack = getInnermostPackRangeAt(state, charPos)
  if (pack == null) return false
  return edge === 'from' ? pack.from === run.from : pack.to === run.to
}

// A pointer caret inside a run lands on the unit's outer edge (a click at a
// word's visible edge means "outside the unit"). A merged run between two
// adjacent units has no outer edge and falls back to the nearest end.
function getPointerEdge(state: DocHolder, run: HiddenRun, pos: number): number {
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
  state: DocHolder,
  oldPos: number,
  newPos: number,
  isPointer: boolean,
): number {
  if (!isInsideNonCodeTextblock(state, newPos)) return newPos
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
export function getCaretTail(state: DocHolder, pos: number): CaretTail | undefined {
  if (!isInsideNonCodeTextblock(state, pos)) return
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
export function getUnitMarkerRuns(state: DocHolder, charPos: number): HiddenRun[] {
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
