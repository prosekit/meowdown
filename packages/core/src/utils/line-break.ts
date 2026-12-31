import type { Pos } from 'wordgard/doc'

import { isLineBreakLeaf, isTextLeaf } from '../schema/index.ts'

export function isAfterLineBreak($pos: Pos): boolean {
  const before = $pos.nodeBefore
  if (!before) return false
  if (isLineBreakLeaf(before)) return true
  return isTextLeaf(before) && before.param.endsWith('\n')
}
