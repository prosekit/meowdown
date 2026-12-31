import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { tryCoordsAtPos } from '../utils/caret-coords.ts'

import { measureCaretScrollRect } from './caret-rect.ts'

const SCROLL_MARGIN_PX = 5

interface Rect {
  left: number
  right: number
  top: number
  bottom: number
}

// Wordgard scrolls to coordsAtPos(head, headSide), but every position beside an
// atom unit or hidden syntax measures as a dimensionless point. Take over
// exactly there, with the same geometry the virtual caret draws.
function handleScroll(wg: Wordgard, target: { from: number; to: number }): boolean {
  const { selection } = wg.state
  if (target.from !== target.to || target.from !== selection.head) return false
  if (tryCoordsAtPos(wg, selection.head, selection.headSide) != null) return false
  const caret = measureCaretScrollRect(wg)
  if (caret == null) return false
  scrollRectIntoView(wg, {
    left: caret.left,
    right: caret.left,
    top: caret.top,
    bottom: caret.top + caret.height,
  })
  return true
}

function getCoveredMargins(wg: Wordgard): Rect {
  const margins: Rect = { left: 0, right: 0, top: 0, bottom: 0 }
  for (const source of wg.state.facet(Wordgard.coveredMargins)) {
    const covered = source(wg)
    if (!covered) continue
    margins.left = Math.max(margins.left, covered.left ?? 0)
    margins.right = Math.max(margins.right, covered.right ?? 0)
    margins.top = Math.max(margins.top, covered.top ?? 0)
    margins.bottom = Math.max(margins.bottom, covered.bottom ?? 0)
  }
  return margins
}

function parentNode(node: Node): Node | null {
  const parent = (node as HTMLSlotElement).assignedSlot ?? node.parentNode
  return parent?.nodeType === 11 ? (parent as ShadowRoot).host : parent
}

function windowRect(doc: Document): Rect {
  const viewport = doc.defaultView?.visualViewport
  if (viewport) return { left: 0, right: viewport.width, top: 0, bottom: viewport.height }
  return {
    left: 0,
    right: doc.documentElement.clientWidth,
    top: 0,
    bottom: doc.documentElement.clientHeight,
  }
}

function clientRect(node: HTMLElement): Rect {
  const rect = node.getBoundingClientRect()
  // Adjust for elements with style "transform: scale()"
  const scaleX = rect.width / node.offsetWidth || 1
  const scaleY = rect.height / node.offsetHeight || 1
  // Make sure scrollbar width isn't included in the rectangle
  return {
    left: rect.left,
    right: rect.left + node.clientWidth * scaleX,
    top: rect.top,
    bottom: rect.top + node.clientHeight * scaleY,
  }
}

// A port of prosemirror-view's scrollRectIntoView (1.42.1) that honors
// `Wordgard.coveredMargins`. Wordgard does not export its own.
function scrollRectIntoView(wg: Wordgard, rect: Rect): void {
  const margins = getCoveredMargins(wg)
  const doc = wg.dom.ownerDocument
  for (let parent: Node | null = wg.scrollDOM; parent;) {
    if (parent.nodeType !== 1) {
      parent = parentNode(parent)
      continue
    }
    const elt = parent as HTMLElement
    const atTop = elt === doc.body
    const bounding = atTop ? windowRect(doc) : clientRect(elt)
    let moveX = 0
    let moveY = 0
    if (rect.top < bounding.top + margins.top) {
      moveY = -(bounding.top - rect.top + margins.top + SCROLL_MARGIN_PX)
    } else if (rect.bottom > bounding.bottom - margins.bottom) {
      moveY =
        rect.bottom - rect.top > bounding.bottom - bounding.top
          ? rect.top + margins.top + SCROLL_MARGIN_PX - bounding.top
          : rect.bottom - bounding.bottom + margins.bottom + SCROLL_MARGIN_PX
    }
    if (rect.left < bounding.left + margins.left) {
      moveX = -(bounding.left - rect.left + margins.left + SCROLL_MARGIN_PX)
    } else if (rect.right > bounding.right - margins.right) {
      moveX = rect.right - bounding.right + margins.right + SCROLL_MARGIN_PX
    }
    if (moveX || moveY) {
      if (atTop) {
        doc.defaultView?.scrollBy(moveX, moveY)
      } else {
        const startX = elt.scrollLeft
        const startY = elt.scrollTop
        if (moveY) elt.scrollTop += moveY
        if (moveX) elt.scrollLeft += moveX
        const dX = elt.scrollLeft - startX
        const dY = elt.scrollTop - startY
        rect = {
          left: rect.left - dX,
          top: rect.top - dY,
          right: rect.right - dX,
          bottom: rect.bottom - dY,
        }
      }
    }
    const pos = atTop ? 'fixed' : getComputedStyle(elt).position
    if (/^(?:fixed|sticky)$/.test(pos)) break
    parent = pos === 'absolute' ? elt.offsetParent : parentNode(elt)
  }
}

/**
 * Scroll to the selection when the default measurement cannot: a caret on an
 * atom unit boundary (wikilink, image, file) has no visible box of its own.
 */
export function defineScrollToSelection(): GardState.Extension {
  return Wordgard.scrollHandler.of(handleScroll)
}
