import type { Pos } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

import type { PositionRange } from '../utils/range.ts'

import type { InlineMark } from './inline-mark.ts'
import { getTextblockChunks } from './inline-mark-plugin.ts'
import type { MarkChunk } from './mark-chunk.ts'
import type { MarkName } from './mark-names.ts'

const NO_MARKS: readonly InlineMark[] = []

export interface TextblockChunks {
  /**
   * The document position of the start of the textblock content.
   */
  readonly start: number
  /**
   * The document position of the end of the textblock content.
   */
  readonly end: number
  /**
   * Chunks with offsets from `start`.
   */
  readonly chunks: readonly MarkChunk[]
}

/**
 * Get the inline mark chunks of the textblock around `pos`.
 */
export function getChunksAround(state: GardState, pos: number | Pos): TextblockChunks | undefined {
  const resolved = typeof pos === 'number' ? state.doc.resolve(pos) : pos
  const textblock = resolved.textblockParent
  if (!textblock) return undefined
  return {
    start: textblock.start,
    end: textblock.end,
    chunks: getTextblockChunks(state, textblock),
  }
}

function findChunkIndex(chunks: readonly MarkChunk[], offset: number): number {
  let low = 0
  let high = chunks.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const [from, to] = chunks[middle]
    if (offset < from) high = middle - 1
    else if (offset >= to) low = middle + 1
    else return middle
  }
  return -1
}

/**
 * Get the marks on the character after `pos`, in the same textblock.
 */
export function getMarksAfter(state: GardState, pos: number): readonly InlineMark[] {
  const around = getChunksAround(state, pos)
  if (!around || pos >= around.end) return NO_MARKS
  const index = findChunkIndex(around.chunks, pos - around.start)
  return index < 0 ? NO_MARKS : around.chunks[index][2]
}

/**
 * Get the marks on the character before `pos`, in the same textblock.
 */
export function getMarksBefore(state: GardState, pos: number): readonly InlineMark[] {
  const around = getChunksAround(state, pos)
  if (!around || pos <= around.start) return NO_MARKS
  const index = findChunkIndex(around.chunks, pos - around.start - 1)
  return index < 0 ? NO_MARKS : around.chunks[index][2]
}

/**
 * Find `name` in `marks`.
 */
export function findMark(marks: readonly InlineMark[], name: MarkName): InlineMark | undefined {
  return marks.find((mark) => mark.type.name === name)
}

function hasMark(marks: readonly InlineMark[], mark: InlineMark | MarkName): boolean {
  return typeof mark === 'string'
    ? marks.some((item) => item.type.name === mark)
    : marks.some((item) => item.eq(mark))
}

/**
 * Get the continuous range around `pos` whose text carries `mark`. A mark name
 * matches every mark of that type. The character on either side of `pos` can
 * start the range.
 */
export function getMarkRange(
  state: GardState,
  pos: number,
  mark: InlineMark | MarkName,
): PositionRange | undefined {
  const around = getChunksAround(state, pos)
  if (!around) return undefined
  const { chunks, start } = around
  const offset = pos - start
  let index = findChunkIndex(chunks, offset)
  if (index < 0 || !hasMark(chunks[index][2], mark)) {
    index = offset > 0 ? findChunkIndex(chunks, offset - 1) : -1
    if (index < 0 || !hasMark(chunks[index][2], mark)) return undefined
  }
  let first = index
  while (
    first > 0 &&
    chunks[first - 1][1] === chunks[first][0] &&
    hasMark(chunks[first - 1][2], mark)
  ) {
    first--
  }
  let last = index
  while (
    last < chunks.length - 1 &&
    chunks[last + 1][0] === chunks[last][1] &&
    hasMark(chunks[last + 1][2], mark)
  ) {
    last++
  }
  return { from: chunks[first][0] + start, to: chunks[last][1] + start }
}

/**
 * Call `visit` for every marked chunk that overlaps the range, in document
 * order. The positions are document positions.
 */
export function forEachChunk(
  state: GardState,
  from: number,
  to: number,
  visit: (from: number, to: number, marks: readonly InlineMark[]) => void,
): void {
  state.doc.iterate(from, to, (node, position) => {
    if (!node.isPlot) return false
    if (!node.isTextblock) return true
    const textblock = state.doc.resolve(position + 1).textblockParent
    if (!textblock) return false
    const start = position + 1
    for (const [chunkFrom, chunkTo, marks] of getTextblockChunks(state, textblock)) {
      if (chunkTo + start <= from) continue
      if (chunkFrom + start >= to) break
      visit(chunkFrom + start, chunkTo + start, marks)
    }
    return false
  })
}
