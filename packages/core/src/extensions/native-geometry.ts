import type { ChangeSet, Pos } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { tryCoordsAtPos } from '../utils/caret-coords.ts'

import { measureCaretRect, type CaretRect } from './caret-rect.ts'
import { getRestPosition } from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { ATOM_SOURCE_MARK_NAMES } from './mark-names.ts'
import { getMarkRangeStrictlyAround } from './mark-range.ts'

interface CaretPoint {
  pos: number
  side: -1 | 1
  rect: CaretRect | undefined
}

class PointPosition {
  readonly pos: number
  readonly side: -1 | 1
  readonly target: number | null

  constructor(pos: number, side: -1 | 1, target: number | null) {
    this.pos = pos
    this.side = side
    this.target = target
  }

  /**
   * Wordgard maps the start of a mouse selection when the document changes.
   */
  map(changes: ChangeSet): PointPosition {
    const target = this.target == null ? null : changes.mapPos(this.target, 1, 'after')
    return new PointPosition(changes.mapPos(this.pos), this.side, target)
  }
}

function getTextblock(state: GardState, pos: number): Pos.Plot | null {
  return state.doc.resolve(pos).textblockParent
}

function getEditablePos(view: Wordgard, node: Node, offset: number): number | undefined {
  if (!view.contentDOM.contains(node)) return
  const element = node instanceof Element ? node : node.parentElement
  if (element?.closest('[contenteditable]') !== view.contentDOM) return
  const pos = view.posAtDOM(node, offset)
  return getTextblock(view.state, pos) ? pos : undefined
}

/**
 * Where the browser moves a caret from `pos`, or undefined when that is not in
 * a textblock. The DOM selection is the same before and after the call.
 */
function modifyCaret(
  view: Wordgard,
  pos: number,
  side: -1 | 1,
  forward: boolean,
  granularity: 'line' | 'lineboundary',
): number | undefined {
  const selection = view.contentDOM.ownerDocument.getSelection()
  if (!selection) return
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  const origin = view.domAtPos(pos, side)
  selection.collapse(origin.node, origin.offset)
  selection.modify('move', forward ? 'forward' : 'backward', granularity)
  const landing = selection.focusNode
  const landingOffset = selection.focusOffset
  if (anchorNode && focusNode) {
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset)
  } else {
    selection.removeAllRanges()
  }
  return landing ? getEditablePos(view, landing, landingOffset) : undefined
}

function getPosFromPoint(view: Wordgard, x: number, y: number): number | undefined {
  const { ownerDocument } = view.contentDOM
  if (typeof ownerDocument.caretPositionFromPoint === 'function') {
    const position = ownerDocument.caretPositionFromPoint(x, y)
    return position ? getEditablePos(view, position.offsetNode, position.offset) : undefined
  }
  const range = ownerDocument.caretRangeFromPoint(x, y)
  return range ? getEditablePos(view, range.startContainer, range.startOffset) : undefined
}

function getCenter(rect: CaretRect): number {
  return rect.top + rect.height / 2
}

function containsCenter(line: CaretRect, rect: CaretRect): boolean {
  const center = getCenter(rect)
  return center > line.top && center < line.top + line.height
}

function isOnLine(rect: CaretRect, line: CaretRect): boolean {
  return containsCenter(line, rect) || containsCenter(rect, line)
}

// At a soft wrap, one position has a place on two lines.
function isAtWrap(view: Wordgard, pos: number): boolean {
  const before = tryCoordsAtPos(view, pos, -1)
  const after = tryCoordsAtPos(view, pos, 1)
  return !!before && !!after && before.bottom <= (after.top + after.bottom) / 2
}

/**
 * A DOM position belongs to the later line of a soft wrap. To start from the
 * end of the earlier line, step back one character.
 */
function getMotionOrigin(view: Wordgard, start: GardSelection): GardSelection {
  if (start.headSide === 1 || !isAtWrap(view, start.head)) return start
  return start.nextNormalCursor(view.state, false) ?? start
}

function getCaretPoint(view: Wordgard, pos: number, y: number): CaretPoint {
  const before = measureCaretRect(view, pos, -1)
  const after = measureCaretRect(view, pos, 1)
  const getDistance = (rect: CaretRect | undefined) => {
    return rect ? Math.abs(getCenter(rect) - y) : Infinity
  }
  return getDistance(before) < getDistance(after)
    ? { pos, side: -1, rect: before }
    : { pos, side: 1, rect: after }
}

// The edge of an atom unit that is closest to `x` when `pos` is in its source.
function getAtomEdge(view: Wordgard, pos: number, x: number): number {
  const unit = getMarkRangeStrictlyAround(view.state, pos, ATOM_SOURCE_MARK_NAMES)
  if (!unit) return pos
  const start = measureCaretRect(view, unit.from, 1)
  const end = measureCaretRect(view, unit.to, -1)
  if (!start || !end) return pos
  return Math.abs(start.left - x) <= Math.abs(end.left - x) ? unit.from : unit.to
}

