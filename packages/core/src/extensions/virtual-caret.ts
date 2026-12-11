import { noop } from '@ocavue/utils'
import { definePlugin, isTextSelection, type PlainExtension } from '@prosekit/core'
import type { EditorState, PluginView } from '@prosekit/pm/state'
import { Plugin, PluginKey } from '@prosekit/pm/state'
import type { Mapping } from '@prosekit/pm/transform'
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
import { getEditorConfig } from './editor-config-getter.ts'
import { getCaretTail, type CaretTail } from './hidden-run.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { getRevealedPackRanges } from './mark-mode.ts'

const key = new PluginKey<Mapping | undefined>('meowdown-virtual-caret')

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

function getActiveRevealedRanges(state: EditorState): readonly { from: number; to: number }[] {
  const mode = getMarkMode(state)
  return mode === 'focus' || mode === 'hide' ? getRevealedPackRanges(state, mode) : []
}

function didRevealedRangesChange(
  oldState: EditorState,
  newState: EditorState,
  mapping: Mapping | undefined,
): boolean {
  if (getMarkMode(oldState) !== getMarkMode(newState)) return true
  if (oldState.doc === newState.doc && oldState.selection.eq(newState.selection)) return false
  const oldRanges = getActiveRevealedRanges(oldState)
  const newRanges = getActiveRevealedRanges(newState)
  if (oldRanges.length !== newRanges.length) return true
  for (let i = 0; i < oldRanges.length; i++) {
    const mappedFrom = mapping ? mapping.map(oldRanges[i].from, 1) : oldRanges[i].from
    const mappedTo = mapping ? mapping.map(oldRanges[i].to, -1) : oldRanges[i].to
    if (mappedFrom !== newRanges[i].from || mappedTo !== newRanges[i].to) return true
  }
  return false
}

// Snap instead of gliding on non-continuous jumps: large jumps such as
// Cmd+Arrow, cross-line horizontal swings such as soft line wraps, and
// abrupt height jumps such as moving onto a tall inline image atom. Reflows
// without a selection change and syntax reveals snap in `#showCaret`.
export function shouldSnapCaret(
  deltaX: number,
  deltaY: number,
  caretHeight: number,
  previousHeight = caretHeight,
): boolean {
  if (Math.hypot(deltaX, deltaY) > MAX_GLIDE_DISTANCE_PX) return true
  const referenceHeight = Math.min(caretHeight, previousHeight)
  if (Math.abs(caretHeight - previousHeight) > referenceHeight) return true
  const sameLine = Math.abs(deltaY) <= referenceHeight * 0.5
  return !sameLine && Math.abs(deltaX) > referenceHeight * 2
}

// The caret draws into a host-owned zero-size in-flow layer, never inside the
// contenteditable: a `contenteditable=false` element inside the content DOM
// shifts the browser's insertion point at the document edges (Chrome inserts
// typed text before the element instead of into the first textblock). The
// layer must live outside `view.dom` and scroll together with the content;
// the caret's coordinates are re-derived from the layer's own measured rect,
// so its exact placement is free and no positioned ancestor is required.
interface CaretSnapshot {
  readonly x: number
  readonly y: number
  readonly height: number
  readonly head: number
  readonly revealVersion: number
  readonly focusNode: Node | undefined
  readonly focusOffset: number
}

class VirtualCaretView implements PluginView {
  readonly #view: EditorView
  readonly #layer: HTMLElement
  readonly #caret: HTMLElement
  readonly #motion: CaretMotion
  readonly #document: Document
  readonly #resizeObserver: ResizeObserver | undefined
  readonly #unsubscribeModality: () => void
  #lastCaret: CaretSnapshot | undefined
  #lastTail: CaretTail | undefined
  #blinkIndex = 0
  #revealVersion = 0
  #repositionRequested = false
  #selectionFrame: number | undefined
  #fromSelectionFrame = false

  constructor(view: EditorView, layer: HTMLElement) {
    this.#view = view
    this.#document = view.dom.ownerDocument
    this.#layer = layer
    this.#layer.classList.add(VIRTUAL_CARET_LAYER_CLASS)
    this.#caret = this.#layer.appendChild(this.#document.createElement('div'))
    this.#caret.className = VIRTUAL_CARET_CLASS
    this.#caret.dataset.testid = 'virtual-caret'
    this.#motion = new CaretMotion(this.#caret)
    this.#document.addEventListener('selectionchange', this.#handleSelectionChange)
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
    if (didRevealedRangesChange(prevState, view.state, key.getState(view.state))) {
      this.#revealVersion++
    }
    this.#requestReposition()
  }

