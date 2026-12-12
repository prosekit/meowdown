import {
  definePlugin,
  isTextSelection,
  Priority,
  withPriority,
  type PlainExtension,
} from '@prosekit/core'
import type { EditorState, PluginView, Transaction } from '@prosekit/pm/state'
import { Plugin, PluginKey } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import { VIRTUAL_CARET_CLASS, VIRTUAL_CARET_LAYER_CLASS } from '../class-names.ts'
import { CaretMotion, shouldSnapCaret } from '../utils/caret-spring.ts'
import {
  getIsPointerSelection,
  getIsTouchInput,
  onIsTouchInputChange,
} from '../utils/input-modality.ts'
import { isAfterLineBreak } from '../utils/line-break.ts'
import type { PositionRange } from '../utils/range.ts'

import {
  findAtomCaretRect,
  findCoordsCaretRect,
  findNativeCaretRect,
  type CaretRect,
} from './caret-rect.ts'
import { getEditorConfig } from './editor-config-getter.ts'
import { getCaretTail, type CaretTail } from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { getRevealedPackRanges, type MarkMode } from './mark-mode.ts'

interface VirtualCaretPluginState {
  readonly markMode: MarkMode
  readonly revealedRanges: readonly PositionRange[]
  readonly revealToken: symbol
}

const key = new PluginKey<VirtualCaretPluginState>('meowdown-virtual-caret')

const BLINK_ANIMATIONS = ['md-virtual-caret-blink', 'md-virtual-caret-blink2'] as const

const DATA_ATTRIBUTE = 'data-meowdown-virtual-caret'

// The measured rect is the glyph box, which reads short against the airy
// line-height; stand the caret taller around its center.
const CARET_STRETCH = 1.2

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

function getActiveRevealedRanges(state: EditorState, mode: MarkMode): readonly PositionRange[] {
  return mode === 'focus' || mode === 'hide' ? getRevealedPackRanges(state, mode) : []
}

function createPluginState(state: EditorState, markMode: MarkMode): VirtualCaretPluginState {
  return {
    markMode,
    revealedRanges: getActiveRevealedRanges(state, markMode),
    revealToken: Symbol('virtual-caret-reveal'),
  }
}

