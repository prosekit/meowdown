import { Token, type Leaf, type Node, type Slice } from 'wordgard/doc'

import { SYNTAX_MARK_NAMES, type MarkName } from '../extensions/mark-names.ts'
import { isLineBreakLeaf, isTextLeaf } from '../schema/index.ts'

interface CleanTextOptions {
  /**
   * Keep math delimiters so the projected text remains valid Markdown.
   */
  preserveMathSource?: boolean
}

function appendLeafText(leaf: Leaf, parts: string[], options: CleanTextOptions): void {
  if (isLineBreakLeaf(leaf)) {
    parts.push('\n')
    return
  }
  if (!isTextLeaf(leaf) || !leaf.param) return
  const markNames = leaf.marks.map((mark) => mark.type.name as MarkName)
  const stripped =
    markNames.some((markName) => SYNTAX_MARK_NAMES.includes(markName)) &&
    !(options.preserveMathSource && markNames.includes('mdMath'))
  if (!stripped) parts.push(leaf.param)
}

function collectNodeBlocks(
  node: Node,
  blocks: string[],
  current: string[],
  options: CleanTextOptions,
): void {
  if (node.isLeaf) {
    appendLeafText(node, current, options)
    return
  }
  if (node.isTextblock) {
    const parts: string[] = []
    for (const child of node.content) {
      if (child.isLeaf) appendLeafText(child, parts, options)
    }
    blocks.push(parts.join(''))
    return
  }
  for (const child of node.content) {
    collectNodeBlocks(child, blocks, current, options)
  }
}

/**
 * Projects a document slice to syntax-clean text, omitting inline markers and
 * hidden link destinations. Set `preserveMathSource` when the result must keep
 * complete `$...$` expressions rather than only their formula text.
 */
export function cleanTextFromSlice(slice: Slice, options: CleanTextOptions = {}): string {
  const blocks: string[] = []
  let current: string[] = []
  let hasInline = false

  const flush = () => {
    if (hasInline) {
      blocks.push(current.join(''))
      current = []
      hasInline = false
    }
  }

  for (const token of slice.content) {
    if (token.tokenType === Token.Type.Close) {
      flush()
    } else if (token.tokenType === Token.Type.Open) {
      flush()
    } else {
      const node = token as Node
      if (node.isLeaf) {
        hasInline = true
        appendLeafText(node, current, options)
      } else {
        flush()
        collectNodeBlocks(node, blocks, current, options)
      }
    }
  }
  flush()

  return blocks.join('\n')
}
