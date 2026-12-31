import type { Wordgard } from 'wordgard/editor'

import { findAtomPreviewElement } from '../utils/atom-view.ts'
import { tryCoordsAtPos, type CaretCoords } from '../utils/caret-coords.ts'

import { getHiddenRunAfter, getHiddenRunBefore } from './hidden-run.ts'
import { ATOM_SOURCE_MARK_NAMES } from './mark-names.ts'
import { getMarkRangeAt } from './mark-range.ts'

export interface CaretRect {
  left: number
  top: number
  height: number
}

// The collapsed native selection range. The browser resolves fonts,
// baselines, and bidi for us.
export function findNativeCaretRect(wg: Wordgard): CaretRect | undefined {
  const selection = wg.contentDOM.ownerDocument.getSelection()
  if (selection == null || selection.rangeCount === 0) return undefined
  if (!wg.contentDOM.contains(selection.anchorNode)) return undefined
  const range = selection.getRangeAt(0).cloneRange()
  range.collapse(true)
  return findLastRangeRect(range)
}

// The last line fragment of a collapsed range. At a line wrap Chrome reports
// two rects and the last one is the start of the next visual line, which is
// where the caret belongs.
function findLastRangeRect(range: Range): CaretRect | undefined {
  const rects = Array.from(range.getClientRects()).filter((rect) => rect.height > 0)
  const rect = rects[rects.length - 1]
  if (rect == null) return undefined
  return { left: rect.left, top: rect.top, height: rect.height }
}

/**
 * The caret rect at `caretPos`, on the line that `caretSide` selects. Every
 * position touching a hidden run shares one visual point (the run has zero
 * width), so when the position itself measures flat we probe from the run's far
 * ends instead.
 */
export function findCoordsCaretRect(
  wg: Wordgard,
  caretPos: number,
  caretSide: -1 | 1,
): CaretRect | undefined {
  const { state } = wg
  const runBefore = getHiddenRunBefore(state, caretPos)
  const runAfter = getHiddenRunAfter(state, caretPos)
  const probes: [pos: number, side: -1 | 1][] = [
    [caretPos, caretSide],
    [caretPos, caretSide === 1 ? -1 : 1],
  ]
  if (runBefore != null) probes.push([runBefore.from, -1])
  if (runAfter != null) probes.push([runAfter.to, 1])
  for (const [pos, side] of probes) {
    const coords = tryCoordsAtPos(wg, pos, side)
    if (coords == null || coords.bottom <= coords.top) continue
    return { left: coords.left, top: coords.top, height: coords.bottom - coords.top }
  }
  return undefined
}

// An atom unit collapses its source text to a zero-size box
// (font-size: 0), so no position beside it has a box the other measurements
// can see. The preview element standing in for the source is the visible
// geometry; the caret sits flush against its outer edge. A preview wrapped
// across lines has one client rect per line fragment; the caret hugs the
// fragment at its own end, never the multi-line union box.
export function findAtomCaretRect(wg: Wordgard, caretPos: number): CaretRect | undefined {
  const state = wg.state
  for (const markName of ATOM_SOURCE_MARK_NAMES) {
    const range = getMarkRangeAt(state, caretPos, markName)
    if (range == null || (range.from !== caretPos && range.to !== caretPos)) continue
    const preview = findAtomPreviewElement(wg, range.from + 1)
    if (preview == null) continue
    const fragments = Array.from(preview.getClientRects()).filter((rect) => rect.height > 0)
    if (fragments.length === 0) continue
    const atEnd = range.to === caretPos
    const fragment = atEnd ? fragments[fragments.length - 1] : fragments[0]
    const left = atEnd ? fragment.right : fragment.left
    return { left, top: fragment.top, height: fragment.height }
  }
  return undefined
}

/**
 * The preview fragment rect for a range edge touching an atom unit: the
 * visible geometry standing in for source text that measures as nothing.
 * `side` points into the range: `1` for a start edge (first line fragment),
 * `-1` for an end edge (last line fragment).
 */
export function findAtomEdgeRect(wg: Wordgard, pos: number, side: -1 | 1): CaretCoords | undefined {
  const state = wg.state
  for (const markName of ATOM_SOURCE_MARK_NAMES) {
    const range = getMarkRangeAt(state, pos, markName)
    if (range == null) continue
    const preview = findAtomPreviewElement(wg, range.from + 1)
    if (preview == null) continue
    const fragments = Array.from(preview.getClientRects()).filter((rect) => rect.height > 0)
    if (fragments.length === 0) continue
    return side === 1 ? fragments[0] : fragments[fragments.length - 1]
  }
  return undefined
}

/**
 * The caret rect at `pos` without the native selection, which is anchored at
 * the selection start. Undefined when the position has no measurable geometry
 * at all.
 */
export function measureCaretRect(wg: Wordgard, pos: number, side: -1 | 1): CaretRect | undefined {
  return findCoordsCaretRect(wg, pos, side) ?? findAtomCaretRect(wg, pos)
}

/**
 * The caret rect for scroll targeting: the head-anchored subset of the
 * geometry the virtual caret draws. Skips the native-selection measurement
 * (anchored at the selection start, not the head) and the cosmetic stretch.
 * Undefined when the head has no measurable geometry at all.
 */
export function measureCaretScrollRect(wg: Wordgard): CaretRect | undefined {
  const { head, headSide } = wg.state.selection
  return measureCaretRect(wg, head, headSide)
}
