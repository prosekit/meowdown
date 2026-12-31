import type { Wordgard } from 'wordgard/editor'

import { findAtomPreviewElement } from '../utils/atom-view.ts'
import { tryCoordsAtPos, type CaretCoords } from '../utils/caret-coords.ts'
import { isAfterLineBreak } from '../utils/line-break.ts'

import { getHiddenRunAfter, getHiddenRunBefore } from './hidden-run.ts'
import { ATOM_SOURCE_MARK_NAMES } from './mark-names.ts'
import { getMarkRangeAt } from './mark-range.ts'

export interface CaretRect {
  left: number
  top: number
  height: number
}

export function findNativeCaretRect(wg: Wordgard): CaretRect | undefined {
  const selection = wg.dom.ownerDocument.getSelection()
  if (selection == null || selection.rangeCount === 0) return undefined
  if (!wg.dom.contains(selection.anchorNode)) return undefined
  const range = selection.getRangeAt(0).cloneRange()
  range.collapse(true)
  return findLastRangeRect(range)
}

function findLastRangeRect(range: Range): CaretRect | undefined {
  const rects = Array.from(range.getClientRects()).filter((rect) => rect.height > 0)
  const rect = rects[rects.length - 1]
  if (rect == null) return undefined
  return { left: rect.left, top: rect.top, height: rect.height }
}

export function findCoordsCaretRect(wg: Wordgard): CaretRect | undefined {
  const state = wg.state
  const head = state.selection.head
  const $head = state.doc.resolve(head)
  const runBefore = getHiddenRunBefore(state, head)
  const runAfter = getHiddenRunAfter(state, head)
  const afterLineBreak = isAfterLineBreak($head)
  const previousLineTop = afterLineBreak ? tryCoordsAtPos(wg, head, -1)?.top : undefined
  const probes: [pos: number, beforeSide: boolean][] = afterLineBreak
    ? [[head, false]]
    : [
        [head, runBefore == null],
        [head, runBefore != null],
      ]
  if (runBefore != null) probes.push([runBefore.from, true])
  if (runAfter != null) probes.push([runAfter.to, false])
  for (const [pos, beforeSide] of probes) {
    const coords = tryCoordsAtPos(wg, pos, beforeSide ? -1 : 1)
    if (coords == null || coords.bottom <= coords.top) continue
    if (pos === head && previousLineTop != null && coords.top <= previousLineTop) continue
    return { left: coords.left, top: coords.top, height: coords.bottom - coords.top }
  }
  return undefined
}

export function findAtomCaretRect(wg: Wordgard): CaretRect | undefined {
  const state = wg.state
  const head = state.selection.head
  for (const markName of ATOM_SOURCE_MARK_NAMES) {
    const range = getMarkRangeAt(state, head, markName)
    if (range == null || (range.from !== head && range.to !== head)) continue
    const preview = findAtomPreviewElement(wg, range.from + 1)
    if (preview == null) continue
    const fragments = Array.from(preview.getClientRects()).filter((rect) => rect.height > 0)
    if (fragments.length === 0) continue
    const atEnd = range.to === head
    const fragment = atEnd ? fragments[fragments.length - 1] : fragments[0]
    const left = atEnd ? fragment.right : fragment.left
    return { left, top: fragment.top, height: fragment.height }
  }
  return undefined
}

/**
 * The preview fragment rect for a range edge touching an atom unit: the
 * visible geometry standing in for source text that measures as nothing.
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
 * The caret rect for scroll targeting: the head-anchored subset of the
 * geometry the virtual caret draws.
 */
export function measureCaretScrollRect(wg: Wordgard): CaretRect | undefined {
  return findCoordsCaretRect(wg) ?? findAtomCaretRect(wg)
}
