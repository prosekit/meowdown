import type { GardState } from 'wordgard/state'

import { getInlineRuns, isSyntax, type InlineOptions } from './inline-runs.ts'

export interface HiddenRun {
  from: number
  to: number
}

function ranges(state: GardState, pos: number, options?: InlineOptions) {
  if (pos < 0 || pos >= state.doc.length) return
  const block = state.doc.resolve(pos).textblockParent
  if (!block) return
  const runs = getInlineRuns(block.node, options, state.doc)
  return { runs, start: block.start, offset: pos - block.start }
}
export function isHiddenChar(state: GardState, pos: number, options?: InlineOptions) {
  const value = ranges(state, pos, options)
  return !!value?.runs.some(
    (run) => isSyntax(run.mark) && run.from <= value.offset && run.to > value.offset,
  )
}
export function getHiddenRunAfter(state: GardState, pos: number): HiddenRun | undefined {
  const value = ranges(state, pos)
  if (!value) return
  let to = value.offset
  for (const run of value.runs) {
    if (run.from > to) break
    if (isSyntax(run.mark) && run.to > to) to = run.to
  }
  if (to > value.offset) return { from: pos, to: to + value.start }
}
export function getHiddenRunBefore(state: GardState, pos: number): HiddenRun | undefined {
  const value = ranges(state, pos)
  if (!value) return
  let from = value.offset
  for (let index = value.runs.length - 1; index >= 0; index--) {
    const run = value.runs[index]
    if (run.to >= from && isSyntax(run.mark) && run.from < from) from = run.from
  }
  if (from < value.offset) return { from: from + value.start, to: pos }
}
export function isHiddenRunInterior(state: GardState, pos: number) {
  return isHiddenChar(state, pos - 1) && isHiddenChar(state, pos)
}
export function getInnermostPackRangeAt(state: GardState, pos: number) {
  const value = ranges(state, pos)
  const run = value?.runs.findLast(
    (run) => run.mark.name === 'mdPack' && run.from <= value.offset && run.to > value.offset,
  )
  if (value && run) return { from: value.start + run.from, to: value.start + run.to }
}
export function getCaretTail(state: GardState, pos: number, options?: InlineOptions) {
  const before = isHiddenChar(state, pos - 1, options)
  const after = isHiddenChar(state, pos, options)
  if (before !== after) return after ? 'left' : 'right'
}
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
