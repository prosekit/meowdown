import { getNearestOverflowAncestor } from '@aria-ui/utils'
import { definePlugin, isTextSelection, type PlainExtension } from '@prosekit/core'
import { getSearchStatus } from '@prosekit/extensions/search'
import { Plugin, type EditorState, type PluginView } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import { measureRangeEdge } from '../utils/virtual-element.ts'

import { getPendingReplacement } from './pending-replacement.ts'

const SHOW_DELAY_MS = 150
const GAP_PX = 4

interface AffordancePosition {
  x: number
  y: number
  side: 'top' | 'bottom'
}

function canShowAffordance(state: EditorState): boolean {
  return (
    !state.selection.empty &&
    isTextSelection(state.selection) &&
    !getPendingReplacement(state) &&
    getSearchStatus(state).active === 0
  )
}

// The selection highlight fills the line box, which is taller than the text
// rect by the half-leading on each side.
function getHalfLeading(view: EditorView, pos: number, textHeight: number): number {
  const { node } = view.domAtPos(pos)
  const element = node instanceof Element ? node : node.parentElement
  if (!element) return 0
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight)
  return Number.isNaN(lineHeight) ? 0 : Math.max(0, (lineHeight - textHeight) / 2)
}

function createSelectionAffordanceView(view: EditorView, element: HTMLElement): PluginView {
  const controller = new AbortController()
  const { signal } = controller
  let timer: ReturnType<typeof setTimeout> | undefined
  let isPointerDown = false

  let lastY: number | undefined

  // Reads the size of `element`, so `element` must be displayed.
  const measurePosition = (): AffordancePosition | undefined => {
    const pos = view.state.selection.to
    const edge = measureRangeEdge(view, pos, -1)
    if (!edge) return
    const halfLeading = getHalfLeading(view, pos, edge.bottom - edge.top)
    const origin = element.offsetParent?.getBoundingClientRect() ?? new DOMRect()
    const editor = view.dom.getBoundingClientRect()
    const clip = getNearestOverflowAncestor(view.dom).getBoundingClientRect()
    const viewportHeight = view.dom.ownerDocument.documentElement.clientHeight
    const { offsetWidth: width, offsetHeight: height } = element
    const below = edge.bottom + halfLeading + GAP_PX
    const above = edge.top - halfLeading - GAP_PX - height
    const fitsBelow = below + height <= Math.min(clip.bottom, viewportHeight)
    const fitsAbove = above >= Math.max(clip.top, 0)
    const isBelow = fitsBelow || !fitsAbove
    const y = isBelow ? below : above
    const x = Math.max(editor.left, Math.min(edge.left, editor.right - width))
    return {
      x: Math.round(x - origin.left),
      y: Math.round(y - origin.top),
      side: isBelow ? 'bottom' : 'top',
    }
  }

  const moveTo = (position: AffordancePosition): void => {
    element.dataset.side = position.side
    element.style.translate = `${position.x}px ${position.y}px`
    lastY = position.y
  }

  const hide = (): void => {
    delete element.dataset.visible
    delete element.dataset.placed
  }

  const show = (): void => {
    if (isPointerDown || view.isDestroyed || !view.hasFocus() || !canShowAffordance(view.state))
      return
    element.dataset.visible = ''
    const position = measurePosition()
    if (!position) return hide()
    moveTo(position)
    // `data-placed` turns on the `translate` transition. The browser must see
    // the first position without it, or the button glides in from its last one.
    void element.offsetWidth
    element.dataset.placed = ''
  }

  const schedule = (): void => {
    clearTimeout(timer)
    hide()
    if (view.state.selection.empty) return
    timer = setTimeout(show, SHOW_DELAY_MS)
  }

  // Moves a visible button with the selection end. The button glides along a
  // line, and it hides and shows again when the end moves to another line.
  const follow = (): boolean => {
    if (element.dataset.placed == null || isPointerDown || !view.hasFocus()) return false
    const position = measurePosition()
    if (position == null || position.y !== lastY) return false
    moveTo(position)
    return true
  }

  const setPointerDown = (value: boolean) => (): void => {
    isPointerDown = value
    schedule()
  }

  const replace = (): void => {
    if (element.dataset.placed == null) return
    const position = measurePosition()
    if (position) moveTo(position)
  }

  const document = view.dom.ownerDocument
  view.dom.addEventListener('pointerdown', setPointerDown(true), { signal })
  document.addEventListener('pointerup', setPointerDown(false), { signal })
  document.addEventListener('pointercancel', setPointerDown(false), { signal })
  view.dom.addEventListener('focus', schedule, { signal })
  view.dom.addEventListener('blur', schedule, { signal })
  // `ResizeObserver.observe()` replaces any prior `box` option on the same target.
  const contentObserver = new ResizeObserver(replace)
  contentObserver.observe(view.dom)
  const borderObserver = new ResizeObserver(replace)
  borderObserver.observe(view.dom, { box: 'border-box' })

  return {
    update: (view, prevState) => {
      const { state } = view
      if (
        state.selection.eq(prevState.selection) &&
        canShowAffordance(state) === canShowAffordance(prevState)
      ) {
        if (state.doc !== prevState.doc) replace()
        return
      }
      if (canShowAffordance(state) && follow()) return
      schedule()
    },
    destroy: () => {
      clearTimeout(timer)
      controller.abort()
      contentObserver.disconnect()
      borderObserver.disconnect()
      hide()
    },
  }
}

/**
 * Shows `element` beside a settled, non-empty text selection: after the
 * pointer is released, while the editor has focus. `element` must be
 * absolutely positioned at the top left of a positioned ancestor that scrolls
 * with the editor content.
 */
export function defineSelectionAffordance(element: HTMLElement): PlainExtension {
  return definePlugin(
    () => new Plugin({ view: (view) => createSelectionAffordanceView(view, element) }),
  )
}
