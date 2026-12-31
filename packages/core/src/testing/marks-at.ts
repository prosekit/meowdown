import type { GardState } from 'wordgard/state'

import { getChunksAround, getMarksAfter, getMarksBefore } from '../extensions/inline-query.ts'

/**
 * Names of the marks at the given absolute position, sorted. At a boundary
 * between two marked runs, the run before the position wins. At the start of a
 * textblock, the run after the position wins.
 */
export function marksAt(state: GardState, pos: number): string[] {
  const isAtStart = getChunksAround(state, pos)?.start === pos
  const marks = isAtStart ? getMarksAfter(state, pos) : getMarksBefore(state, pos)
  return marks.map((mark) => mark.type.name).sort()
}
