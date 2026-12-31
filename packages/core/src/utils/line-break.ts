import type { Pos } from 'wordgard/doc'

import { LineBreak } from '../extensions/schema.ts'

export function isAfterLineBreak(pos: Pos): boolean {
  return !!pos.nodeBefore?.is(LineBreak.type)
}

export function isBeforeLineBreak(pos: Pos): boolean {
  return !!pos.nodeAfter?.is(LineBreak.type)
}
