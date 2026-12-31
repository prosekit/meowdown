import type { InlineMark } from './inline-mark.ts'

/**
 * Contiguous range with a uniform inline-mark set.
 */
export type MarkChunk = readonly [from: number, to: number, marks: readonly InlineMark[]]
