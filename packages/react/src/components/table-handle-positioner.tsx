import { useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { usePresence } from '../hooks/use-presence.ts'

import type { TableAxis } from './table-handle-state.ts'
import styles from './table-handle.module.css'

/**
 * Whether a scroll container of the anchor clips it as a whole.
 */
function isAnchorClipped(anchor: Element): boolean {
  const rect = anchor.getBoundingClientRect()
  for (let element = anchor.parentElement; element; element = element.parentElement) {
    if (element === document.body) return false
    const { overflowX, overflowY } = getComputedStyle(element)
    if (overflowX === 'visible' && overflowY === 'visible') continue
    const clip = element.getBoundingClientRect()
    if (
      rect.bottom <= clip.top ||
      rect.top >= clip.bottom ||
      rect.right <= clip.left ||
      rect.left >= clip.right
    ) {
      return true
    }
  }
  return false
}

function placeHandle(positioner: HTMLElement, anchor: Element, axis: TableAxis): void {
  const layer = positioner.offsetParent
  if (!layer || !anchor.isConnected) return
  positioner.style.visibility = isAnchorClipped(anchor) ? 'hidden' : ''
  const origin = layer.getBoundingClientRect()
  const rect = anchor.getBoundingClientRect()
  const { offsetWidth, offsetHeight } = positioner
  const x = axis === 'row' ? rect.left - offsetWidth : rect.left + (rect.width - offsetWidth) / 2
  const y = axis === 'row' ? rect.top + (rect.height - offsetHeight) / 2 : rect.top - offsetHeight
  positioner.style.transform = `translate(${Math.round(x - origin.left)}px, ${Math.round(y - origin.top)}px)`
}

export interface TableHandlePositionerProps {
  axis: TableAxis
  /**
   * The cell to sit at. The handle is hidden without it.
   */
  anchor: Element | undefined
  menuOpen: boolean
  children: ReactNode
}

/**
 * Places a row handle at the left of a cell, or a column handle above it.
 */
export function TableHandlePositioner({
  axis,
  anchor,
  menuOpen,
  children,
}: TableHandlePositionerProps): ReactElement {
  const positionerRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const placedRef = useRef(false)
  const state = anchor ? 'open' : 'closed'

  // Before the position effect: a hidden popup has no size.
  usePresence(popupRef, anchor != null)

  useLayoutEffect(() => {
    const positioner = positionerRef.current
    if (!positioner || !anchor) {
      placedRef.current = false
      return
    }
    const place = () => placeHandle(positioner, anchor, axis)
    if (placedRef.current) {
      place()
    } else {
      // An opening handle appears in place. Only an open one glides.
      placedRef.current = true
      positioner.style.transition = 'none'
      place()
      void positioner.offsetWidth
      positioner.style.transition = ''
    }

    const controller = new AbortController()
    const { signal } = controller
    window.addEventListener('scroll', place, { capture: true, passive: true, signal })
    window.addEventListener('resize', place, { passive: true, signal })
    const observer = new ResizeObserver(place)
    observer.observe(anchor)
    return () => {
      controller.abort()
      observer.disconnect()
    }
  }, [anchor, axis])

  return (
    <div
      ref={positionerRef}
      className={styles.Positioner}
      data-state={state}
      data-menu-open={menuOpen ? '' : undefined}
    >
      <div
        ref={popupRef}
        className={axis === 'row' ? styles.RowPopup : styles.ColumnPopup}
        data-state={state}
      >
        {children}
      </div>
    </div>
  )
}
