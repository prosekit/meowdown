import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from 'react'

import type { TableAxis } from './table-handle-state.ts'
import styles from './table-handle.module.css'

const LINE_WIDTH_PX = 2

/**
 * A row or a column that the user drags by its handle.
 */
export interface TableDrag {
  readonly axis: TableAxis
  /**
   * The index of the dragged row or column.
   */
  readonly from: number
  readonly table: HTMLTableElement
  /**
   * Where the drag started, in viewport coordinates.
   */
  readonly startX: number
  readonly startY: number
}

/**
 * The element of each row, or the first cell of each column.
 */
function getTrackElements(table: HTMLTableElement, axis: TableAxis): Element[] {
  return axis === 'row' ? [...table.rows] : [...(table.rows[0]?.cells ?? [])]
}

/**
 * The index of the row or column at the pointer. A pointer outside the table
 * gives the closest one.
 */
function findDropIndex(elements: readonly Element[], axis: TableAxis, pointer: number): number {
  const index = elements.findIndex((element) => {
    const rect = element.getBoundingClientRect()
    return pointer <= (axis === 'row' ? rect.bottom : rect.right)
  })
  return index === -1 ? elements.length - 1 : index
}

interface DropLine {
  readonly to: number
  readonly style: CSSProperties
}

function getDropLine(drag: TableDrag, layer: Element, event: DragEvent): DropLine | undefined {
  const { axis, table, startX, startY } = drag
  const elements = getTrackElements(table, axis)
  const to = findDropIndex(elements, axis, axis === 'row' ? event.clientY : event.clientX)
  const element = elements.at(to)
  if (to < 0 || !element) return
  const origin = layer.getBoundingClientRect()
  const tableRect = table.getBoundingClientRect()
  const rect = element.getBoundingClientRect()
  if (axis === 'row') {
    const top = event.clientY < startY ? rect.top : rect.bottom
    return {
      to,
      style: {
        left: tableRect.left - origin.left,
        top: top - origin.top,
        width: tableRect.width,
        height: LINE_WIDTH_PX,
      },
    }
  }
  const left = event.clientX < startX ? rect.left : rect.right
  return {
    to,
    style: {
      left: left - origin.left,
      top: tableRect.top - origin.top,
      width: LINE_WIDTH_PX,
      height: tableRect.height,
    },
  }
}

function placePreview(
  { axis, from, table }: TableDrag,
  preview: HTMLElement,
  layer: Element,
  pointer: { x: number; y: number },
): void {
  const element = getTrackElements(table, axis).at(from)
  if (!element) return
  const origin = layer.getBoundingClientRect()
  const rect = element.getBoundingClientRect()
  const tableRect = table.getBoundingClientRect()
  const left = axis === 'row' ? tableRect.left : pointer.x - rect.width / 2
  const top = axis === 'row' ? pointer.y - rect.height / 2 : tableRect.top
  preview.style.transform = `translate(${left - origin.left}px, ${top - origin.top}px)`
}

/**
 * Clone an element with its computed style, so that the copy looks the same
 * outside the editor content.
 */
function cloneWithStyle(source: HTMLElement, deep: boolean): HTMLElement {
  const copy = source.cloneNode(deep) as HTMLElement
  const sources = [source, ...(deep ? source.querySelectorAll('*') : [])]
  const copies = [copy, ...copy.querySelectorAll('*')]
  for (const [i, element] of sources.entries()) {
    const target = copies[i]
    if (!(target instanceof HTMLElement || target instanceof SVGElement)) continue
    const computed = getComputedStyle(element)
    for (const property of computed) {
      target.style.setProperty(property, computed.getPropertyValue(property))
    }
    target.removeAttribute('id')
  }
  return copy
}

function unsetSize(element: HTMLElement): void {
  for (const property of ['width', 'height', 'inline-size', 'block-size']) {
    element.style.setProperty(property, 'auto')
  }
}

function getBackgroundColor(element: Element): string | undefined {
  for (let current: Element | null = element; current; current = current.parentElement) {
    const { backgroundColor } = getComputedStyle(current)
    if (backgroundColor !== 'transparent' && backgroundColor !== 'rgba(0, 0, 0, 0)') {
      return backgroundColor
    }
  }
}

/**
 * Build a table that holds only the dragged row or column.
 */
function createPreviewTable({ axis, from, table }: TableDrag): HTMLElement {
  const previewTable = cloneWithStyle(table, false)
  unsetSize(previewTable)
  previewTable.style.margin = '0'
  const background = getBackgroundColor(table)
  if (background) {
    previewTable.style.backgroundColor = `color-mix(in srgb, ${background} 80%, transparent)`
  }
  const body = document.createElement('tbody')
  previewTable.append(body)
  if (axis === 'row') {
    const row = table.rows.item(from)
    if (row) body.append(cloneWithStyle(row, true))
    return previewTable
  }
  for (const row of table.rows) {
    const cell = row.cells.item(from)
    if (!cell) continue
    const previewRow = cloneWithStyle(row, false)
    unsetSize(previewRow)
    previewRow.append(cloneWithStyle(cell, true))
    body.append(previewRow)
  }
  return previewTable
}

export interface TableHandleDragLayerProps {
  drag: TableDrag
  onDrop: (from: number, to: number) => void
  onEnd: VoidFunction
}

/**
 * Follows a native drag of a table handle: a copy of the row or column moves
 * with the pointer, and a line shows where it lands.
 */
export function TableHandleDragLayer({
  drag,
  onDrop,
  onEnd,
}: TableHandleDragLayerProps): ReactElement {
  const layerRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const [line, setLine] = useState<DropLine>()

  useLayoutEffect(() => {
    const preview = previewRef.current
    const layer = layerRef.current
    if (!preview || !layer) return
    preview.replaceChildren(createPreviewTable(drag))
    placePreview(drag, preview, layer, { x: drag.startX, y: drag.startY })
  }, [drag])

  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    const controller = new AbortController()
    // The capture phase of the document runs first, so the editor never sees
    // this drag and does not offer to drop a block.
    const options = { capture: true, signal: controller.signal }
    const { ownerDocument } = layer

    const claim = (event: DragEvent) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    }
    const handleDragOver = (event: DragEvent) => {
      claim(event)
      const preview = previewRef.current
      if (preview) placePreview(drag, preview, layer, { x: event.clientX, y: event.clientY })
      setLine(getDropLine(drag, layer, event))
    }
    const handleDrop = (event: DragEvent) => {
      claim(event)
      const target = getDropLine(drag, layer, event)
      if (target) onDrop(drag.from, target.to)
      onEnd()
    }

    ownerDocument.addEventListener('dragenter', claim, options)
    ownerDocument.addEventListener('dragover', handleDragOver, options)
    ownerDocument.addEventListener('drop', handleDrop, options)
    ownerDocument.addEventListener('dragend', onEnd, options)
    return () => controller.abort()
  }, [drag, onDrop, onEnd])

  return (
    <div ref={layerRef} className={styles.DragLayer}>
      <div
        ref={previewRef}
        className={styles.DragPreview}
        data-testid="table-handle-drag-preview"
      />
      {line && (
        <div
          className={styles.DropLine}
          style={line.style}
          data-testid="table-handle-drop-indicator"
        />
      )}
    </div>
  )
}
