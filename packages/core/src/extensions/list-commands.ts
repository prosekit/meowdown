import { joinBackward, joinBlocks, splitTextblock } from 'wordgard/command'
import { Plot, type Node, type Pos } from 'wordgard/doc'
import { history } from 'wordgard/history'
import { GardSelection, type GardState } from 'wordgard/state'

import { chainCommands, type EditorCommand } from '../editor/command.ts'

import { protectCollapsed } from './list-collapse.ts'
import { deleteSelectedContent, splitSelectedBlocks } from './list-delete.ts'
import { dedentWholeRange, unwrapListsRange } from './list-indent.ts'
import {
  createBlockRange,
  createListTag,
  findBlockRange,
  findInsertPosition,
  findListsRange,
  getListAttrs,
  isBlockContainer,
  isCollapsedListNode,
  isListNode,
  ListTransform,
  type BlockRange,
} from './list-transform.ts'
import type { ListKind, MeowdownListAttrs } from './node-attrs.ts'
import { CodeBlock, Paragraph } from './schema.ts'

/**
 * The attributes that a new item created by pressing Enter takes from the item
 * before it.
 */
function getSplitAttrs(node: Plot): MeowdownListAttrs {
  const { kind, marker, taskMarker, markerGap } = getListAttrs(node)
  return { kind, marker, taskMarker, markerGap }
}

export interface SplitListOptions {
  /**
   * The `strict` option of `dedentList`: `Enter` in an empty list item dedents
   * it. Defaults to `true`.
   */
  strict?: boolean | undefined
}

/**
 * Split the list item at the selection. An empty item dedents.
 */
export function splitList(options?: SplitListOptions): EditorCommand {
  const strict = options?.strict ?? true
  return chainCommands(splitListAtSelectedBlock, (state, dispatch) => {
    if (!(state.selection instanceof GardSelection.Text)) return false
    const { from, to } = state.sel
    const block = from.parent
    if (block.start !== to.parent.start || !block.node.isTextblock) return false
    const list = block.parent
    if (!list || !isListNode(list.node) || block.type === CodeBlock) return false

    const isEmpty = block.start === block.end
    if (block.index > 0) {
      // A block after the first one splits inside its item.
      const spec = splitTextblock(state, false)
      if (!spec) return false
      dispatch?.(spec)
      return true
    }
    return isEmpty ? exitEmptyItem(state, list, strict, dispatch) : splitItem(state, list, dispatch)
  })
}

const splitListAtSelectedBlock: EditorCommand = (state, dispatch) => {
  const { selection } = state
  if (!(selection instanceof GardSelection.Node) || !selection.node.isBlock) return false
  const { parent } = state.sel.to
  if (isListNode(selection.node) || !isListNode(parent.node)) return false
  if (parent.content.length !== 1) return false
  if (dispatch) {
    const transform = new ListTransform(state)
    const position = selection.to
    transform.change({
      from: position,
      insert: [Plot.End, createListTag(getSplitAttrs(parent.node)), Paragraph.create()],
    })
    transform.selectNear(position + 3)
    transform.fixLists()
    dispatch(transform.toSpec({ userEvent: 'split.list' }))
  }
  return true
}

function exitEmptyItem(
  state: GardState,
  list: Pos.Plot,
  strict: boolean,
  dispatch: Parameters<EditorCommand>[1],
): boolean {
  const transform = new ListTransform(state)
  const listEnd = state.doc.resolve(list.end)
  // The last item dedents as a whole. Any other item only loses its marker.
  const depth = list.isLast ? list.depth - 1 : list.depth
  const range = createBlockRange(state.sel.from, listEnd, depth)
  if (!dedentWholeRange(transform, range, strict)) return false
  if (dispatch) {
    transform.fixLists()
    dispatch(
      transform.toSpec({
        annotations: history.isolate.of('after'),
        userEvent: 'split.list',
        scrollIntoView: true,
      }),
    )
  }
  return true
}

function splitItem(
  state: GardState,
  list: Pos.Plot,
  dispatch: Parameters<EditorCommand>[1],
): boolean {
  if (!dispatch) return true
  const transform = new ListTransform(state)
  const { from, to } = state.selection
  if (from < to) transform.change({ from, to })

  const tag = createListTag(getSplitAttrs(list.node))
  const { parent: block, pos } = transform.from
  const atEnd = pos === block.end
  const listEnd = block.parent?.after ?? list.after

  if (pos === block.start) {
    transform.change({ from: list.before, insert: [tag.create([Paragraph.create()])] })
  } else if (atEnd && isCollapsedListNode(list.node)) {
    transform.change({ from: listEnd, insert: [tag.create([Paragraph.create()])] })
    transform.selectNear(listEnd)
  } else {
    // The end of a heading continues with a paragraph.
    const nextTag = atEnd ? Paragraph : block.tag
    transform.change({ from: pos, insert: [Plot.End, Plot.End, tag, nextTag] })
  }
  transform.fixLists()
  dispatch(transform.toSpec({ userEvent: 'split.list', scrollIntoView: true }))
  return true
}

