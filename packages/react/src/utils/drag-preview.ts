import { getOuterRect } from './client-rect.ts'

/**
 * The class of the editable element while the block handle drags one of its
 * blocks, and of the drag preview.
 */
export const DRAGGING_CLASS = 'prosekit-dragging'

const MAX_Z_INDEX = '2147483647'

/**
 * Uses a copy of `element` as the drag image, at the same place relative to the
 * pointer.
 */
export function setDragPreview(
  dataTransfer: DataTransfer,
  element: Element,
  pointer: { clientX: number; clientY: number },
): void {
  const { top, right, bottom, left } = getOuterRect(element)
  const offsetX = Math.round(left - pointer.clientX)
  const offsetY = Math.round(top - pointer.clientY)
  // A transparent border pushes the image away from the pointer:
  // https://github.com/atlassian/pragmatic-drag-and-drop/blob/56276552/packages/core/src/public-utils/element/custom-native-drag-preview/pointer-outside-of-preview.ts#L13-L18
  const borderX = Math.max(offsetX, 0)
  const borderY = Math.max(offsetY, 0)

  const container = element.ownerDocument.createElement('div')
  container.classList.add('ProseMirror', DRAGGING_CLASS)
  Object.assign(container.style, {
    position: 'fixed',
    // Off the screen: Safari captures the page behind a transparent element.
    // https://github.com/prosekit/prosekit/issues/1153
    top: '-1000vh',
    left: '-1000vw',
    pointerEvents: 'none',
    zIndex: MAX_Z_INDEX,
    borderLeft: `${borderX}px solid transparent`,
    borderTop: `${borderY}px solid transparent`,
    boxSizing: 'border-box',
    width: `${right - left + borderX}px`,
    height: `${bottom - top + borderY}px`,
  })

  const copy = element.cloneNode(true) as HTMLElement
  copy.style.setProperty('opacity', '0.8', 'important')
  copy.style.setProperty('outline-color', 'transparent', 'important')
  container.append(copy)
  element.ownerDocument.body.append(container)

  dataTransfer.setDragImage(container, Math.max(-offsetX, 0), Math.max(-offsetY, 0))
  requestAnimationFrame(() => container.remove())
}
