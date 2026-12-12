import { getNearestOverflowAncestor } from '@aria-ui/utils'
import { definePlugin, isTextSelection, type PlainExtension } from '@prosekit/core'
import { getSearchStatus } from '@prosekit/extensions/search'
import { Plugin, type EditorState, type PluginView } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import { getIsTouchInput } from '../utils/input-modality.ts'
import { measureRangeEdge } from '../utils/virtual-element.ts'

import { getPendingReplacement } from './pending-replacement.ts'

const SHOW_DELAY_MS = 250
const GAP_PX = 4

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

  const place = (): void => {
    const { selection } = view.state
    // Under touch input the system draws a selection handle at each end and
    // its edit menu above the selection, so the button stays below the end.
    const isBelow = getIsTouchInput() || selection.head >= selection.anchor
    const pos = isBelow ? selection.to : selection.from
    const edge = measureRangeEdge(view, pos, isBelow ? -1 : 1)
    if (!edge) return
    const halfLeading = getHalfLeading(view, pos, edge.bottom - edge.top)

    element.dataset.visible = ''
    const origin = element.offsetParent?.getBoundingClientRect() ?? new DOMRect()
    const editor = view.dom.getBoundingClientRect()
    const clip = getNearestOverflowAncestor(view.dom).getBoundingClientRect()
    const viewportHeight = view.dom.ownerDocument.documentElement.clientHeight
    const { offsetWidth: width, offsetHeight: height } = element
    const below = edge.bottom + halfLeading + GAP_PX
    const above = edge.top - halfLeading - GAP_PX - height
    const fitsBelow = below + height <= Math.min(clip.bottom, viewportHeight)
    const fitsAbove = above >= Math.max(clip.top, 0)
    const y = (isBelow && fitsBelow) || !fitsAbove ? below : above
    const x = Math.max(editor.left, Math.min(edge.left - width / 2, editor.right - width))
    element.style.transform = `translate(${Math.round(x - origin.left)}px, ${Math.round(y - origin.top)}px)`
  }

  const show = (): void => {
    if (isPointerDown || view.isDestroyed || !view.hasFocus() || !canShowAffordance(view.state))
      return
    place()
  }

  const schedule = (): void => {
    clearTimeout(timer)
    delete element.dataset.visible
    if (view.state.selection.empty) return
    timer = setTimeout(show, SHOW_DELAY_MS)
  }

  const setPointerDown = (value: boolean) => (): void => {
    isPointerDown = value
    schedule()
  }

  const replace = (): void => {
    if (element.dataset.visible != null) place()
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
      schedule()
    },
    destroy: () => {
      clearTimeout(timer)
      controller.abort()
      contentObserver.disconnect()
      borderObserver.disconnect()
      delete element.dataset.visible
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
