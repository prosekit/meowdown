import type { Node } from 'wordgard/doc'

import type { ChunkSource, MarkedSlice } from '../extensions/clipboard-slice.ts'
import { hasSyntaxMark, groupInlineRuns } from '../extensions/inline-runs.ts'
import { isMarkOfType } from '../extensions/mark-names.ts'

interface CleanTextOptions {
  /**
   * Keep math delimiters so the projected text remains valid Markdown.
   */
  preserveMathSource?: boolean
}

function getCleanText(node: Node, getChunks: ChunkSource, preserveMathSource: boolean): string {
  if (!node.isPlot) return ''
  if (!node.isTextblock) {
    return node.content.map((child) => getCleanText(child, getChunks, preserveMathSource)).join('')
  }
  let output = ''
  for (const run of groupInlineRuns(node.textContent(), getChunks(node))) {
    const keepsSource = preserveMathSource && run.atom != null && isMarkOfType(run.atom, 'mdMath')
    for (const child of run.children) {
      if (keepsSource || !hasSyntaxMark(child.marks)) output += child.text
    }
  }
  return output
}

/**
 * Projects a document slice to syntax-clean text, omitting inline markers and
 * hidden link destinations. Set `preserveMathSource` when the result must keep
 * complete `$...$` expressions rather than only their formula text.
 */
export function cleanTextFromSlice(slice: MarkedSlice, options: CleanTextOptions = {}): string {
  const preserveMathSource = options.preserveMathSource ?? false
  return slice.content
    .map((node) => getCleanText(node, slice.getChunks, preserveMathSource))
    .join('\n')
}
