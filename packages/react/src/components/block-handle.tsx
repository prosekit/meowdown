import { getPlotText } from '@meowdown/core'
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactElement } from 'react'
import type { Node } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { useEditor } from '../context/editor-context.tsx'

import styles from './block-handle.module.css'
import { setDropIndicatorForEditor } from './drop-indicator.tsx'
import { Icon } from './icon.tsx'

interface HoveredBlock {
  pos: number
  node: Node
  rect: DOMRect
}

interface ActiveBlockDrag {
  sourceWg: Wordgard
  pos: number
  node: Node
}

let activeBlockDrag: ActiveBlockDrag | null = null

function findTopLevelBlockAtY(wg: Wordgard, clientY: number): HoveredBlock | null {
  const { contentDOM } = wg
  for (const child of contentDOM.children) {
    const rect = child.getBoundingClientRect()
    if (rect.height === 0) continue
    if (clientY >= rect.top - 4 && clientY <= rect.bottom + 4) {
      const found = wg.nodeFromDOM(child)
      if (found) {
        return { pos: found.pos, node: found.node, rect }
      }
    }
  }
  return null
}

function findDropTarget(
  wg: Wordgard,
  clientY: number,
): { insertPos: number; lineTop: number; left: number; width: number } | null {
  const { contentDOM } = wg
  let best: {
    insertPos: number
    lineTop: number
    left: number
    width: number
    dist: number
  } | null = null

  for (const child of contentDOM.children) {
    const rect = child.getBoundingClientRect()
    if (rect.height === 0) continue
    const found = wg.nodeFromDOM(child)
    if (!found) continue

    const mid = rect.top + rect.height / 2
    const before = clientY < mid
    const lineTop = before ? rect.top : rect.bottom
    const dist = Math.abs(clientY - lineTop)
    if (!best || dist < best.dist) {
      best = {
        insertPos: before ? found.pos : found.pos + found.node.length,
        lineTop,
        left: rect.left,
        width: rect.width,
        dist,
      }
    }
  }

  return best
    ? { insertPos: best.insertPos, lineTop: best.lineTop, left: best.left, width: best.width }
    : null
}

