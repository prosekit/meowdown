import { IMAGE_RESIZE_HANDLE_CLASS } from '../class-names.ts'

const MIN_SIZE_PX = 1

function isFinitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

/**
 * The size after the bottom right corner moves by `deltaX` and `deltaY`. The
 * size keeps `aspectRatio`, and follows the sum of both distances.
 */
export function calcCornerResize(
  width: number,
  height: number,
  deltaX: number,
  deltaY: number,
  aspectRatio: number,
): { width: number; height: number } {
  const ratio = isFinitePositive(aspectRatio) ? aspectRatio : 1
  const sum = width + deltaX + height + deltaY
  const nextHeight = sum / (ratio + 1)
  return {
    width: Math.max(sum - nextHeight, MIN_SIZE_PX),
    height: Math.max(nextHeight, MIN_SIZE_PX),
  }
}

function readNumber(element: HTMLElement, name: string): number | undefined {
  const value = Number(element.getAttribute(name) ?? NaN)
  return isFinitePositive(value) ? value : undefined
}

/**
 * The size of a resizable box after a drag, in CSS pixels.
 */
export interface ResizeEndDetail {
  readonly width: number
  readonly height: number
}

export interface ResizableBoxOptions {
  className: string
  testId: string
  onResizeEnd: (detail: ResizeEndDetail) => void
}

/**
 * A box with a drag handle in its bottom right corner. The `data-width`,
 * `data-height`, and `data-aspect-ratio` attributes hold its size.
 * `data-resizing` is present during a drag, and a `resizeEnd` event ends it.
 */
export class ResizableBox {
  readonly dom: HTMLElement
  #drag: AbortController | undefined

  constructor(options: ResizableBoxOptions) {
    this.dom = document.createElement('span')
    this.dom.className = options.className
    this.dom.dataset.testid = options.testId

    const handle = document.createElement('span')
    handle.className = IMAGE_RESIZE_HANDLE_CLASS
    handle.addEventListener('pointerdown', (event) => this.#startDrag(event))
    // A click (no drag) on the handle must not bubble to the image-click handler.
    handle.addEventListener('click', (event) => event.stopPropagation())
    this.dom.appendChild(handle)

    this.dom.addEventListener('resizeEnd', (event) => {
      options.onResizeEnd((event as CustomEvent<ResizeEndDetail>).detail)
    })
    this.#updateStyle()
  }

  /**
   * Set the display size. An omitted dimension keeps its value.
   */
  setSize(width: number | undefined, height: number | undefined): void {
    if (width != null) this.dom.setAttribute('data-width', String(width))
    if (height != null) this.dom.setAttribute('data-height', String(height))
    this.#updateStyle()
  }

  setAspectRatio(aspectRatio: number): void {
    this.dom.setAttribute('data-aspect-ratio', String(aspectRatio))
    this.#updateStyle()
  }

  /**
   * Stop a drag that is in progress.
   */
  cancelDrag(): void {
    this.#drag?.abort()
    this.#drag = undefined
    this.dom.removeAttribute('data-resizing')
  }

  #updateStyle(): void {
    const width = readNumber(this.dom, 'data-width')
    const height = readNumber(this.dom, 'data-height')
    const aspectRatio = readNumber(this.dom, 'data-aspect-ratio')
    const { style } = this.dom
    style.width = width == null ? 'auto' : `${width}px`
    style.height = height == null ? 'auto' : `${height}px`
    if (aspectRatio == null) return
    style.aspectRatio = String(aspectRatio)
    // A known width drives the box, and the aspect ratio derives the height.
    // WebKit does not resolve a `min-content` width from the aspect ratio:
    // https://bugs.webkit.org/show_bug.cgi?id=318221
    if (width != null) style.height = 'auto'
    else if (height != null) style.width = 'min-content'
  }

  #startDrag(start: PointerEvent): void {
    // Also keeps the browser from sending `mousedown` to the editor.
    start.preventDefault()
    this.cancelDrag()
    const { width, height } = this.dom.getBoundingClientRect()
    const aspectRatio = readNumber(this.dom, 'data-aspect-ratio') ?? width / height
    this.dom.setAttribute('data-resizing', '')

    this.#drag = new AbortController()
    const { signal } = this.#drag
    window.addEventListener(
      'pointermove',
      (event) => {
        event.preventDefault()
        const deltaX = event.clientX - start.clientX
        const deltaY = event.clientY - start.clientY
        const size = calcCornerResize(width, height, deltaX, deltaY, aspectRatio)
        this.setSize(size.width, size.height)
      },
      { signal },
    )
    window.addEventListener(
      'pointerup',
      (event) => {
        event.preventDefault()
        this.cancelDrag()
        const rect = this.dom.getBoundingClientRect()
        const detail: ResizeEndDetail = { width: rect.width, height: rect.height }
        this.dom.dispatchEvent(new CustomEvent('resizeEnd', { detail }))
      },
      { signal },
    )
    window.addEventListener('pointercancel', () => this.cancelDrag(), { signal })
  }
}