  destroy() {
    this.#document.removeEventListener('selectionchange', this.#handleSelectionChange)
    this.#cancelSelectionFrame()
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

  #cancelSelectionFrame() {
    if (this.#selectionFrame == null) return
    this.#document.defaultView?.cancelAnimationFrame(this.#selectionFrame)
    this.#selectionFrame = undefined
  }

  // `prosemirror-view` re-appends its `selectionchange` listener after ours, so
  // a microtask scheduled here would run with a stale `view.state`. Defer to
  // the next frame so ProseMirror's synchronous `update()` wins and cancels
  // this frame; pure-DOM selection changes (IME, soft-wrap affinity) still
  // reposition before paint.
  readonly #handleSelectionChange = (): void => {
    if (this.#selectionFrame != null) return
    const viewWindow = this.#document.defaultView
    if (viewWindow == null) return
    this.#selectionFrame = viewWindow.requestAnimationFrame(this.#flushSelectionFrame)
  }

  readonly #flushSelectionFrame = (): void => {
    this.#selectionFrame = undefined
    this.#fromSelectionFrame = true
    this.#repositionRequested = true
    this.#reposition()
  }

  readonly #requestReposition = (): void => {
    this.#cancelSelectionFrame()
    if (this.#repositionRequested === true) return
    this.#repositionRequested = true

    queueMicrotask(this.#reposition)
  }

  readonly #reposition = () => {
    if (this.#repositionRequested === false) return
    this.#repositionRequested = false
    const fromSelectionFrame = this.#fromSelectionFrame
    this.#fromSelectionFrame = false

    const view = this.#view
    if (view.isDestroyed) return
    if (!view.hasFocus()) {
      delete this.#layer.dataset.focused
      this.#hideCaret()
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
    const revealVersion = this.#revealVersion
    const domSelection = this.#document.getSelection()
    const focusNode = domSelection?.focusNode ?? undefined
    const focusOffset = domSelection?.focusOffset ?? -1
    this.#showCaret(
      rect,
      selection.head,
      revealVersion,
      fromSelectionFrame,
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

  #shouldSnap(
    previous: CaretSnapshot | undefined,
    next: CaretSnapshot,
    fromSelectionFrame: boolean,
  ): boolean {
    if (previous == null) return true
    if (getEditorConfig(this.#view.state).caretGlide === false) return true
    if (next.revealVersion !== previous.revealVersion || getIsPointerSelection()) return true
    if (next.x === previous.x && next.y === previous.y) return false
    const domSelectionMoved =
      (fromSelectionFrame || this.#view.composing) &&
      (next.focusNode !== previous.focusNode || next.focusOffset !== previous.focusOffset)
    if (next.head === previous.head && !domSelectionMoved) return true
    return shouldSnapCaret(next.x - previous.x, next.y - previous.y, next.height, previous.height)
  }

  #showCaret(
    rect: CaretRect,
    head: number,
    revealVersion: number,
    fromSelectionFrame: boolean,
    focusNode: Node | undefined,
    focusOffset: number,
    tail: CaretTail | undefined,
  ) {
    const viewWindow = this.#document.defaultView
    // A transform at a fractional device pixel draws a blurred bar.
    const pixelRatio = viewWindow?.devicePixelRatio ?? 1
    const next: CaretSnapshot = {
      x: Math.round(rect.left * pixelRatio) / pixelRatio,
      y: Math.round(rect.top * pixelRatio) / pixelRatio,
      height: rect.height,
      head,
      revealVersion,
      focusNode,
      focusOffset,
    }
    const previous = this.#lastCaret
    if (
      fromSelectionFrame &&
      previous != null &&
      (next.x !== previous.x || next.y !== previous.y)
    ) {
      this.#restartBlink()
    }
    const snap = this.#shouldSnap(previous, next, fromSelectionFrame)

    this.#lastCaret = next
    this.#motion.move(next.x, next.y, snap, tail == null)
    this.#renderTail(tail)
    this.#caret.style.visibility = ''
    if (previous == null || previous.height !== next.height) {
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
  return definePlugin(
    new Plugin<Mapping | undefined>({
      key,
      state: {
        init: noop,
        apply: (tr) => (tr.docChanged ? tr.mapping : undefined),
      },
      view: (view) => new VirtualCaretView(view, layer),
    }),
  )
}
