import type { Node } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { getNodeAttrs, type NodeJSONAttrs } from './doc-json.ts'
import type { InlineMark, InlineMarkAttrs } from './inline-mark.ts'
import { forEachChunk, getMarksAfter, getMarksBefore } from './inline-query.ts'
import { isMarkOfType, type MarkName } from './mark-names.ts'
import { isNodeOfType, type NodeName } from './node-names.ts'

function matchesNode(node: Node, name: NodeName, attrs: NodeJSONAttrs | undefined): boolean {
  if (!isNodeOfType(node, name)) return false
  if (!attrs) return true
  const current = getNodeAttrs(node)
  return Object.entries(attrs).every(([key, value]) => current[key] === value)
}

/**
 * Whether the selection starts in a node of this type, or selects one. With
 * `attrs`, the node must have these attributes.
 */
export function isNodeActive(state: GardState, name: NodeName, attrs?: NodeJSONAttrs): boolean {
  const { selection } = state
  if (selection instanceof GardSelection.Node && matchesNode(selection.node, name, attrs)) {
    return true
  }
  return !!state.sel.from.matchingParent((node) => matchesNode(node, name, attrs))
}

/**
 * The marks that also cover the caret at their edge.
 */
const EDGE_MARKS: ReadonlySet<MarkName> = /* @__PURE__ */ new Set<MarkName>([
  'mdEm',
  'mdStrong',
  'mdCode',
  'mdDel',
  'mdHighlight',
  'mdTag',
])

function getCaretMarks(state: GardState, pos: number): readonly InlineMark[] {
  const isAtStart = pos === state.sel.head.textblockParent?.start
  const before = getMarksBefore(state, pos)
  const after = getMarksAfter(state, pos)
  const [main, other] = isAtStart ? [after, before] : [before, after]
  return main.filter((mark) => {
    return EDGE_MARKS.has(mark.type.name) || other.some((item) => item.eq(mark))
  })
}

/**
 * Whether all the selected text has a mark of this type. For a caret, whether
 * the caret is in such a mark. With `attrs`, the mark must have these
 * attributes.
 */
export function isMarkActive(state: GardState, name: MarkName, attrs?: InlineMarkAttrs): boolean {
  const matches = (marks: readonly InlineMark[]): boolean => {
    return marks.some((mark) => {
      if (!isMarkOfType(mark, name)) return false
      return Object.entries(attrs ?? {}).every(([key, value]) => mark.attrs[key] === value)
    })
  }
  const { selection, doc } = state
  if (selection.isCursor) return matches(getCaretMarks(state, selection.head))

  let unmarked = 0
  for (const { from, to } of selection.ranges) {
    doc.iterate(from, to, (node, pos, parent) => {
      if (node.isPlot) return !isNodeOfType(node, 'codeBlock')
      if (!parent?.isTextblock) return false
      unmarked += Math.min(to, pos + node.length) - Math.max(from, pos)
      return false
    })
  }
  if (unmarked === 0) return false
  for (const { from, to } of selection.ranges) {
    forEachChunk(state, from, to, (chunkFrom, chunkTo, marks) => {
      if (matches(marks)) unmarked -= Math.min(to, chunkTo) - Math.max(from, chunkFrom)
    })
  }
  return unmarked === 0
}
