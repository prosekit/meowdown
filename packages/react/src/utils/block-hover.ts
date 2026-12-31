import { isHTMLElement, throttle } from '@ocavue/utils'
import type { Node as DocNode, Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { getClientRect, type Rect } from './client-rect.ts'

/**
 * The block under the pointer.
 */
export interface BlockHover {
  /**
   * The position before the block.
   */
  readonly pos: number
  readonly node: DocNode
  /**
   * Measures the first line of the block, or returns `undefined` when the
   * block left the page.
   */
  readonly getAnchorRect: () => Rect | undefined
}

const POINTER_THROTTLE_MS = 200
const SAME_POINT_THROTTLE_MS = 100
const DEFAULT_LINE_HEIGHT_PX = 24

function isWithinRect(rect: Rect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

interface BlockHit {
  readonly pos: number
  readonly node: DocNode
}

function findChildAtHeight(
  view: Wordgard,
  parent: Plot,
  start: number,
  y: number,
): BlockHit | undefined {
  const children: BlockHit[] = []
  let pos = start
  for (const node of parent.content) {
    children.push({ pos, node })
    pos += node.length
  }
  let low = 0
  let high = children.length - 1
  while (low <= high) {
    const middle = high - ((high - low) >> 1)
    const element = view.nodeDOM(children[middle].pos)
    if (!element) return undefined
    const rect = getClientRect(element)
    if (rect.top > y) high = middle - 1
    else if (rect.bottom < y) low = middle + 1
    else return children[middle]
  }
  return undefined
}

function findBlockAtPoint(view: Wordgard, x: number, y: number): BlockHit | undefined {
  if (!isWithinRect(getClientRect(view.contentDOM), x, y)) return undefined
  let hit = findChildAtHeight(view, view.state.doc, 0, y)
  while (hit) {
    const { node, pos } = hit
    if (!node.isPlot || node.isTextblock || node.type.isolating) return hit
    hit = findChildAtHeight(view, node, pos + 1, y)
  }
  return undefined
}

function getFirstLineRect(element: Element): Rect {
  const rect = getClientRect(element)
  const style = getComputedStyle(element)
  const parse = (value: string) => Number.parseInt(value, 10) || 0
  const top = rect.top + parse(style.paddingTop) + parse(style.borderTopWidth)
  return {
    top,
    right: rect.right + parse(style.marginRight),
    bottom: top + (parse(style.lineHeight) || DEFAULT_LINE_HEIGHT_PX),
    left: rect.left - parse(style.marginLeft),
  }
}

function getAnchorRect(line: Element, container: Element): Rect | undefined {
  if (!line.isConnected || !container.isConnected) return undefined
  const lineRect = getFirstLineRect(line)
  if (container === line) return lineRect
  const { left, right } = getClientRect(container)
  return { top: lineRect.top, bottom: lineRect.bottom, left, right }
}

function findBlockHover(view: Wordgard, x: number, y: number): BlockHover | undefined {
  if (!view.connected) return undefined
  const hit = findBlockAtPoint(view, x, y)
  if (!hit) return undefined
  const line = view.nodeDOM(hit.pos)
  if (!line || !isHTMLElement(line)) return undefined

  // The first child of a list item or a blockquote gives its handle to the
  // parent.
  const { parent, index } = view.state.doc.resolve(hit.pos)
  const isFirstChild = parent.parent != null && index === 0
  const container = isFirstChild ? view.nodeDOM(parent.before) : line
  if (!container) return undefined
  return {
    pos: isFirstChild ? parent.before : hit.pos,
    node: isFirstChild ? parent.node : hit.node,
    getAnchorRect: () => getAnchorRect(line, container),
  }
}

/**
 * Calls `onHover` with the block under the pointer, and with `undefined` when
 * the pointer leaves the blocks or the user types.
 */
export function defineBlockHover(
  onHover: (hover: BlockHover | undefined) => void,
): GardState.Extension {
  let lastX = -1
  let lastY = -1
  let lastTime = -1

  const handlePointer = ({ x, y }: PointerEvent, view: Wordgard): void => {
    const now = Date.now()
    if (lastX === x && lastY === y && now - lastTime < SAME_POINT_THROTTLE_MS) return
    lastX = x
    lastY = y
    lastTime = now
    onHover(findBlockHover(view, x, y))
  }

  return [
    Wordgard.domEventObserver('pointermove', throttle(handlePointer, POINTER_THROTTLE_MS)),
    Wordgard.domEventObserver('pointerenter', handlePointer),
    Wordgard.domEventObserver('pointerout', handlePointer),
    Wordgard.domEventObserver('keypress', () => onHover(undefined)),
  ]
}