export function BlockHandle(): ReactElement | null {
  const editor = useEditor()
  const [hovered, setHovered] = useState<HoveredBlock | null>(null)
  const [dragging, setDragging] = useState(false)
  const hoveredRef = useRef<HoveredBlock | null>(null)
  const handleRef = useRef<HTMLDivElement>(null)
  const isOverHandleRef = useRef(false)

  useEffect(() => {
    hoveredRef.current = hovered
  }, [hovered])

  useEffect(() => {
    const wg = editor.wg
    if (!wg) return
    const { dom, contentDOM } = wg
    const ownerDoc = dom.ownerDocument

    const unsubscribe = editor.onUpdate((state, trs) => {
      const docChanged = trs.some((tr) => tr.docChanged)
      if (
        docChanged ||
        (!state.selection.empty && !(state.selection instanceof GardSelection.Node))
      ) {
        setHovered(null)
      }
    })

    const handleMouseMove = (event: MouseEvent) => {
      if (activeBlockDrag) return
      if (!wg.state.selection.empty && !(wg.state.selection instanceof GardSelection.Node)) {
        return
      }
      const target = event.target
      if (target instanceof globalThis.Node && handleRef.current?.contains(target)) return

      const domRect = contentDOM.getBoundingClientRect()
      if (
        event.clientX < domRect.left - 48 ||
        event.clientX > domRect.right + 16 ||
        event.clientY < domRect.top - 8 ||
        event.clientY > domRect.bottom + 8
      ) {
        if (!isOverHandleRef.current) setHovered(null)
        return
      }

      const found = findTopLevelBlockAtY(wg, event.clientY)
      if (found) {
        setHovered(found)
      } else if (!isOverHandleRef.current) {
        setHovered(null)
      }
    }

    const handleDragOver = (event: globalThis.DragEvent) => {
      if (!activeBlockDrag) return
      if (contentDOM.getAttribute('contenteditable') === 'false') return
      const target = findDropTarget(wg, event.clientY)
      if (!target) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
      setDropIndicatorForEditor(editor, {
        left: target.left,
        top: target.lineTop,
        width: target.width,
        height: 2,
      })
    }

    const handleDragLeave = (event: globalThis.DragEvent) => {
      if (!activeBlockDrag) return
      const related = event.relatedTarget
      if (related instanceof globalThis.Node && contentDOM.contains(related)) return
      setDropIndicatorForEditor(editor, null)
    }

    const handleDrop = (event: globalThis.DragEvent) => {
      const drag = activeBlockDrag
      if (!drag) return
      if (contentDOM.getAttribute('contenteditable') === 'false') return
      activeBlockDrag = null
      drag.sourceWg.dom.classList.remove('meowdown-dragging')
      setDropIndicatorForEditor(editor, null)
      setDragging(false)

      const target = findDropTarget(wg, event.clientY)
      if (!target) return
      event.preventDefault()

      if (drag.sourceWg === wg) {
        const from = drag.pos
        const to = drag.pos + drag.node.length
        const { insertPos } = target
        if (insertPos >= from && insertPos <= to) return

        const changes =
          insertPos < from
            ? [
                { from: insertPos, to: insertPos, insert: [drag.node] },
                { from, to },
              ]
            : [
                { from, to },
                { from: insertPos, to: insertPos, insert: [drag.node] },
              ]
        const nextPos = insertPos < from ? insertPos : insertPos - drag.node.length
        wg.dispatch({
          changes,
          selection: GardSelection.near(wg.state, Math.min(nextPos + 1, wg.state.doc.length)),
          scrollIntoView: true,
          userEvent: 'move.drop',
        })
      } else {
        // Cross-editor drop: insert into target, remove from source.
        wg.dispatch({
          changes: { from: target.insertPos, to: target.insertPos, insert: [drag.node] },
          selection: GardSelection.near(
            wg.state,
            Math.min(target.insertPos + 1, wg.state.doc.length),
          ),
          scrollIntoView: true,
          userEvent: 'move.drop',
        })
        const from = drag.pos
        const to = drag.pos + drag.node.length
        if (to <= drag.sourceWg.state.doc.length) {
          drag.sourceWg.dispatch({
            changes: { from, to },
            userEvent: 'delete.drop',
          })
        }
      }
    }

    const handleDragEnd = () => {
      if (activeBlockDrag?.sourceWg === wg) {
        activeBlockDrag = null
      }
      dom.classList.remove('meowdown-dragging')
      setDropIndicatorForEditor(editor, null)
      setDragging(false)
    }

    ownerDoc.addEventListener('mousemove', handleMouseMove)
    contentDOM.addEventListener('dragover', handleDragOver)
    contentDOM.addEventListener('dragleave', handleDragLeave)
    contentDOM.addEventListener('drop', handleDrop)
    ownerDoc.addEventListener('dragend', handleDragEnd)

    return () => {
      unsubscribe()
      ownerDoc.removeEventListener('mousemove', handleMouseMove)
      contentDOM.removeEventListener('dragover', handleDragOver)
      contentDOM.removeEventListener('dragleave', handleDragLeave)
      contentDOM.removeEventListener('drop', handleDrop)
      ownerDoc.removeEventListener('dragend', handleDragEnd)
      if (activeBlockDrag?.sourceWg === wg) {
        activeBlockDrag = null
      }
      setDropIndicatorForEditor(editor, null)
    }
  }, [editor])

  const handleClick = useCallback(() => {
    const wg = editor.wg
    const block = hoveredRef.current
    if (!wg || !block) return
    wg.dispatch({
      selection: GardSelection.node(block.pos, block.node),
    })
    wg.focus()
  }, [editor])

  const handleDragStart = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      const wg = editor.wg
      const block = hoveredRef.current
      if (!wg || !block) return

      activeBlockDrag = { sourceWg: wg, pos: block.pos, node: block.node }
      wg.dom.classList.add('meowdown-dragging')
      setDragging(true)

      const text = block.node.isPlot ? getPlotText(block.node) : ''
      event.dataTransfer.setData('text/plain', text)
      event.dataTransfer.effectAllowed = 'move'

      const blockDom = wg.nodeDOM(block.pos)
      if (blockDom instanceof HTMLElement) {
        event.dataTransfer.setDragImage(blockDom, 0, 0)
      }
    },
    [editor],
  )

  if (!hovered) return null

  return (
    <div
      ref={handleRef}
      className={styles.Positioner}
      style={{
        position: 'fixed',
        left: `${Math.max(0, hovered.rect.left - 24)}px`,
        top: `${hovered.rect.top}px`,
      }}
      onMouseEnter={() => {
        isOverHandleRef.current = true
      }}
      onMouseLeave={() => {
        isOverHandleRef.current = false
      }}
    >
      <div className={styles.Popup} data-testid="block-handle" data-state="open">
        <div
          className={styles.Draggable}
          data-testid="block-handle-drag"
          data-dragging={dragging ? '' : undefined}
          draggable
          onClick={handleClick}
          onDragStart={handleDragStart}
        >
          <Icon name="grip-vertical" />
        </div>
      </div>
    </div>
  )
}
