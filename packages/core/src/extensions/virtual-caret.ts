import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { VIRTUAL_CARET_CLASS, VIRTUAL_CARET_LAYER_CLASS } from '../class-names.ts'
import { tryCoordsAtPos } from '../utils/caret-coords.ts'
import { CaretMotion, shouldSnapCaret } from '../utils/caret-spring.ts'
import {
  getIsPointerSelection,
  getIsTouchInput,
  onIsTouchInputChange,
} from '../utils/input-modality.ts'

import {
  findAtomCaretRect,
  findCoordsCaretRect,
  findNativeCaretRect,
  type CaretRect,
} from './caret-rect.ts'
import { getEditorConfig } from './editor-config.ts'
import { getCaretTail, isHiddenChar, type CaretTail } from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { getRevealToken } from './mark-mode.ts'
import { defineViewAttributes, type ViewAttributes } from './view-attributes.ts'

const DATA_ATTRIBUTE = 'data-meowdown-virtual-caret'

// Marks the editor element while a virtual caret is installed. `style.css` hides
// Wordgard's own caret under it.
const HOST_ATTRIBUTE = 'data-meowdown-virtual-caret-host'

// Marks the content element while Wordgard draws its horizontal caret between
// two blocks. `:has(.wg-cursor-h)` in `style.css` would say the same, but the
// browser then restyles the whole document each time Wordgard moves its caret.
const BLOCK_CARET_ATTRIBUTE = 'data-meowdown-block-caret'

// The measured rect is the glyph box, which reads short against the airy
// line-height; stand the caret taller around its center.
const CARET_STRETCH = 1.2

function stretchCaretRect(rect: CaretRect): CaretRect {
  const extra = rect.height * (CARET_STRETCH - 1)
  return { left: rect.left, top: rect.top - extra / 2, height: rect.height + extra }
}

function measureCaretRect(wg: Wordgard): CaretRect | undefined {
  const { head, headSide } = wg.state.selection
  const rect = findCoordsCaretRect(wg, head, headSide)
  if (rect != null) return stretchCaretRect(rect)
  return findAtomCaretRect(wg, head)
}

// Beside a hidden run the browser can place the native caret in the hidden text,
// which has no height. At the end of a text Wordgard puts the DOM selection in
// the parent element: the browser draws a caret there, but its range has no rect.
function canUseNativeCaret(wg: Wordgard): boolean {
  const { state } = wg
  const { head } = state.selection
  if (isHiddenChar(state, head - 1) || isHiddenChar(state, head)) return false
  if (findNativeCaretRect(wg) != null) return true
  if (state.sel.head.parent.node.contentLength === 0) return false
  return (tryCoordsAtPos(wg, head, -1) ?? tryCoordsAtPos(wg, head, 1)) != null
}

function isBlockCaret(state: GardState): boolean {
  return state.selection.isCursor && !state.sel.head.parent.node.inlineContent
}

interface DOMPoint {
  readonly node: Node | undefined
  readonly offset: number
}

function getDOMSelectionFocus(document: Document): DOMPoint {
  const domSelection = document.getSelection()
  return { node: domSelection?.focusNode ?? undefined, offset: domSelection?.focusOffset ?? -1 }
}

function isSameDOMPoint(a: DOMPoint, b: DOMPoint): boolean {
  return a.node === b.node && a.offset === b.offset
}

interface CaretSnapshot {
  readonly x: number
  readonly y: number
  readonly height: number
  readonly head: number
  readonly revealToken: symbol | undefined
  readonly focus: DOMPoint
}

// The caret draws into a host-owned zero-size in-flow layer, never inside the
// contenteditable: a `contenteditable=false` element inside the content DOM
// shifts the browser's insertion point at the document edges (Chrome inserts
// typed text before the element instead of into the first textblock). The
// layer must live outside the content element and scroll together with the content;
// the caret's coordinates are re-derived from the layer's own measured rect,
// so its exact placement is free and no positioned ancestor is required.
class VirtualCaretView implements Wordgard.Plugin.Value {
  readonly #wg: Wordgard
  readonly #layer: HTMLElement
  readonly #caret: HTMLElement
  readonly #motion: CaretMotion
  readonly #document: Document
  #abortController: AbortController | undefined
  #lastCaret: CaretSnapshot | undefined
  #lastTail: CaretTail | undefined
  #repositionRequested = false

