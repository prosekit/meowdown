import { isCellSelection } from '@meowdown/core'
import { clamp } from '@ocavue/utils'
import type { Plot, Pos } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

/**
 * A selection as plain data. For a `node` selection, `anchor` is the position
 * before the node. For a `cell` selection, `anchor` and `head` are the
 * positions before the corner cells. An `all` selection holds only its `type`.
 */
export interface SelectionJSON {
  /**
   * `text`, `node`, `cell`, or `all`.
   */
  type: string
  /**
   * The side of the selection that stays when the selection is extended.
   */
  anchor: number
  /**
   * The side of the selection that moves when the selection is extended.
   */
  head: number
  /**
   * The side of `head` that the caret belongs to, when it is not the default
   * one. It matters where a line wraps.
   */
  side?: -1 | 1 | undefined
}

/**
 * A selection to restore: an exact JSON selection, a document edge, or a
 * function that returns one of them for the given document.
 */
export type SelectionHint =
  | SelectionJSON
  | 'start'
  | 'end'
  | ((doc: Plot.Doc) => SelectionJSON | 'start' | 'end')

export function selectionToJSON(selection: GardSelection, doc: Plot.Doc): SelectionJSON {
  if (isCellSelection(selection)) {
    return { type: 'cell', anchor: selection.anchorCell, head: selection.headCell }
  }
  const { anchor, head, headSide } = selection
  if (selection instanceof GardSelection.Node) {
    return { type: 'node', anchor, head: anchor }
  }
  if (selection.from === 0 && selection.to === doc.length) {
    return { type: 'all' } as SelectionJSON
  }
  const defaultSide = head > anchor ? -1 : 1
  return { type: 'text', anchor, head, ...(headSide === defaultSide ? {} : { side: headSide }) }
}

function selectionFromJSON(
  context: GardSelection.Context,
  { type, anchor, head, side }: SelectionJSON,
): GardSelection | undefined {
  const { doc } = context
  const isValid = (pos: number) => Number.isSafeInteger(pos) && pos >= 0 && pos <= doc.length
  switch (type) {
    case 'text':
      if (!isValid(anchor) || !isValid(head)) return undefined
      return anchor === head
        ? GardSelection.near(context, head, side)
        : GardSelection.range(anchor, head, side)
    case 'node': {
      const node = isValid(anchor) ? doc.nodeAt(anchor) : undefined
      return !node || node.isText ? undefined : GardSelection.node(anchor, node)
    }
    case 'cell':
      try {
        return GardSelection.fromJSON(context, { type, anchor, head })
      } catch {
        return undefined
      }
    case 'all':
      return GardSelection.range(0, doc.length)
    default:
      return undefined
  }
}

/**
 * The first or last textblock of the document. `undefined` when the document
 * starts or ends with a leaf.
 */
function findEdgeTextblock(doc: Plot.Doc, side: -1 | 1): Pos.Plot | undefined {
  let pos = doc.resolve(side < 0 ? 0 : doc.length)
  while (!pos.parent.node.inlineContent) {
    const child = side < 0 ? pos.nodeAfter : pos.nodeBefore
    if (!child || child.isLeaf) return undefined
    pos = doc.resolve(pos.pos - side)
  }
  return pos.parent
}

/**
 * Restores a selection hint exactly when possible. Otherwise clamps it to the
 * nearest valid text selection.
 */
export function resolveSelection(
  context: GardSelection.Context,
  selection: SelectionHint,
): GardSelection {
  const { doc } = context
  const hint = typeof selection === 'function' ? selection(doc) : selection
  if (hint === 'start') return GardSelection.atStart(context, findEdgeTextblock(doc, -1))
  if (hint === 'end') return GardSelection.atEnd(context, findEdgeTextblock(doc, 1))
  const exact = selectionFromJSON(context, hint)
  if (exact) return exact
  // JSON from a host may miss the head.
  const anchor = clamp(hint.anchor ?? 0, 0, doc.length)
  const head = clamp(hint.head ?? anchor, 0, doc.length)
  return GardSelection.range(
    GardSelection.near(context, anchor).head,
    GardSelection.near(context, head).head,
  )
}
