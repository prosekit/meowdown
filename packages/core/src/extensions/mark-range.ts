import type { Mark, Pos } from 'wordgard/doc'

import { isTextLeaf, MeowdownCodeBlock } from '../schema/index.ts'

import { getInnermostPackRangeAt, type DocHolder } from './hidden-run.ts'
import { ATOM_MARK_NAMES, isMarkOfType, type MarkName } from './mark-names.ts'

export interface MarkRange {
  from: number
  to: number
  mark: Mark
}

/**
 * Returns the resolved position, or `undefined` when it falls outside the
 * document or in a place that carries no inline marks: marks describe inline
 * syntax in regular textblocks, never in code blocks.
 */
function resolvePosition(state: DocHolder, pos: number): Pos | undefined {
  if (pos < 0 || pos > state.doc.length) return
  const resolved = state.doc.resolve(pos)
  if (!resolved.parent.node.isTextblock || resolved.parent.type === MeowdownCodeBlock) return
  return resolved
}

function findMarkRangeInBlock(
  resolved: Pos,
  predicate: (mark: Mark) => boolean,
): MarkRange | undefined {
  const after = resolved.nodeAfter
  const before = resolved.nodeBefore

  let matchedMark: Mark | undefined
  let preferAfter = false

  if (after && isTextLeaf(after)) {
    matchedMark = after.marks.find(predicate)
    if (matchedMark) preferAfter = true
  }
  if (!matchedMark && before && isTextLeaf(before)) {
    matchedMark = before.marks.find(predicate)
  }
  if (!matchedMark) return

  const children = resolved.parent.content
  let cursor = resolved.parent.start
  const probePos = preferAfter ? resolved.pos : resolved.pos - 1

  let matchIndex = -1
  let matchStart = cursor
  let matchEnd = cursor
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    const next = cursor + child.length
    if (cursor <= probePos && probePos < next) {
      matchIndex = i
      matchStart = cursor
      matchEnd = next
      break
    }
    cursor = next
  }
  if (matchIndex < 0) return

  let from = matchStart
  for (let i = matchIndex - 1; i >= 0; i--) {
    const child = children[i]
    if (!isTextLeaf(child) || !matchedMark.isInSet(child.marks)) break
    from -= child.length
  }

  let to = matchEnd
  for (let i = matchIndex + 1; i < children.length; i++) {
    const child = children[i]
    if (!isTextLeaf(child) || !matchedMark.isInSet(child.marks)) break
    to += child.length
  }

  return { from, to, mark: matchedMark }
}

/**
 * Returns the run of the mark covering `pos`, or `undefined` when none covers
 * it. `predicate` narrows the match to marks it accepts, which is how a
 * caller picks one level out of a nested stack of the same mark.
 */
export function getMarkRangeAt(
  state: DocHolder,
  pos: number,
  markName: MarkName,
  predicate?: (mark: Mark) => boolean,
): MarkRange | undefined {
  const resolved = resolvePosition(state, pos)
  if (!resolved) return

  if (ATOM_MARK_NAMES.includes(markName)) {
    return getAtomUnitRange(state, resolved, markName)
  }
  return findMarkRangeInBlock(
    resolved,
    (mark) => isMarkOfType(mark, markName) && (!predicate || predicate(mark)),
  )
}

/**
 * The range of the atom unit touching `resolved`, preferring the child to the
 * right. Two identical adjacent units carry equal atom marks, so eq-based
 * expansion would run across both; the unit boundary comes from the innermost
 * pack instead, which `slot` keeps distinct. A text leaf without a pack falls
 * back to the eq-based range.
 */
function getAtomUnitRange(state: DocHolder, resolved: Pos, name: MarkName): MarkRange | undefined {
  const after = resolved.nodeAfter
  const before = resolved.nodeBefore

  let mark: Mark | undefined
  let charPos = resolved.pos

  if (after && isTextLeaf(after)) {
    mark = after.marks.find((candidate) => isMarkOfType(candidate, name))
  }
  if (!mark && before && isTextLeaf(before)) {
    mark = before.marks.find((candidate) => isMarkOfType(candidate, name))
    charPos = resolved.pos - 1
  }
  if (!mark) return

  const pack = getInnermostPackRangeAt(state, charPos)
  if (!pack) {
    return findMarkRangeInBlock(resolved, (candidate) => isMarkOfType(candidate, name))
  }
  return { from: pack.from, to: pack.to, mark }
}

/**
 * Returns the run ending exactly at `pos`, the one immediately to its left.
 * Probes from inside the left neighbour (`pos - 1`): probing `pos` itself
 * cannot see that run when another run starts exactly there, because
 * `getMarkRangeAt` prefers the child to the right.
 */
export function getMarkRangeBefore(
  state: DocHolder,
  pos: number,
  markNames: readonly MarkName[],
): MarkRange | undefined {
  const resolved = resolvePosition(state, pos)
  if (!resolved) return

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
  state: DocHolder,
  pos: number,
  markNames: readonly MarkName[],
): MarkRange | undefined {
  const resolved = resolvePosition(state, pos)
  if (!resolved) return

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
  state: DocHolder,
  pos: number,
  markNames: readonly MarkName[],
): MarkRange | undefined {
  const resolved = resolvePosition(state, pos)
  if (!resolved) return

  for (const name of markNames) {
    const range = getMarkRangeAt(state, pos, name)
    if (range && range.from < pos && pos < range.to) return range
  }
  return
}
