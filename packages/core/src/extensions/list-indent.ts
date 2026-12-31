import { Plot, type Pos } from 'wordgard/doc'

import type { EditorCommand } from '../editor/command.ts'

import { expandCollapsedAtSelection } from './list-collapse.ts'
import {
  createBlockRange,
  createListTag,
  findBlockRange,
  findListsRange,
  getIndexAt,
  getListAttrs,
  getPosAtIndex,
  isBlockContainer,
  isCollapsedListNode,
  isListNode,
  isListsRange,
  ListTransform,
  zoomInRange,
  type BlockRange,
} from './list-transform.ts'

export interface IndentListOptions {
  /**
   * The start of the range. Defaults to the start of the selection.
   */
  from?: number | undefined
  /**
   * The end of the range. Defaults to the end of the selection.
   */
  to?: number | undefined
  /**
   * When `true`, the command never leaves a list item whose first child is
   * another list item, so a block is never more than one level deeper than the
   * block before it. Defaults to `true`.
   */
  strict?: boolean | undefined
}

export type DedentListOptions = IndentListOptions

function isAtStartBlockBoundary(pos: Pos, minDepth: number): boolean {
  for (let depth = minDepth; depth <= pos.depth; depth++) {
    if (!pos.parentAt(depth).node.inlineContent && getIndexAt(pos, depth) !== 0) return false
  }
  return true
}

function isAtEndBlockBoundary(pos: Pos, minDepth: number): boolean {
  for (let depth = minDepth; depth <= pos.depth; depth++) {
    const { node } = pos.parentAt(depth)
    if (!node.inlineContent && getIndexAt(pos, depth) !== node.content.length - 1) return false
  }
  return true
}

function isInCollapsedList(pos: Pos): boolean {
  return pos.matchingParent(isCollapsedListNode) != null
}

/**
 * Increase the indentation of the selected list items.
 */
export function indentList(options?: IndentListOptions): EditorCommand {
  const strict = options?.strict ?? true
  return (state, dispatch) => {
    const transform = new ListTransform(state)
    const from = state.doc.resolve(options?.from ?? state.selection.from)
    const to = state.doc.resolve(options?.to ?? state.selection.to)
    const range = findListsRange(from, to) ?? findBlockRange(from, to)
    if (!range || !indentRange(transform, range, strict, false, false)) return false
    if (dispatch) {
      transform.fixLists()
      expandCollapsedAtSelection(transform)
      dispatch(transform.toSpec({ userEvent: 'indent' }))
    }
    return true
  }
}

function indentRange(
  transform: ListTransform,
  range: BlockRange,
  strict: boolean,
  startsAtBoundary: boolean,
  endsAtBoundary: boolean,
): boolean {
  const { from, to, depth, startIndex, endIndex } = range
  const splitAt = !(startsAtBoundary || isAtStartBlockBoundary(from, depth + 1))
    ? startIndex + 1
    : !(endsAtBoundary || isAtEndBlockBoundary(to, depth + 1) || isInCollapsedList(to))
      ? endIndex - 1
      : undefined
  if (splitAt == null) return indentWholeRange(transform, range, strict)
  if (endIndex - startIndex === 1) {
    const inner = zoomInRange(range)
    return inner != null && indentRange(transform, inner, strict, false, false)
  }
  return splitAndIndentRange(transform, range, strict, splitAt)
}

function splitAndIndentRange(
  transform: ListTransform,
  range: BlockRange,
  strict: boolean,
  splitIndex: number,
): boolean {
  const { from, to, depth } = range
  const splitPosition = getPosAtIndex(from, splitIndex, depth)
  const firstRange = findBlockRange(from, transform.doc.resolve(splitPosition - 1))
  if (!firstRange) return false

  const getSecondFrom = transform.track(splitPosition + 1)
  const getSecondTo = transform.track(to.pos)

  // In strict mode the whole selection must be indentable. The caller drops
  // the transform when this function returns `false`.
  if (!indentRange(transform, firstRange, strict, false, true) && strict) return false

  const secondRange = findBlockRange(
    transform.doc.resolve(getSecondFrom()),
    transform.doc.resolve(getSecondTo()),
  )
  if (secondRange && !indentRange(transform, secondRange, strict, true, false) && strict) {
    return false
  }
  return true
}

