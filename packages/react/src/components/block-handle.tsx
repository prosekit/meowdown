import { startBlockDrag, type TypedEditor } from '@meowdown/core'
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type RefObject,
} from 'react'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { useEditor, useEditorDerivedValue, useExtension } from '../hooks/use-editor.tsx'
import { usePresence } from '../hooks/use-presence.ts'
import { useScrolling } from '../hooks/use-scrolling.ts'
import { defineBlockHover, type BlockHover } from '../utils/block-hover.ts'
import type { Rect } from '../utils/client-rect.ts'
import { DRAGGING_CLASS, setDragPreview } from '../utils/drag-preview.ts'

import styles from './block-handle.module.css'
import { Icon } from './icon.tsx'

const HOVER_END_DELAY_MS = 180
const GAP_PX = 6

const draggingExtension = /* @__PURE__ */ Wordgard.contentAttributes.of({ class: DRAGGING_CLASS })

function hasTextSelection({ state }: TypedEditor): boolean {
  return state.selection instanceof GardSelection.Text && !state.selection.empty
}

function isSameBlock(left: BlockHover, right: BlockHover): boolean {
  return left.pos === right.pos && left.node.eq(right.node)
}

/**
 * Delays the end of a hover, so the handle glides between two blocks with a
 * gap.
 */
function defineSmoothBlockHover(
  onHover: (hover: BlockHover | undefined) => void,
): GardState.Extension {
  let endTimer: ReturnType<typeof setTimeout> | undefined
  return defineBlockHover((hover) => {
    if (hover) {
      clearTimeout(endTimer)
      endTimer = undefined
      onHover(hover)
      return
    }
    if (endTimer != null) return
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const delay = reduceMotion ? 0 : HOVER_END_DELAY_MS
    endTimer = setTimeout(() => {
      endTimer = undefined
      onHover(undefined)
    }, delay)
  })
}

/**
 * The block under the pointer.
 */
function useBlockHover(): BlockHover | undefined {
  const [hover, setHover] = useState<BlockHover>()
  const extension = useMemo(() => {
    return defineSmoothBlockHover((next) => {
      setHover((current) => (current && next && isSameBlock(current, next) ? current : next))
    })
  }, [])
  useExtension(extension)
  return hover
}

/**
 * Whether a scroll container of the editor clips the whole anchor.
 */
function isAnchorClipped(anchor: Rect, content: Element): boolean {
  for (let element = content.parentElement; element; element = element.parentElement) {
    if (element === document.body) return false
    if (getComputedStyle(element).overflow === 'visible') continue
    const clip = element.getBoundingClientRect()
    if (
      anchor.bottom <= clip.top ||
      anchor.top >= clip.bottom ||
      anchor.right <= clip.left ||
      anchor.left >= clip.right
    ) {
      return true
    }
  }
  return false
}

/**
 * Keeps the positioner at the left of the hovered block while `open` is true.
 */
function useHandlePosition(
  editor: TypedEditor,
  positionerRef: RefObject<HTMLElement | null>,
  hover: BlockHover | undefined,
  open: boolean,
): void {
  const placedRef = useRef(false)

  useLayoutEffect(() => {
    const positioner = positionerRef.current
    const layer = positioner?.parentElement
    if (!open || !hover || !positioner || !layer || !editor.mounted) {
      placedRef.current = false
      return
    }
    const { contentDOM } = editor.view

    const place = () => {
      const anchor = hover.getAnchorRect()
      const hidden = !anchor || isAnchorClipped(anchor, contentDOM)
      positioner.style.visibility = hidden ? 'hidden' : ''
      if (!anchor) return
      const origin = layer.getBoundingClientRect()
      const { offsetWidth, offsetHeight } = positioner
      const x = Math.round(anchor.left - origin.left - offsetWidth - GAP_PX)
      const y = Math.round((anchor.top + anchor.bottom - offsetHeight) / 2 - origin.top)
      positioner.style.transform = `translate(${x}px, ${y}px)`
    }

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
    observer.observe(contentDOM)
    return () => {
      controller.abort()
      observer.disconnect()
    }
  }, [editor, positionerRef, hover, open])
}

/**
 * A grip at the left of the hovered block. A press selects the block, and a
 * drag moves it.
 */
export function BlockHandle(): ReactElement {
  const editor = useEditor()
  const hover = useBlockHover()
  const scrolling = useScrolling(editor)
  const textSelected = useEditorDerivedValue(hasTextSelection)
  const [dragging, setDragging] = useState(false)
  useExtension(dragging ? draggingExtension : undefined)

  const open = hover != null && !scrolling && !textSelected
  const state = open ? 'open' : 'closed'

  const positionerRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  // Before the position effect: a hidden popup has no size.
  usePresence(popupRef, open)
  useHandlePosition(editor, positionerRef, hover, open)

  const handlePointerDown = useCallback(() => {
    if (!hover || !editor.mounted) return
    const { view } = editor
    const node = view.state.doc.nodeAt(hover.pos)
    if (!node) return
    view.dispatch({ selection: GardSelection.node(hover.pos, node) })
    // The press moves the focus to the handle. `event.preventDefault()` would
    // keep it in the editor, but would also stop the drag.
    requestAnimationFrame(() => editor.focus())
  }, [editor, hover])

  const handleDragStart = useCallback(
    (event: DragEvent) => {
      if (!hover || !editor.mounted) return
      const { view } = editor
      if (!view.state.doc.nodeAt(hover.pos)) return
      const { dataTransfer } = event
      dataTransfer.clearData()
      const element = view.nodeDOM(hover.pos)
      if (element) setDragPreview(dataTransfer, element, event)
      startBlockDrag(view, hover.pos, dataTransfer)
      setDragging(true)
    },
    [editor, hover],
  )

  const handleDragEnd = useCallback(() => setDragging(false), [])

  return (
    <div className={styles.Layer}>
      <div ref={positionerRef} className={styles.Positioner} data-state={state}>
        <div ref={popupRef} className={styles.Popup} data-state={state} data-testid="block-handle">
          <div
            className={styles.Draggable}
            draggable
            data-dragging={dragging ? '' : undefined}
            data-testid="block-handle-drag"
            onPointerDown={handlePointerDown}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <Icon name="grip-vertical" />
          </div>
        </div>
      </div>
    </div>
  )
}
