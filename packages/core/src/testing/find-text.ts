import type { Plot } from 'wordgard/doc'

/**
 * Finds the absolute position of the first occurrence of `query` inside one textblock, or -1.
 */
export function findText(doc: Plot, query: string): number {
  let found = -1
  doc.iterate((node, pos) => {
    if (found >= 0 || !node.isPlot) return false
    if (!node.isTextblock) return true
    const index = node.textContent().indexOf(query)
    if (index >= 0) found = pos + 1 + index
    return false
  })
  return found
}