// Beside a hidden run, a point is outside the marked text, as for a click.
function getOuterPos(state: GardState, pos: number): number {
  return getMarkMode(state) === 'hide' ? getRestPosition(state, pos, pos, true) : pos
}

/**
 * The outermost block around `block` that a vertical motion leaves: a table row
 * when `block` is a cell, or `block`.
 */
function getVerticalBlock(block: Pos.Plot): Pos.Plot {
  let result = block
  for (let plot = block; plot.parent; plot = plot.parent) {
    if (plot.parent.type.orientation === 'row') result = plot.parent
  }
  return result
}

/**
 * The first selectable block atom between two positions in the given direction.
 */
function findSelectableBlock(
  state: GardState,
  near: number,
  far: number,
  goalColumn: number | undefined,
): GardSelection | undefined {
  const forward = near <= far
  const from = Math.min(near, far)
  const to = Math.max(near, far)
  let found: GardSelection | undefined
  state.doc.iterate(from, to, (node, pos) => {
    if ((found && forward) || (node.isPlot && node.isTextblock)) return false
    if (!node.type.isSelectable || !state.isAtom(node.type)) return true
    if (pos >= from && pos + node.length <= to) {
      found = GardSelection.node(pos, node, goalColumn)
    }
    return false
  })
  return found
}

function isHiddenTextblock(view: Wordgard, block: Pos.Plot): boolean {
  const { node } = view.domAtPos(block.start, 1)
  const element = node instanceof Element ? node : node.parentElement
  return element?.getClientRects().length === 0
}

/**
 * The next caret position outside the block that ends at `edge`: a position
 * between two blocks, a selectable block, or the near edge of a textblock that
 * has a box.
 */
export function findNextBlockCaret(
  view: Wordgard,
  edge: number,
  forward: boolean,
  allowNode: boolean,
  goalColumn: number | undefined,
): GardSelection | undefined {
  const { state } = view
  let next = GardSelection.cursor(edge).nextNormalCursor(state, forward)
  while (true) {
    const block = next && getTextblock(state, next.head)
    if (!next || !block || !isHiddenTextblock(view, block)) break
    next = GardSelection.cursor(forward ? block.end : block.start).nextNormalCursor(state, forward)
  }
  const node = allowNode
    ? findSelectableBlock(state, edge, next?.head ?? (forward ? state.doc.length : 0), goalColumn)
    : undefined
  return node ?? next ?? undefined
}

interface LineMotion {
  view: Wordgard
  start: GardSelection
  forward: boolean
  allowNode: boolean
  block: Pos.Plot
  outer: Pos.Plot
  caret: CaretRect
  goalColumn: number
  x: number
}

function isBeyondCaret({ caret, forward }: LineMotion, { rect }: CaretPoint): boolean {
  if (!rect || isOnLine(rect, caret)) return false
  return forward ? getCenter(rect) > getCenter(caret) : getCenter(rect) < getCenter(caret)
}

/**
 * Where the browser moves the caret, when that is on another line and not in
 * another cell of the same table row.
 */
function findNativeLine(motion: LineMotion): CaretPoint | undefined {
  const { view, start, forward, block, outer, caret, x } = motion
  const origin = getMotionOrigin(view, start)
  const landing = modifyCaret(view, origin.head, origin.headSide, forward, 'line')
  if (landing == null) return
  const isInBlock = landing >= block.start && landing <= block.end
  if (!isInBlock && outer !== block && landing > outer.start && landing < outer.end) return
  const y = forward ? caret.top + 1.5 * caret.height : caret.top - caret.height / 2
  const point = getCaretPoint(view, getAtomEdge(view, landing, x), y)
  return isBeyondCaret(motion, point) ? point : undefined
}

/**
 * The selection outside the textblock, or a point on a line in the next
 * textblock.
 */
function findOuterLine(motion: LineMotion): GardSelection | CaretPoint | undefined {
  const { view, forward, allowNode, block, outer, goalColumn } = motion
  const isCell = outer !== block
  const [start, end] = isCell ? [outer.before, outer.after] : [block.start, block.end]
  const next = findNextBlockCaret(view, forward ? end : start, forward, allowNode, goalColumn)
  if (!next || next instanceof GardSelection.Node) return next
  if (getTextblock(view.state, next.head)) {
    const rect = measureCaretRect(view, next.head, next.headSide)
    const point = { pos: next.head, side: next.headSide, rect }
    return isBeyondCaret(motion, point) ? point : undefined
  }
  // A table at the document edge: go to its corner cell first.
  const corner = forward ? outer.end - 1 : outer.start + 1
  if (isCell && (corner < block.start || corner > block.end)) {
    return GardSelection.cursor(corner, forward ? -1 : 1, goalColumn)
  }
  return allowNode ? next : undefined
}

/**
 * The point on the line of `target` that is closest to the goal column.
 */