function indentWholeRange(transform: ListTransform, range: BlockRange, strict: boolean): boolean {
  const { parent, start, end, startIndex } = range
  if (!isBlockContainer(parent)) return false

  // Move the range into the list item before it.
  if (startIndex > 0 && isListNode(parent.content[startIndex - 1])) {
    transform.change([
      { from: start - 1, to: start },
      { from: end, insert: [Plot.End] },
    ])
    return true
  }

  // Wrap the range when the new item shows no extra marker.
  const first = parent.content.at(startIndex)
  const startsWithList = isListNode(first)
  if (startsWithList || (startIndex === 0 && isListNode(parent))) {
    if (strict && !willWrapperBeJoined(range, startsWithList)) return false
    transform.wrap(start, end, getListAttrs(startsWithList ? first : parent))
    return true
  }
  return false
}

/**
 * Wrapping leaves a list item that starts with another item: the wrapper, or
 * the parent of the range. Whether `fixLists` will join it into an item before it.
 */
function willWrapperBeJoined(range: BlockRange, startsWithList: boolean): boolean {
  const { from, depth, parent, startIndex } = range
  if (startsWithList) return startIndex > 0 && isListNode(parent.content[startIndex - 1])
  const index = getIndexAt(from, depth - 1)
  return index > 0 && isListNode(from.parentAt(depth - 1).content[index - 1])
}

/**
 * Decrease the indentation of the selected list items.
 */
export function dedentList(options?: DedentListOptions): EditorCommand {
  const strict = options?.strict ?? true
  return (state, dispatch) => {
    const transform = new ListTransform(state)
    const from = state.doc.resolve(options?.from ?? state.selection.from)
    const to = state.doc.resolve(options?.to ?? state.selection.to)
    const range = findListsRange(from, to)
    if (!range || !dedentRange(transform, range, strict, false, false)) return false
    if (dispatch) {
      transform.fixLists()
      expandCollapsedAtSelection(transform)
      dispatch(transform.toSpec({ userEvent: 'dedent' }))
    }
    return true
  }
}

function dedentRange(
  transform: ListTransform,
  range: BlockRange,
  strict: boolean,
  startsAtBoundary: boolean,
  endsAtBoundary: boolean,
): boolean {
  const { from, to, depth, startIndex, endIndex, parent } = range

  if (!startsAtBoundary && !isAtStartBlockBoundary(from, depth + 1)) {
    if (endIndex - startIndex === 1) {
      const inner = zoomInRange(range)
      return inner != null && dedentRange(transform, inner, strict, false, false)
    }
    return splitAndDedentRange(transform, range, strict, startIndex + 1)
  }

  if (!endsAtBoundary && !isAtEndBlockBoundary(to, depth + 1)) {
    fixEndBoundary(transform, range, strict)
    const endOfParent = to.parentAt(depth).end
    const { doc } = transform
    const whole = createBlockRange(doc.resolve(from.pos), doc.resolve(endOfParent), depth)
    return dedentRange(transform, whole, strict, false, true)
  }

  if (startIndex === 0 && endIndex === parent.content.length && isListNode(parent)) {
    return dedentWholeRange(transform, createBlockRange(from, to, depth - 1), strict)
  }
  return dedentWholeRange(transform, range, strict)
}

