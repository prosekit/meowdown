import { InlineMark, type InlineMarkJSON } from './inline-mark.ts'

/**
 * Contiguous range with a uniform inline-mark set.
 */
export type MarkChunk = readonly [from: number, to: number, marks: readonly InlineMark[]]

/**
 * JSON-serializable counterpart to `MarkChunk`.
 */
export type MarkChunkJSON = readonly [from: number, to: number, marks: InlineMarkJSON[]]

export function markChunkToJSON(chunk: MarkChunk): MarkChunkJSON {
  const [from, to, marks] = chunk
  return [from, to, marks.map((mark) => mark.toJSON())]
}

export function markChunkFromJSON(json: MarkChunkJSON): MarkChunk {
  const [from, to, marks] = json
  return [from, to, marks.map((markJSON) => InlineMark.fromJSON(markJSON))]
}
