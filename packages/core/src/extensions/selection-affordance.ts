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

function getHalfLeading(wg: Wordgard, textHeight: number): number {
  const lineHeight = Number.parseFloat(getComputedStyle(wg.contentDOM).lineHeight)
  return Number.isNaN(lineHeight) ? 0 : Math.max(0, (lineHeight - textHeight) / 2)
}

function createSelectionAffordanceView(wg: Wordgard, element: HTMLElement): Wordgard.Plugin.Value {
  const controller = new AbortController()
  const { signal } = controller
  let timer: ReturnType<typeof setTimeout> | undefined
  let isPointerDown = false
  let lastY: number | undefined
  let destroyed = false

  const measurePosition = (): AffordancePosition | undefined => {
    const pos = wg.state.selection.to
    const edge = measureRangeEdge(wg, pos, -1)
    if (!edge) return
    const halfLeading = getHalfLeading(wg, edge.bottom - edge.top)
    const origin = element.offsetParent?.getBoundingClientRect() ?? new DOMRect()
    const editor = wg.dom.getBoundingClientRect()
    const [ancestor] = getOverflowAncestors(wg.dom)
    const clip = ancestor instanceof Element ? ancestor.getBoundingClientRect() : undefined
    const viewportHeight = wg.dom.ownerDocument.documentElement.clientHeight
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
    if (
      isPointerDown ||
      destroyed ||
      !wg.dom.isConnected ||
      !wg.hasFocus ||
      !canShowAffordance(wg.state)
    )
      return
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

  const document = wg.dom.ownerDocument
  wg.dom.addEventListener('pointerdown', pressPointer, { signal })
  document.addEventListener('pointerup', releasePointer, { signal })
  document.addEventListener('pointercancel', releasePointer, { signal })
  wg.contentDOM.addEventListener('focus', schedule, { signal })
  wg.contentDOM.addEventListener('blur', schedule, { signal })
  const contentObserver = new ResizeObserver(replace)
  contentObserver.observe(wg.dom)
  const borderObserver = new ResizeObserver(replace)
  borderObserver.observe(wg.dom, { box: 'border-box' })
  schedule()

  const cleanup = (): void => {
    if (destroyed) return
    destroyed = true
    clearTimeout(timer)
    controller.abort()
    contentObserver.disconnect()
    borderObserver.disconnect()
    hide()
  }

  return {
    update: (update) => {
      const { state, startState: prevState } = update
      if (
        state.selection.eq(prevState.selection) &&
        canShowAffordance(state) === canShowAffordance(prevState)
      ) {
        if (update.docChanged) replace()
        return
      }
      if (canShowAffordance(state) && follow()) return
      schedule()
    },
    disconnect: cleanup,
    remove: cleanup,
  }
}

/**
 * Shows `element` beside a settled, non-empty text selection: after the
 * pointer is released, while the editor has focus.
 */
export function defineSelectionAffordance(element: HTMLElement): GardState.Extension {
  return Wordgard.Plugin.define((wg) => createSelectionAffordanceView(wg, element))
}
