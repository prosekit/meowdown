import type { Plot } from 'wordgard/doc'

import { isTextLeaf } from '../schema/index.ts'

/**
 * Finds the absolute position of the first text node containing `query`, or -1.
 */
export function findText(doc: Plot.Doc, query: string): number {
  let found = -1
  doc.iterate((node, pos) => {
    if (found >= 0) return false
    if (isTextLeaf(node) && node.param) {
      const index = node.param.indexOf(query)
      if (index >= 0) {
        found = pos + index
        return false
      }
    }
    return true
  })
  return found
}
