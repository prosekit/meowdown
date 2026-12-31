import type { Mark } from 'wordgard/doc'

/**
 * Contiguous range with a uniform inline-mark set.
 */
export type MarkChunk = readonly [from: number, to: number, marks: Mark.Set]
