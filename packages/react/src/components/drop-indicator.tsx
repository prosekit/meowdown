import {
  defineDropIndicator,
  getDraggedContent,
  isNodeOfType,
  type DragEventHandlerOptions,
  type DropIndicatorLine,
} from '@meowdown/core'
import { useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'

import { useEditor, useExtension } from '../hooks/use-editor.tsx'
import { usePresence } from '../hooks/use-presence.ts'
import { useScrolling } from '../hooks/use-scrolling.ts'

import styles from './drop-indicator.module.css'

const LINE_WIDTH_PX = 2

// A dragged list item drops beside another item, never as its first child.
function canDropAt({ view, pos }: DragEventHandlerOptions): boolean {
  const node = getDraggedContent(view.state)?.node
  if (!node || !isNodeOfType(node, 'list')) return true
  const { parent, index } = view.state.doc.resolve(pos)
  return index !== 0 || !isNodeOfType(parent.node, 'list')
}

function placeLine(element: HTMLElement, { p1, p2 }: DropIndicatorLine): void {
  const origin = element.parentElement?.getBoundingClientRect() ?? new DOMRect()
  const isHorizontal = p1.y === p2.y
  const offset = LINE_WIDTH_PX / 2
  const left = p1.x - origin.left - (isHorizontal ? 0 : offset)
  const top = p1.y - origin.top - (isHorizontal ? offset : 0)
  Object.assign(element.style, {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
    width: `${isHorizontal ? p2.x - p1.x : LINE_WIDTH_PX}px`,
    height: `${isHorizontal ? LINE_WIDTH_PX : p2.y - p1.y}px`,
  })
}

/**
 * A line that shows where a dragged block lands.
 */
export function DropIndicator(): ReactElement {
  const editor = useEditor()
  const scrolling = useScrolling(editor)
  const [line, setLine] = useState<DropIndicatorLine>()
  const ref = useRef<HTMLDivElement>(null)

  const extension = useMemo(() => {
    return defineDropIndicator({
      onShow: (options) => setLine(options.line),
      onHide: () => setLine(undefined),
      onDrag: canDropAt,
    })
  }, [])
  useExtension(extension)

  usePresence(ref, line != null && !scrolling)
  useLayoutEffect(() => {
    if (line && ref.current) placeLine(ref.current, line)
  }, [line])

  return (
    <div className={styles.Layer}>
      <div ref={ref} className={styles.DropIndicator} data-testid="drop-indicator" />
    </div>
  )
}