/**
 * The textblock that holds the caret at its start, if any.
 */
function getBlockAtCaretStart(state: GardState): Pos.Plot | undefined {
  const { head } = state.sel
  const block = head.textblockParent
  return state.selection.isCursor && block?.start === head.pos ? block : undefined
}

/**
 * At the start of the first block of an item, unwrap the item. At the start of
 * its last block, move that block out of the item.
 */
export const joinListUp: EditorCommand = (state, dispatch) => {
  const block = getBlockAtCaretStart(state)
  const list = block?.parent
  if (!block || !list || !isListNode(list.node)) return false
  if (!block.isFirst && !block.isLast) return false
  if (dispatch) {
    const transform = new ListTransform(state)
    const end = state.doc.resolve(block.isFirst ? list.end : block.after)
    transform.lift(createBlockRange(state.sel.head, end, list.depth))
    dispatch(transform.toSpec({ userEvent: 'delete.backward', scrollIntoView: true }))
  }
  return true
}

/**
 * At the start of a block after a collapsed item, join the block to the visible
 * block of that item, before its hidden content.
 */
export const joinCollapsedListBackward: EditorCommand = (state, dispatch) => {
  let block = getBlockAtCaretStart(state)
  while (block?.isFirst && block.parent && !block.type.isolating) block = block.parent
  if (!block?.parent || block.type.isolating) return false
  const collapsed = block.parent.content[block.index - 1]
  if (!isCollapsedListNode(collapsed) || !collapsed.isPlot) return false

  const transform = new ListTransform(state)
  const { before: position, after, node } = block
  const target = position - collapsed.length + 1 + collapsed.content[0].length
  transform.change({ from: position, to: after })
  transform.change({ from: target, insert: [node] })

  const beforeBlock = findEdgeTextblock(transform.doc, target, -1)
  const afterBlock = findEdgeTextblock(transform.doc, target, 1)
  if (!beforeBlock || !afterBlock) return false
  if (dispatch) {
    transform.change(joinBlocks(beforeBlock, afterBlock))
    transform.selection = GardSelection.cursor(beforeBlock.end, -1)
    dispatch(transform.toSpec({ userEvent: 'join.backward', scrollIntoView: true }))
  }
  return true
}

/**
 * The textblock that ends right before `position` or starts right after it.
 */
function findEdgeTextblock(doc: Plot.Doc, position: number, dir: -1 | 1): Pos.Plot | undefined {
  while (true) {
    const pos = doc.resolve(position)
    const node: Node | null = dir < 0 ? pos.nodeBefore : pos.nodeAfter
    if (!node?.isPlot || node.type.isolating) return undefined
    position += dir
    if (node.inlineContent) return doc.resolve(position).parent
  }
}

/**
 * Join a middle block of an item to the block before it.
 */
const joinInsideList: EditorCommand = (state, dispatch) => {
  const block = getBlockAtCaretStart(state)
  if (!block?.parent || !isListNode(block.parent.node) || block.isFirst) return false
  const spec = joinBackward(state)
  if (!spec) return false
  dispatch?.(spec)
  return true
}

export const enterInList: EditorCommand = /* @__PURE__ */ chainCommands(
  protectCollapsed,
  /* @__PURE__ */ splitList(),
  splitSelectedBlocks,
)

export const backspaceInList: EditorCommand = /* @__PURE__ */ chainCommands(
  protectCollapsed,
  deleteSelectedContent,
  joinListUp,
  joinCollapsedListBackward,
  joinInsideList,
)

export const deleteInList: EditorCommand = /* @__PURE__ */ chainCommands(
  protectCollapsed,
  deleteSelectedContent,
)

export interface UnwrapListOptions {
  /**
   * Unwrap only lists of this kind.
   */
  kind?: ListKind | undefined
}

/**
 * Unwrap the list items around the selection.
 */
