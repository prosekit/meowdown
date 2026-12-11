import { definePlugin, isTextSelection, type PlainExtension } from '@prosekit/core'
import type { EditorNode } from '@prosekit/pm/model'
import type { EditorState, PluginView } from '@prosekit/pm/state'
import { Plugin, PluginKey } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import { VIRTUAL_CARET_CLASS, VIRTUAL_CARET_LAYER_CLASS } from '../class-names.ts'
import { CaretMotion } from '../utils/caret-spring.ts'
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
import { getCaretTail, type CaretTail } from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { getRevealedPackRanges } from './mark-mode.ts'

const key = new PluginKey('meowdown-virtual-caret')

const BLINK_ANIMATIONS = ['md-virtual-caret-blink', 'md-virtual-caret-blink2'] as const

const DATA_ATTRIBUTE = 'data-meowdown-virtual-caret'

// The measured rect is the glyph box, which reads short against the airy
// line-height; stand the caret taller around its center.
const CARET_STRETCH = 1.2

const MAX_GLIDE_DISTANCE_PX = 350

function stretchCaretRect(rect: CaretRect): CaretRect {
  const extra = rect.height * (CARET_STRETCH - 1)
  return { left: rect.left, top: rect.top - extra / 2, height: rect.height + extra }
}

function measureCaretRect(
  view: EditorView,
  nativeRect: CaretRect | undefined,
): CaretRect | undefined {
  const rect = nativeRect ?? findCoordsCaretRect(view)
  if (rect != null) return stretchCaretRect(rect)
  return findAtomCaretRect(view)
}

// Snap instead of gliding on non-continuous jumps: large jumps such as
// Cmd+Arrow and cross-line horizontal swings such as soft line wraps. Reflows
// without a selection change and syntax reveals snap in `#showCaret`.
export function shouldSnapCaret(deltaX: number, deltaY: number, caretHeight: number): boolean {
  if (Math.hypot(deltaX, deltaY) > MAX_GLIDE_DISTANCE_PX) return true
  const sameLine = Math.abs(deltaY) <= caretHeight * 0.5
  return !sameLine && Math.abs(deltaX) > caretHeight * 2
}

// The caret draws into a host-owned zero-size in-flow layer, never inside the
// contenteditable: a `contenteditable=false` element inside the content DOM
// shifts the browser's insertion point at the document edges (Chrome inserts
// typed text before the element instead of into the first textblock). The
// layer must live outside `view.dom` and scroll together with the content;
// the caret's coordinates are re-derived from the layer's own measured rect,
// so its exact placement is free and no positioned ancestor is required.
class VirtualCaretView implements PluginView {
  readonly #view: EditorView
  readonly #layer: HTMLElement
  readonly #caret: HTMLElement
  readonly #motion: CaretMotion
  readonly #document: Document
  readonly #resizeObserver: ResizeObserver | undefined
  readonly #unsubscribeModality: () => void
  #lastCaret:
    | {
        x: number
        y: number
        height: number
        head: number
        doc: EditorNode
        revealedKey: string
        revealedCount: number
        focusNode: Node | undefined
        focusOffset: number
      }
    | undefined
  #lastTail: CaretTail | undefined
  #blinkIndex = 0
  #repositionRequested = false

  constructor(view: EditorView, layer: HTMLElement) {
    this.#view = view
    this.#document = view.dom.ownerDocument
    this.#layer = layer
    this.#layer.classList.add(VIRTUAL_CARET_LAYER_CLASS)
    this.#caret = this.#layer.appendChild(this.#document.createElement('div'))
    this.#caret.className = VIRTUAL_CARET_CLASS
    this.#caret.dataset.testid = 'virtual-caret'
    this.#motion = new CaretMotion(this.#caret)
    this.#document.addEventListener('selectionchange', this.#requestReposition)
    this.#unsubscribeModality = onIsTouchInputChange(this.#requestReposition)
    view.dom.addEventListener('focus', this.#handleFocus)
    view.dom.addEventListener('blur', this.#handleBlur)
    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(this.#requestReposition)
      this.#resizeObserver.observe(view.dom)
    }
    if (view.hasFocus()) this.#handleFocus()
    this.#requestReposition()
  }

  update(view: EditorView, prevState: EditorState) {
    if (!view.state.selection.eq(prevState.selection)) this.#restartBlink()
    this.#requestReposition()
  }

  destroy() {
    this.#document.removeEventListener('selectionchange', this.#requestReposition)
    this.#unsubscribeModality()
    this.#view.dom.removeEventListener('focus', this.#handleFocus)
    this.#view.dom.removeEventListener('blur', this.#handleBlur)
    this.#resizeObserver?.disconnect()
    this.#lastCaret = undefined
    this.#motion.reset()
    this.#caret.remove()
    this.#layer.classList.remove(VIRTUAL_CARET_LAYER_CLASS)
    delete this.#layer.dataset.focused
    this.#view.dom.removeAttribute(DATA_ATTRIBUTE)
  }

  readonly #handleFocus = (): void => {
    this.#layer.dataset.focused = ''
    this.#requestReposition()
  }

  readonly #handleBlur = (): void => {
    delete this.#layer.dataset.focused
    this.#hideCaret()
  }