function applyPluginState(
  tr: Transaction,
  prev: VirtualCaretPluginState,
  oldState: EditorState,
  newState: EditorState,
): VirtualCaretPluginState {
  const markMode = getMarkMode(newState)
  if (markMode !== prev.markMode) {
    return createPluginState(newState, markMode)
  }
  if (!tr.docChanged && oldState.selection.eq(newState.selection)) return prev
  const revealedRanges = getActiveRevealedRanges(newState, markMode)
  if (prev.revealedRanges.length === 0 && revealedRanges.length === 0) return prev
  const isSameReveal =
    prev.revealedRanges.length === revealedRanges.length &&
    prev.revealedRanges.every((range, i) => {
      return (
        tr.mapping.map(range.from, 1) === revealedRanges[i].from &&
        tr.mapping.map(range.to, -1) === revealedRanges[i].to
      )
    })
  if (!isSameReveal) return createPluginState(newState, markMode)
  return { markMode, revealedRanges, revealToken: prev.revealToken }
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
// layer must live outside `view.dom` and scroll together with the content;
// the caret's coordinates are re-derived from the layer's own measured rect,
// so its exact placement is free and no positioned ancestor is required.
class VirtualCaretView implements PluginView {
  readonly #view: EditorView
  readonly #layer: HTMLElement
  readonly #caret: HTMLElement
  readonly #motion: CaretMotion
  readonly #document: Document
  readonly #contentResizeObserver: ResizeObserver | undefined
  readonly #borderResizeObserver: ResizeObserver | undefined
  readonly #unsubscribeModality: () => void
  #lastCaret: CaretSnapshot | undefined
  #lastTail: CaretTail | undefined
  #blinkIndex = 0
  #repositionRequested = false
  #frame: number | undefined
  // The DOM selection focus that ProseMirror has seen: it either wrote it
  // during an update or was told about it by a `selectionchange` event.
  #settledFocus: DOMPoint

  constructor(view: EditorView, layer: HTMLElement) {
    this.#view = view
    this.#document = view.dom.ownerDocument
    this.#layer = layer
    this.#layer.classList.add(VIRTUAL_CARET_LAYER_CLASS)
    this.#caret = this.#layer.appendChild(this.#document.createElement('div'))
    this.#caret.className = VIRTUAL_CARET_CLASS
    this.#caret.dataset.testid = 'virtual-caret'
    this.#motion = new CaretMotion(this.#caret)
    this.#settledFocus = getDOMSelectionFocus(this.#document)
    this.#document.addEventListener('selectionchange', this.#handleSelectionChange)
    this.#document.defaultView?.addEventListener('resize', this.#requestReposition)
    this.#unsubscribeModality = onIsTouchInputChange(this.#requestReposition)
    view.dom.addEventListener('focus', this.#handleFocus)
    view.dom.addEventListener('blur', this.#handleBlur)
    if (typeof ResizeObserver !== 'undefined') {
      this.#contentResizeObserver = new ResizeObserver(this.#requestReposition)
      this.#contentResizeObserver.observe(view.dom)
      if (view.dom.parentElement != null) {
        this.#contentResizeObserver.observe(view.dom.parentElement)
      }
      if (layer.parentElement != null && layer.parentElement !== view.dom.parentElement) {
        this.#contentResizeObserver.observe(layer.parentElement)
      }
      // `ResizeObserver.observe()` replaces any prior `box` option on the same target.
      this.#borderResizeObserver = new ResizeObserver(this.#requestReposition)
      this.#borderResizeObserver.observe(view.dom, { box: 'border-box' })
    }
    if (view.hasFocus()) this.#handleFocus()
    this.#requestReposition()
  }

  update() {
    this.#settledFocus = getDOMSelectionFocus(this.#document)
    this.#requestReposition()
  }

  destroy() {
    this.#document.removeEventListener('selectionchange', this.#handleSelectionChange)
    this.#document.defaultView?.removeEventListener('resize', this.#requestReposition)
    this.#repositionRequested = false
    this.#cancelFrame()
    this.#unsubscribeModality()
    this.#view.dom.removeEventListener('focus', this.#handleFocus)
    this.#view.dom.removeEventListener('blur', this.#handleBlur)
    this.#contentResizeObserver?.disconnect()
    this.#borderResizeObserver?.disconnect()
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

  // `prosemirror-view` re-appends its `selectionchange` listener after ours, so
  // a microtask scheduled here would run with a stale `view.state`. Defer to
  // the next frame: when ProseMirror turns the event into a transaction, its
  // synchronous `update()` repositions first and cancels this frame.
  readonly #handleSelectionChange = (): void => {
    this.#settledFocus = getDOMSelectionFocus(this.#document)
    if (this.#repositionRequested || !this.#view.hasFocus()) return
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
    const view = this.#view
    if (view.isDestroyed) return
    if (!view.hasFocus()) {
      delete this.#layer.dataset.focused
      this.#hideCaret()
      return
    }

    // The DOM selection moved and its `selectionchange` event is still in
    // flight, so `view.state` is one step behind the DOM. Drawing now would
    // mix the new DOM position with the old state. Try again on the next
    // frame, unless the event repositions the caret first.
    const focus = getDOMSelectionFocus(this.#document)
    if (!isSameDOMPoint(focus, this.#settledFocus)) {
      this.#settledFocus = focus
      this.#requestFrame()
      return
    }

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
    // In hide mode the two doc positions at a hidden run boundary render at
    // one x; the tail (typing affinity) tells them apart.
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

  #hideCaret() {
    this.#renderTail()
    if (this.#lastCaret == null) return
    this.#lastCaret = undefined
    this.#motion.reset()
    this.#caret.style.visibility = 'hidden'
    this.#view.dom.removeAttribute(DATA_ATTRIBUTE)
  }

  #shouldSnap(previous: CaretSnapshot, next: CaretSnapshot, selectionMoved: boolean): boolean {
    if (getEditorConfig(this.#view.state).caretGlide === false) return true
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
    const state = this.#view.state
    const next: CaretSnapshot = {
      x: Math.round(rect.left * pixelRatio) / pixelRatio,
      y: Math.round(rect.top * pixelRatio) / pixelRatio,
      height: rect.height,
      head: state.selection.head,
      revealToken: key.getState(state)?.revealToken,
      focus: this.#settledFocus,
    }
    const previous = this.#lastCaret
    // The DOM selection can move while the head stays: ProseMirror keeps its
    // state during a composition, and it rewrites the DOM selection to an
    // equivalent position without moving the caret.
    const headMoved = previous?.head !== next.head
    const focusMoved = previous != null && !isSameDOMPoint(previous.focus, next.focus)
    const positionMoved = previous?.x !== next.x || previous.y !== next.y
    if (headMoved || (focusMoved && positionMoved)) this.#restartBlink()
    const snap = previous == null || this.#shouldSnap(previous, next, headMoved || focusMoved)

    this.#lastCaret = next
    this.#motion.move(next.x, next.y, snap, tail == null)
    this.#renderTail(tail)
    this.#caret.style.visibility = ''
    if (previous?.height !== next.height) {
      this.#caret.style.height = `${next.height}px`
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
  // Run after `defineEditorConfig` so `getMarkMode(newState)` is populated in `init` and `apply`.
  return withPriority(
    definePlugin(
      new Plugin<VirtualCaretPluginState>({
        key,
        state: {
          init: (_config, state) => createPluginState(state, getMarkMode(state)),
          apply: applyPluginState,
        },
        view: (view) => new VirtualCaretView(view, layer),
      }),
    ),
    Priority.lowest,
  )
}