  constructor(wg: Wordgard, layer: HTMLElement) {
    this.#wg = wg
    this.#document = wg.contentDOM.ownerDocument
    this.#layer = layer
    this.#caret = this.#document.createElement('div')
    this.#caret.className = VIRTUAL_CARET_CLASS
    this.#caret.dataset.testid = 'virtual-caret'
    this.#caret.hidden = true
    this.#motion = new CaretMotion(this.#caret)
  }

  connect() {
    const { contentDOM, dom } = this.#wg
    this.#layer.classList.add(VIRTUAL_CARET_LAYER_CLASS)
    this.#layer.append(this.#caret)
    this.#abortController = new AbortController()
    const signal = this.#abortController.signal
    this.#document.addEventListener('selectionchange', this.#handleSelectionChange, { signal })
    this.#document.defaultView?.addEventListener('resize', this.#requestReposition, { signal })
    signal.addEventListener('abort', onIsTouchInputChange(this.#requestReposition))
    contentDOM.addEventListener('focus', this.#requestReposition, { signal })
    contentDOM.addEventListener('blur', this.#hideCaret, { signal })
    if (typeof ResizeObserver !== 'undefined') {
      const contentResizeObserver = new ResizeObserver(this.#requestReposition)
      for (const element of new Set([contentDOM, dom.parentElement, this.#layer.parentElement])) {
        if (element != null) contentResizeObserver.observe(element)
      }
      // `ResizeObserver.observe()` replaces any prior `box` option on the same target.
      const borderResizeObserver = new ResizeObserver(this.#requestReposition)
      borderResizeObserver.observe(contentDOM, { box: 'border-box' })
      signal.addEventListener('abort', () => {
        contentResizeObserver.disconnect()
        borderResizeObserver.disconnect()
      })
    }
    this.#requestReposition()
  }

  update() {
    this.#wg.scheduleDOMRead(this.#reposition)
  }

  docUpdate() {
    this.#wg.scheduleDOMRead(this.#reposition)
  }

  disconnect() {
    this.#abortController?.abort()
    this.#repositionRequested = false
    this.#hideCaret()
    this.#caret.remove()
    this.#layer.classList.remove(VIRTUAL_CARET_LAYER_CLASS)
  }

  #restartBlink() {
    for (const animation of this.#caret.getAnimations()) {
      if (animation instanceof CSSAnimation) animation.currentTime = 0
    }
  }

  // The next flush reads the DOM selection into the state before it measures.
  readonly #handleSelectionChange = (): void => {
    if (this.#wg.hasFocus) this.#wg.scheduleDOMRead(this.#reposition)
  }

  readonly #flushReposition = (): void => {
    if (this.#repositionRequested === false) return
    this.#repositionRequested = false
    this.#reposition()
  }

  readonly #requestReposition = (): void => {
    if (this.#repositionRequested === true) return
    this.#repositionRequested = true

    queueMicrotask(this.#flushReposition)
  }

  readonly #reposition = (): void => {
    const wg = this.#wg
    if (!wg.connected) return
    const { state } = wg
    // At a block position between two blocks Wordgard draws a horizontal caret.
    const drawable =
      wg.hasFocus && state.selection.isCursor && state.sel.head.parent.node.inlineContent
    if (!drawable) {
      this.#hideCaret()
      return
    }

    // Use the native caret if it is visible and the last input modality was touch.
    // This ensures that we can render the drag magnifier on touch devices.
    if (getIsTouchInput() && canUseNativeCaret(wg)) {
      this.#hideCaret()
      return
    }

    const viewportRect = measureCaretRect(wg)
    if (viewportRect == null) {
      this.#hideCaret()
      return
    }

    const layerRect = this.#layer.getBoundingClientRect()
    const rect: CaretRect = {
      left: viewportRect.left - layerRect.left,
      top: viewportRect.top - layerRect.top,
      height: viewportRect.height,
    }
    // In hide mode the two doc positions at a hidden run boundary render at
    // one x; the tail (typing affinity) tells them apart.
    const tail =
      getMarkMode(state) === 'hide' && !getIsTouchInput()
        ? getCaretTail(state, state.selection.head)
        : undefined
    this.#showCaret(rect, tail)
  }

  #renderTail(tail?: CaretTail) {
    if (tail === this.#lastTail) return
    this.#lastTail = tail

    if (tail == null) {
      delete this.#caret.dataset.tail
    } else {
      this.#caret.dataset.tail = tail
    }
  }

  readonly #hideCaret = (): void => {
    this.#renderTail()
    if (this.#lastCaret == null) return
    this.#lastCaret = undefined
    this.#motion.reset()
    this.#caret.hidden = true
    this.#wg.contentDOM.removeAttribute(DATA_ATTRIBUTE)
  }

  #shouldSnap(previous: CaretSnapshot, next: CaretSnapshot, selectionMoved: boolean): boolean {
    if (getEditorConfig(this.#wg.state).caretGlide === false) return true
    if (next.revealToken !== previous.revealToken || getIsPointerSelection()) return true
    if (next.x === previous.x && next.y === previous.y) return false
    // The layout moved the caret (a reflow), not the selection.
    if (!selectionMoved) return true
    return shouldSnapCaret(next.x - previous.x, next.y - previous.y, next.height, previous.height)
  }

  #showCaret(rect: CaretRect, tail: CaretTail | undefined) {
    const viewWindow = this.#document.defaultView
    // A transform at a fractional device pixel draws a blurred bar.
    const pixelRatio = viewWindow?.devicePixelRatio ?? 1
    const state = this.#wg.state
    const next: CaretSnapshot = {
      x: Math.round(rect.left * pixelRatio) / pixelRatio,
      y: Math.round(rect.top * pixelRatio) / pixelRatio,
      height: rect.height,
      head: state.selection.head,
      revealToken: getRevealToken(state),
      focus: getDOMSelectionFocus(this.#document),
    }
    const previous = this.#lastCaret
    // The DOM selection can move while the head stays, for example when Wordgard
    // rewrites it to an equivalent position without moving the caret.
    const headMoved = previous?.head !== next.head
    const focusMoved = previous != null && !isSameDOMPoint(previous.focus, next.focus)
    const positionMoved = previous?.x !== next.x || previous.y !== next.y
    if (headMoved || (focusMoved && positionMoved)) this.#restartBlink()
    const snap = previous == null || this.#shouldSnap(previous, next, headMoved || focusMoved)

    this.#lastCaret = next
    this.#motion.move(next.x, next.y, snap, tail == null)
    this.#renderTail(tail)
    this.#caret.hidden = false
    if (previous?.height !== next.height) {
      this.#caret.style.height = `${next.height}px`
    }
    if (previous == null) {
      this.#wg.contentDOM.setAttribute(DATA_ATTRIBUTE, '')
    }
  }
}

/**
 * Draws the caret as an overlay element and hides the native caret via CSS
 * (`caret-color: transparent`). The native DOM selection stays fully alive,
 * so IME, clicks, and typing keep their native behavior; only the caret pixels
 * are ours. Applies to every mark mode.
 *
 * On a touch screen, while the last input was a finger or pen
 * ({@link getIsTouchInput}), the roles flip: the native caret stays visible
 * (it carries the system touch affordances: the drag magnifier, the caret-drag
 * long-press mode) and the virtual caret draws only at positions where the
 * native caret has no geometry, such as beside hidden Markdown syntax.
 *
 * `layer` is the element the caret draws into. The host owns its placement:
 * it must live outside the contenteditable and scroll together with the
 * content.
 */
export function defineVirtualCaret(layer: HTMLElement): GardState.Extension {
  return [
    Wordgard.editorAttributes.of({ [HOST_ATTRIBUTE]: '' }),
    defineViewAttributes((state): ViewAttributes => {
      return isBlockCaret(state) ? { [BLOCK_CARET_ATTRIBUTE]: '' } : {}
    }),
    Wordgard.Plugin.define((wg) => new VirtualCaretView(wg, layer)).extension,
  ]
}