function alignToGoal({ view, x }: LineMotion, target: CaretPoint): CaretPoint {
  if (!target.rect) return target
  const { state } = view
  const y = getCenter(target.rect)
  const pos = getPosFromPoint(view, x, y)
  if (pos == null) return target
  const aligned = getCaretPoint(view, getAtomEdge(view, getOuterPos(state, pos), x), y)
  const isSameLine =
    aligned.rect &&
    isOnLine(aligned.rect, target.rect) &&
    getTextblock(state, aligned.pos)?.start === getTextblock(state, target.pos)?.start
  // Of two positions at the same place, the browser's own one wins.
  const isCloser =
    aligned.rect && Math.abs(aligned.rect.left - x) + 1 < Math.abs(target.rect.left - x)
  return isSameLine && isCloser ? aligned : target
}

function moveByOneLine(
  view: Wordgard,
  start: GardSelection,
  forward: boolean,
  allowNode: boolean,
): GardSelection | null {
  const { state } = view
  const block = getTextblock(state, start.head)
  if (!block) {
    return findNextBlockCaret(view, start.head, forward, allowNode, start.goalColumn) ?? null
  }

  const caret = measureCaretRect(view, start.head, start.headSide)
  if (!caret) return null
  const content = view.contentDOM.getBoundingClientRect()
  const goalColumn =
    start.goalColumn ?? (state.textLTR ? caret.left - content.left : content.right - caret.left)
  const x = state.textLTR ? content.left + goalColumn : content.right - goalColumn
  const outer = getVerticalBlock(block)
  const motion = { view, start, forward, allowNode, block, outer, caret, goalColumn, x }

  let target = findNativeLine(motion)
  if (!target || target.pos < block.start || target.pos > block.end) {
    const next = findOuterLine(motion)
    if (next instanceof GardSelection) return next
    target ??= next
  }
  if (target) {
    const { pos, side } = alignToGoal(motion, target)
    return GardSelection.cursor(pos, side, goalColumn)
  }
  // On the last line, the browser moves the caret to the end of the line.
  const edge = forward ? block.end : block.start
  if (outer !== block || edge === start.head) return null
  return GardSelection.cursor(edge, forward ? -1 : 1, goalColumn)
}

/**
 * The caret one visual line from `start`, or at least `distance` pixels away.
 */
function moveVertically(
  view: Wordgard,
  start: GardSelection,
  forward: boolean,
  distance: number,
  allowNode: boolean,
): GardSelection | null {
  if (distance <= 0) return moveByOneLine(view, start, forward, allowNode)
  const origin = measureCaretRect(view, start.head, start.headSide)
  if (!origin) return null
  let moved: GardSelection | null = null
  let lastY = getCenter(origin)
  while (true) {
    const next = moveByOneLine(view, moved ?? start, forward, false)
    const rect = next && measureCaretRect(view, next.head, next.headSide)
    if (!rect) return moved
    const y = getCenter(rect)
    if (forward ? y <= lastY : y >= lastY) return moved
    moved = next
    lastY = y
    if (Math.abs(y - getCenter(origin)) >= distance) return moved
  }
}

function moveToLineBoundary(
  view: Wordgard,
  start: GardSelection,
  forward: boolean,
): GardSelection.Text | null {
  const block = getTextblock(view.state, start.head)
  if (!block) return null
  const side = forward ? -1 : 1
  const origin = getMotionOrigin(view, start)
  if (origin !== start && forward) return GardSelection.cursor(start.head, side)
  const landing = modifyCaret(view, origin.head, origin.headSide, forward, 'lineboundary')
  const pos = Math.max(block.start, Math.min(block.end, landing ?? start.head))
  return GardSelection.cursor(pos, side)
}

/**
 * Let the browser decide which position a point and a line motion lead to.
 *
 * Hidden Markdown syntax has no box, and Wordgard measures the box of every
 * character.
 */
// TODO: Remove when Wordgard supports text without a box. In 0.8.0
// `TextTile.posAtCoordsInner` throws for it, and `moveVertically` finds the line
// it started from.
export function installNativeGeometry(view: Wordgard): void {
  const measurePosAtCoords = view.posAtCoords.bind(view)

  view.moveVertically = (start, forward, distance, allowNode) => {
    return moveVertically(view, start, forward, distance ?? 0, allowNode ?? false)
  }
  view.moveToLineBoundary = (start, forward) => moveToLineBoundary(view, start, forward)
  view.posAtCoords = ({ x, y }) => {
    let measured: ReturnType<Wordgard['posAtCoords']> | undefined
    try {
      measured = measurePosAtCoords({ x, y })
    } catch {
      // The point is next to text without a box.
    }
    if (measured?.target != null) return measured
    const pos = getPosFromPoint(view, x, y)
    if (pos != null) return new PointPosition(pos, getCaretPoint(view, pos, y).side, null)
    return measured ?? new PointPosition(0, 1, null)
  }
}
