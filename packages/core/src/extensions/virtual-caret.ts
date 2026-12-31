import { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { VIRTUAL_CARET_CLASS, VIRTUAL_CARET_LAYER_CLASS } from '../class-names.ts'
import { CaretMotion, shouldSnapCaret } from '../utils/caret-spring.ts'
import {
  getIsPointerSelection,
  getIsTouchInput,
  onIsTouchInputChange,
} from '../utils/input-modality.ts'
import { isAfterLineBreak } from '../utils/line-break.ts'

import {
  findAtomCaretRect,
  findCoordsCaretRect,
  findNativeCaretRect,
  type CaretRect,
} from './caret-rect.ts'
import { getEditorConfig } from './editor-config-getter.ts'
import { getCaretTail, type CaretTail } from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { getRevealToken } from './mark-mode.ts'

const DATA_ATTRIBUTE = 'data-meowdown-virtual-caret'
const CARET_STRETCH = 1.2

function stretchCaretRect(rect: CaretRect): CaretRect {
  const extra = rect.height * (CARET_STRETCH - 1)
  return { left: rect.left, top: rect.top - extra / 2, height: rect.height + extra }
}

function measureCaretRect(wg: Wordgard, nativeRect: CaretRect | undefined): CaretRect | undefined {
  const rect = nativeRect ?? findCoordsCaretRect(wg)
  if (rect != null) return stretchCaretRect(rect)
  return findAtomCaretRect(wg)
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

class VirtualCaretView implements Wordgard.Plugin.Value {
  readonly #wg: Wordgard
  readonly #layer: HTMLElement
  readonly #caret: HTMLElement
  readonly #motion: CaretMotion
  readonly #document: Document
  readonly #abortController = new AbortController()
  #lastCaret: CaretSnapshot | undefined
  #lastTail: CaretTail | undefined
  #repositionRequested = false
  #frame: number | undefined
  #settledFocus: DOMPoint
  #destroyed = false

  constructor(wg: Wordgard, layer: HTMLElement) {
    this.#wg = wg
    this.#document = wg.dom.ownerDocument
    this.#layer = layer
    this.#layer.classList.add(VIRTUAL_CARET_LAYER_CLASS)
    this.#caret = this.#layer.appendChild(this.#document.createElement('div'))
    this.#caret.className = VIRTUAL_CARET_CLASS
    this.#caret.dataset.testid = 'virtual-caret'
    this.#caret.hidden = true
    this.#motion = new CaretMotion(this.#caret)
    this.#settledFocus = getDOMSelectionFocus(this.#document)
    const signal = this.#abortController.signal
    this.#document.addEventListener('selectionchange', this.#handleSelectionChange, { signal })
    this.#document.defaultView?.addEventListener('resize', this.#requestReposition, { signal })
    signal.addEventListener('abort', onIsTouchInputChange(this.#requestReposition))
    wg.contentDOM.addEventListener('focus', this.#requestReposition, { signal })
    wg.contentDOM.addEventListener('blur', this.#hideCaret, { signal })
    if (typeof ResizeObserver !== 'undefined') {
      const contentResizeObserver = new ResizeObserver(this.#requestReposition)
      for (const element of new Set([wg.dom, wg.dom.parentElement, layer.parentElement])) {
        if (element != null) contentResizeObserver.observe(element)
      }
      const borderResizeObserver = new ResizeObserver(this.#requestReposition)
      borderResizeObserver.observe(wg.dom, { box: 'border-box' })
      signal.addEventListener('abort', () => {
        contentResizeObserver.disconnect()
        borderResizeObserver.disconnect()
      })
    }
    this.#requestReposition()
  }

  update(): void {
    this.#settledFocus = getDOMSelectionFocus(this.#document)
    this.#requestReposition()
  }

  disconnect(): void {
    this.#cleanup()
  }

  remove(): void {
    this.#cleanup()
  }

  #cleanup(): void {
    if (this.#destroyed) return
    this.#destroyed = true
    this.#abortController.abort()
    this.#repositionRequested = false
    this.#cancelFrame()
    this.#lastCaret = undefined
    this.#motion.reset()
    this.#caret.remove()
    this.#layer.classList.remove(VIRTUAL_CARET_LAYER_CLASS)
    this.#wg.dom.removeAttribute(DATA_ATTRIBUTE)
  }

  #restartBlink() {
    for (const animation of this.#caret.getAnimations()) {
      if (animation instanceof CSSAnimation) animation.currentTime = 0
    }
  }

  #cancelFrame() {
    if (this.#frame == null) return
    this.#document.defaultView?.cancelAnimationFrame(this.#frame)
    this.#frame = undefined
  }

  #requestFrame() {
    this.#frame ??= this.#document.defaultView?.requestAnimationFrame(this.#flushFrame)
  }

  readonly #flushFrame = (): void => {
    this.#frame = undefined
    this.#reposition()
  }

  readonly #handleSelectionChange = (): void => {
    this.#settledFocus = getDOMSelectionFocus(this.#document)
    if (this.#repositionRequested || !this.#wg.hasFocus) return
    this.#requestFrame()
  }

  readonly #flushReposition = (): void => {
    if (this.#repositionRequested === false) return
    this.#repositionRequested = false
    this.#reposition()
  }

  readonly #requestReposition = (): void => {
    this.#cancelFrame()
    if (this.#repositionRequested === true) return
    this.#repositionRequested = true
    queueMicrotask(this.#flushReposition)
  }

  #reposition(): void {
    const wg = this.#wg
    if (this.#destroyed || !wg.dom.isConnected) return
    if (!wg.hasFocus) {
      this.#hideCaret()
      return
    }

    const focus = getDOMSelectionFocus(this.#document)
    if (!isSameDOMPoint(focus, this.#settledFocus)) {
      this.#settledFocus = focus
      this.#requestFrame()
      return
    }

    const state = wg.state
    const selection = state.selection
    const drawable = selection instanceof GardSelection.Text && selection.empty

    if (!drawable) {
      this.#hideCaret()
      return
    }

    const $head = state.doc.resolve(selection.head)
    const skipNativeCaretRect = isAfterLineBreak($head)
    const nativeRect = skipNativeCaretRect ? undefined : findNativeCaretRect(wg)

    if (nativeRect && getIsTouchInput()) {
      this.#hideCaret()
      return
    }

    const viewportRect = measureCaretRect(wg, nativeRect)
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
    const tail =
      getMarkMode(state) === 'hide' && !getIsTouchInput()
        ? getCaretTail(state, selection.head)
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
    this.#wg.dom.removeAttribute(DATA_ATTRIBUTE)
  }

  #shouldSnap(previous: CaretSnapshot, next: CaretSnapshot, selectionMoved: boolean): boolean {
    if (getEditorConfig(this.#wg.state).caretGlide === false) return true
    if (next.revealToken !== previous.revealToken || getIsPointerSelection()) return true
    if (next.x === previous.x && next.y === previous.y) return false
    if (!selectionMoved) return true
    return shouldSnapCaret(next.x - previous.x, next.y - previous.y, next.height, previous.height)
  }

  #showCaret(rect: CaretRect, tail: CaretTail | undefined) {
    const viewWindow = this.#document.defaultView
    const pixelRatio = viewWindow?.devicePixelRatio ?? 1
    const state = this.#wg.state
    const next: CaretSnapshot = {
      x: Math.round(rect.left * pixelRatio) / pixelRatio,
      y: Math.round(rect.top * pixelRatio) / pixelRatio,
      height: rect.height,
      head: state.selection.head,
      revealToken: getRevealToken(state),
      focus: this.#settledFocus,
    }
    const previous = this.#lastCaret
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
      this.#wg.dom.setAttribute(DATA_ATTRIBUTE, '')
    }
  }
}

/**
 * Draws the caret as an overlay element inside `layer` with optional spring
 * gliding (controlled by `EditorConfig.caretGlide`).
 */
export function defineVirtualCaret(layer: HTMLElement): GardState.Extension {
  return Wordgard.Plugin.define((wg) => new VirtualCaretView(wg, layer))
}