function splitAndDedentRange(
  transform: ListTransform,
  range: BlockRange,
  strict: boolean,
  splitIndex: number,
): boolean {
  const { from, to, depth } = range
  const splitPosition = getPosAtIndex(from, splitIndex, depth)
  const firstRange = findBlockRange(from, transform.doc.resolve(splitPosition - 1))
  if (!firstRange) return false

  const getSecondFrom = transform.track(splitPosition + 1)
  const getSecondTo = transform.track(to.pos)

  dedentRange(transform, firstRange, strict, false, true)

  const secondFrom = transform.doc.resolve(getSecondFrom())
  const secondTo = transform.doc.resolve(getSecondTo())
  const secondRange = findBlockRange(secondFrom, secondTo)
  if (secondRange && secondRange.depth >= depth) {
    dedentRange(transform, createBlockRange(secondFrom, secondTo, depth), strict, true, false)
  }
  return true
}

export function dedentWholeRange(
  transform: ListTransform,
  range: BlockRange,
  strict: boolean,
): boolean {
  if (!isListNode(range.parent) && isListsRange(range)) {
    unwrapListsRange(transform, range)
    return true
  }
  return liftWithSiblings(transform, range, strict)
}

/**
 * Remove the list items of a lists range and keep their content.
 */
export function unwrapListsRange(transform: ListTransform, range: BlockRange): void {
  let position = range.start
  const changes = range.parent.content.slice(range.startIndex, range.endIndex).flatMap((node) => {
    const start = position
    position += node.length
    return [
      { from: start, to: start + 1 },
      { from: position - 1, to: position },
    ]
  })
  transform.change(changes)
}

function liftWithSiblings(transform: ListTransform, range: BlockRange, strict: boolean): boolean {
  const { from, to, depth } = range
  const { doc } = transform
  if (strict && planTrailingSiblings(range) === 'hide') {
    const endOfParent = doc.resolve(to.parentAt(depth).end)
    return transform.lift(createBlockRange(from, endOfParent, depth))
  }
  if (moveTrailingSiblings(transform, range)) {
    range = createBlockRange(transform.doc.resolve(from.pos), transform.doc.resolve(to.pos), depth)
  }
  return transform.lift(range)
}

/**
 * What happens to the siblings after a range when the range moves out of its
 * parent list item:
 *
 * - `none`: there are no siblings after the range.
 * - `append`: they become children of the last block in the range.
 * - `wrap`: a new list item with a marker wraps them, to keep their depth.
 * - `hide`: like `wrap`, but the new item starts with a list item, so it has no
 *   marker.
 */
type TrailingSiblingsPlan = 'none' | 'append' | 'wrap' | 'hide'

function planTrailingSiblings({ parent, endIndex }: BlockRange): TrailingSiblingsPlan {
  const last = parent.content.at(endIndex - 1)
  if (endIndex === 0 || endIndex >= parent.content.length || !last) return 'none'
  if (last.isPlot && isBlockContainer(last)) return 'append'
  return isListNode(parent.content[endIndex]) ? 'hide' : 'wrap'
}

function moveTrailingSiblings(transform: ListTransform, range: BlockRange): boolean {
  const plan = planTrailingSiblings(range)
  if (plan === 'none') return false
  const { to, depth, end } = range
  const endOfParent = to.parentAt(depth).end
  if (plan === 'append') {
    transform.change([
      { from: end - 1, to: end },
      { from: endOfParent, insert: [Plot.End] },
    ])
  } else {
    transform.change([
      { from: end, insert: [createListTag()] },
      { from: endOfParent, insert: [Plot.End] },
    ])
  }
  return true
}

function fixEndBoundary(transform: ListTransform, range: BlockRange, strict: boolean): void {
  const { to, depth } = range
  if (range.endIndex - range.startIndex >= 2) {
    const lastStart = to.doc.resolve(getPosAtIndex(to, range.endIndex - 1, depth))
    range = createBlockRange(lastStart, to, depth)
  }

  const inner = zoomInRange(range)
  if (inner) {
    fixEndBoundary(transform, inner, strict)
    const { doc } = transform
    range = createBlockRange(doc.resolve(range.from.pos), doc.resolve(range.to.pos), depth)
  }

  // In strict mode the trailing siblings stay inside the outer item, so they
  // move one level up with it.
  if (strict && planTrailingSiblings(range) === 'hide') return

  moveTrailingSiblings(transform, range)
}
