import { getOverflowAncestors } from '@floating-ui/dom'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { measureRangeEdge } from '../utils/virtual-element.ts'

import { getSearchStatus } from './find.ts'
import { getPendingReplacement } from './pending-replacement.ts'

const SHOW_DELAY_MS = 150
const GAP_PX = 4

interface AffordancePosition {
  x: number
  y: number
}

function canShowAffordance(state: GardState): boolean {
  return (
    !state.selection.empty &&
    state.selection instanceof GardSelection.Text &&
    !getPendingReplacement(state) &&
    getSearchStatus(state).active === 0
  )
}

// The selection highlight fills the line box, which is taller than the text
// rect by the half-leading on each side.
function getHalfLeading(wg: Wordgard, pos: number, textHeight: number): number {
  const { node } = wg.domAtPos(pos)
  const element = node instanceof Element ? node : node.parentElement
  if (!element) return 0
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight)
  return Number.isNaN(lineHeight) ? 0 : Math.max(0, (lineHeight - textHeight) / 2)
}

function createSelectionAffordance(wg: Wordgard, element: HTMLElement): Wordgard.Plugin.Value {
  let controller: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let isPointerDown = false

  let lastY: number | undefined

  const measurePosition = (): AffordancePosition | undefined => {
    const pos = wg.state.selection.to
    const edge = measureRangeEdge(wg, pos, -1)
    if (!edge) return
    const halfLeading = getHalfLeading(wg, pos, edge.bottom - edge.top)
    const origin = element.offsetParent?.getBoundingClientRect() ?? new DOMRect()
    const editor = wg.contentDOM.getBoundingClientRect()
    const [ancestor] = getOverflowAncestors(wg.contentDOM)
    const clip = ancestor instanceof Element ? ancestor.getBoundingClientRect() : undefined
    const viewportHeight = wg.contentDOM.ownerDocument.documentElement.clientHeight
    const { offsetWidth: width, offsetHeight: height } = element
    const below = edge.bottom + halfLeading + GAP_PX
    const above = edge.top - halfLeading - GAP_PX - height
    const fitsBelow = below + height <= Math.min(clip?.bottom ?? viewportHeight, viewportHeight)
    const fitsAbove = above >= Math.max(clip?.top ?? 0, 0)
    const y = fitsBelow || !fitsAbove ? below : above
    const x = Math.max(editor.left, Math.min(edge.left, editor.right - width))
    return { x: Math.round(x - origin.left), y: Math.round(y - origin.top) }
  }

  const moveTo = (position: AffordancePosition): void => {
    element.style.translate = `${position.x}px ${position.y}px`
    lastY = position.y
  }

  const hide = (): void => {
    delete element.dataset.visible
    delete element.dataset.glide
  }

  const show = (): void => {
    if (isPointerDown || !wg.connected || !wg.hasFocus || !canShowAffordance(wg.state)) return
    const position = measurePosition()
    if (!position) return
    moveTo(position)
    element.dataset.visible = ''
  }

  const schedule = (): void => {
    clearTimeout(timer)
    hide()
    if (wg.state.selection.empty || !wg.hasFocus) return
    timer = setTimeout(show, SHOW_DELAY_MS)
  }

  // Moves a visible button with the selection end. The button glides along a
  // line, and it hides and shows again when the end moves to another line.
  const follow = (): boolean => {
    if (element.dataset.visible == null || isPointerDown || !wg.hasFocus) return false
    const position = measurePosition()
    if (position == null || position.y !== lastY) return false
    element.dataset.glide = ''
    moveTo(position)
    return true
  }

  const pressPointer = (): void => {
    isPointerDown = true
    schedule()
  }

  const releasePointer = (): void => {
    if (!isPointerDown) return
    isPointerDown = false
    schedule()
  }

  const replace = (): void => {
    if (element.dataset.visible == null) return
    const position = measurePosition()
    if (!position) return
    delete element.dataset.glide
    moveTo(position)
  }

  const followOrSchedule = (): void => {
    if (canShowAffordance(wg.state) && follow()) return
    schedule()
  }

  // `ResizeObserver.observe()` replaces any prior `box` option on the same target.
  const contentObserver = new ResizeObserver(replace)
  const borderObserver = new ResizeObserver(replace)

  return {
    connect: () => {
      controller = new AbortController()
      const { signal } = controller
      const { contentDOM } = wg
      const document = contentDOM.ownerDocument
      contentDOM.addEventListener('pointerdown', pressPointer, { signal })
      document.addEventListener('pointerup', releasePointer, { signal })
      document.addEventListener('pointercancel', releasePointer, { signal })
      contentDOM.addEventListener('focus', schedule, { signal })
      contentDOM.addEventListener('blur', schedule, { signal })
      contentObserver.observe(contentDOM)
      borderObserver.observe(contentDOM, { box: 'border-box' })
      schedule()
    },
    update: ({ state, startState, docChanged }) => {
      const settled =
        state.selection.eq(startState.selection) &&
        canShowAffordance(state) === canShowAffordance(startState)
      if (!settled) wg.scheduleDOMRead(followOrSchedule)
      else if (docChanged) wg.scheduleDOMRead(replace)
    },
    disconnect: () => {
      clearTimeout(timer)
      controller?.abort()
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
export function defineSelectionAffordance(element: HTMLElement): GardState.Extension {
  return Wordgard.Plugin.define((wg) => createSelectionAffordance(wg, element)).extension
}