  #restartBlink() {
    this.#blinkIndex = 1 - this.#blinkIndex
    this.#caret.style.animationName = BLINK_ANIMATIONS[this.#blinkIndex]
  }

  readonly #requestReposition = (): void => {
    if (this.#repositionRequested === true) return
    this.#repositionRequested = true

    queueMicrotask(this.#reposition)
  }

  readonly #reposition = () => {
    if (this.#repositionRequested === false) return
    this.#repositionRequested = false

    const view = this.#view
    if (view.isDestroyed || !view.hasFocus()) return

    const state = view.state
    const selection = state.selection
    const drawable = isTextSelection(selection) && selection.empty

    if (!drawable) {
      this.#hideCaret()
      return
    }

    const skipNativeCaretRect = isAfterLineBreak(selection.$head)
    const nativeRect = skipNativeCaretRect ? undefined : findNativeCaretRect(view)

    // Use the native rect if it exists and the last input modality was touch.
    // This ensures that we can render the drag magnifier on touch devices.
    if (nativeRect && getIsTouchInput()) {
      this.#hideCaret()
      return
    }

    const viewportRect = measureCaretRect(view, nativeRect)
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
    const mode = getMarkMode(state)
    // In hide mode the two doc positions at a hidden run boundary render at
    // one x; the tail (typing affinity) tells them apart.
    const tail =
      mode === 'hide' && !getIsTouchInput() ? getCaretTail(state, selection.head) : undefined
    const revealedRanges =
      mode === 'focus' || mode === 'hide' ? getRevealedPackRanges(state, mode) : []
    const revealedKey = revealedRanges.map((range) => range.from).join(',')
    const domSelection = this.#document.getSelection()
    const focusNode = domSelection?.focusNode ?? undefined
    const focusOffset = domSelection?.focusOffset ?? -1
    this.#showCaret(
      rect,
      state.doc,
      selection.head,
      revealedKey,
      revealedRanges.length,
      focusNode,
      focusOffset,
      tail,
    )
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

  #hideCaret() {
    this.#renderTail()
    if (this.#lastCaret == null) return
    this.#lastCaret = undefined
    this.#motion.reset()
    this.#caret.style.visibility = 'hidden'
    this.#view.dom.removeAttribute(DATA_ATTRIBUTE)
  }

  #showCaret(
    rect: CaretRect,
    doc: EditorNode,
    head: number,
    revealedKey: string,
    revealedCount: number,
    focusNode: Node | undefined,
    focusOffset: number,
    tail: CaretTail | undefined,
  ) {
    const viewWindow = this.#document.defaultView
    // A transform at a fractional device pixel draws a blurred bar.
    const pixelRatio = viewWindow?.devicePixelRatio ?? 1
    const x = Math.round(rect.left * pixelRatio) / pixelRatio
    const y = Math.round(rect.top * pixelRatio) / pixelRatio
    const previous = this.#lastCaret
    const selectionMoved =
      previous != null &&
      (head !== previous.head ||
        focusNode !== previous.focusNode ||
        focusOffset !== previous.focusOffset)
    const revealedChanged =
      previous != null &&
      (doc === previous.doc
        ? revealedKey !== previous.revealedKey
        : revealedCount !== previous.revealedCount)

    const snap =
      previous == null ||
      !selectionMoved ||
      revealedChanged ||
      getIsPointerSelection() ||
      shouldSnapCaret(x - previous.x, y - previous.y, rect.height)

    this.#lastCaret = {
      x,
      y,
      height: rect.height,
      head,
      doc,
      revealedKey,
      revealedCount,
      focusNode,
      focusOffset,
    }
    // Run `motion.move` before mutating `dataset.tail` or inline height so
    // reading `transitionDuration` does not trigger a read-after-write recalc.
    this.#motion.move(x, y, snap, tail == null)
    this.#renderTail(tail)
    this.#caret.style.visibility = ''
    if (previous == null || previous.height !== rect.height) {
      this.#caret.style.height = `${rect.height}px`
    }
    if (previous == null) {
      this.#view.dom.setAttribute(DATA_ATTRIBUTE, '')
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
export function defineVirtualCaret(layer: HTMLElement): PlainExtension {
  return definePlugin(
    new Plugin({
      key,
      view: (view) => new VirtualCaretView(view, layer),
    }),
  )
}