export function unwrapList({ kind }: UnwrapListOptions = {}): EditorCommand {
  const isTarget = (node: Node) => {
    return isListNode(node) && (!kind || getListAttrs(node).kind === kind)
  }
  return (state, dispatch) => {
    const range = findUnwrapRange(state, isTarget)
    if (!range) return false
    if (dispatch) {
      const transform = new ListTransform(state)
      unwrapListsRange(transform, range)
      dispatch(transform.toSpec({ userEvent: 'unwrap', scrollIntoView: true }))
    }
    return true
  }
}

function findUnwrapRange(
  state: GardState,
  isTarget: (node: Node) => boolean,
): BlockRange | undefined {
  const { from, to } = state.sel
  const { selection } = state
  if (selection instanceof GardSelection.Node && isTarget(selection.node)) {
    return createBlockRange(from, to, from.depth)
  }
  const range = findBlockRange(from, to)
  if (!range) return undefined
  const { parent, startIndex, endIndex, depth } = range
  const nodes = parent.content.slice(startIndex, endIndex)
  if (nodes.length > 0 && nodes.every((node) => isTarget(node))) return range
  if (isTarget(parent)) return createBlockRange(from, to, depth - 1)
  return undefined
}

/**
 * Wrap each selected block in a list item. A selected list item changes to the
 * given attributes instead.
 */
export function wrapInList(attrs: MeowdownListAttrs = {}): EditorCommand {
  return (state, dispatch) => {
    const { from, to } = state.sel
    let range = findBlockRange(from, to)
    if (!range) return false
    const { startIndex, endIndex, depth } = range
    const hasTextblock = range.parent.content
      .slice(startIndex, endIndex)
      .some((node) => node.isPlot && node.inlineContent)
    if (hasTextblock && isListNode(range.parent) && startIndex === 0) {
      range = createBlockRange(from, to, depth - 1)
    }
    if (!isBlockContainer(range.parent)) return false
    if (dispatch) {
      const transform = new ListTransform(state)
      let end = range.end
      for (const node of range.parent.content
        .slice(range.startIndex, range.endIndex)
        .toReversed()) {
        const start = end - node.length
        if (isListNode(node)) transform.setListAttrs(start, attrs)
        else transform.wrap(start, end, attrs)
        end = start
      }
      dispatch(transform.toSpec({ userEvent: 'wrap' }))
    }
    return true
  }
}

/**
 * Unwrap a list of the given kind. Convert another kind of list, and wrap any
 * other block.
 */
export function toggleList(attrs: MeowdownListAttrs = {}): EditorCommand {
  return chainCommands(unwrapList({ kind: attrs.kind }), wrapInList(attrs))
}

/**
 * Insert an empty list item at the block boundary closest to the caret.
 */
export function insertList(attrs?: MeowdownListAttrs): EditorCommand {
  return (state, dispatch) => {
    const position = findInsertPosition(state.sel.anchor)
    if (position == null) return false
    if (dispatch) {
      const transform = new ListTransform(state)
      const item = createListTag(attrs).create([Paragraph.create()])
      transform.change({ from: position, insert: [item] })
      transform.selectNear(position + item.length)
      dispatch(transform.toSpec({ userEvent: 'insert' }))
    }
    return true
  }
}

/**
 * Move the selected list items up or down among their siblings. The first and
 * the last item move out of their parent item.
 */
export function moveList(direction: 'up' | 'down'): EditorCommand {
  return (state, dispatch) => {
    const transform = new ListTransform(state)
    if (!moveLists(transform, direction, true)) return false
    if (dispatch) {
      transform.fixLists()
      dispatch(transform.toSpec({ userEvent: 'move', scrollIntoView: true }))
    }
    return true
  }
}

function moveLists(
  transform: ListTransform,
  direction: 'up' | 'down',
  canDedent: boolean,
): boolean {
  const range = findListsRange(transform.from, transform.to)
  if (!range) return false
  const { parent, start, end, startIndex, endIndex } = range
  const sibling = direction === 'up' ? parent.content.at(startIndex - 1) : parent.content[endIndex]

  // The first block of a parent keeps its place, unless it is a list item.
  const canSwap =
    direction === 'up'
      ? startIndex >= 2 || (startIndex === 1 && isListNode(sibling))
      : endIndex < parent.content.length
  if (canSwap && sibling) {
    transform.change(
      direction === 'up'
        ? [
            { from: start - sibling.length, to: start },
            { from: end, insert: [sibling] },
          ]
        : [
            { from: start, insert: [sibling] },
            { from: end, to: end + sibling.length },
          ],
    )
    return true
  }
  return (
    canDedent &&
    isListNode(parent) &&
    transform.lift(range) &&
    moveLists(transform, direction, false)
  )
}
