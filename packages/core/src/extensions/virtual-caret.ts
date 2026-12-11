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
  const nextRanges = getActiveRevealedRanges(newState, markMode)
  if (prev.revealedRanges.length === 0 && nextRanges.length === 0) return prev
  const rangesEqual =
    prev.revealedRanges.length === nextRanges.length &&
    prev.revealedRanges.every((range, i) => {
      const mappedFrom = tr.docChanged ? tr.mapping.map(range.from, 1) : range.from
      const mappedTo = tr.docChanged ? tr.mapping.map(range.to, -1) : range.to
      return mappedFrom === nextRanges[i].from && mappedTo === nextRanges[i].to
    })
  return {
    markMode,
    revealedRanges: nextRanges,
    revealToken: rangesEqual ? prev.revealToken : Symbol('virtual-caret-reveal'),
  }
}

interface CaretSnapshot {
  readonly x: number
  readonly y: number
  readonly height: number
  readonly head: number
  readonly revealToken: symbol | undefined
  readonly focusNode: Node | undefined
  readonly focusOffset: number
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
  #lastCaret: CaretSnapshot | undefined
  #lastTail: CaretTail | undefined
  #blinkIndex = 0
  #repositionRequested = false
  #selectionFrame: number | undefined
  #selectionFrameTarget:
    | {
        readonly focusNode: Node | undefined
        readonly focusOffset: number
        readonly isCollapsed: boolean
      }
    | undefined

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
    this.#requestReposition()
  }

  destroy() {
    this.#document.removeEventListener('selectionchange', this.#handleSelectionChange)
    this.#repositionRequested = false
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
    this.#selectionFrameTarget = undefined
    if (this.#selectionFrame == null) return
    this.#document.defaultView?.cancelAnimationFrame(this.#selectionFrame)
    this.#selectionFrame = undefined
  }

  // `prosemirror-view` re-appends its `selectionchange` listener after ours, so
  // a microtask scheduled here would run with a stale `view.state`. Defer to
  // the next frame so ProseMirror's synchronous `update()` wins and cancels
  // this frame; snapshot the observed DOM selection so a dangling frame from an
  // earlier echo `selectionchange` bails out if a newer native move is in flight.
  readonly #handleSelectionChange = (): void => {
    if (this.#repositionRequested || !this.#view.hasFocus()) return
    const domSelection = this.#document.getSelection()
    this.#selectionFrameTarget = {
      focusNode: domSelection?.focusNode ?? undefined,
      focusOffset: domSelection?.focusOffset ?? -1,
      isCollapsed: domSelection?.isCollapsed ?? true,
    }
    if (this.#selectionFrame != null) return
    const viewWindow = this.#document.defaultView
    if (viewWindow == null) return
    this.#selectionFrame = viewWindow.requestAnimationFrame(this.#flushSelectionFrame)
  }

  readonly #flushSelectionFrame = (): void => {
    const expected = this.#selectionFrameTarget
    this.#selectionFrame = undefined
    this.#selectionFrameTarget = undefined
    if (expected == null) return
    const domSelection = this.#document.getSelection()
    if (
      (domSelection?.focusNode ?? undefined) !== expected.focusNode ||
      (domSelection?.focusOffset ?? -1) !== expected.focusOffset ||
      (domSelection?.isCollapsed ?? true) !== expected.isCollapsed
    ) {
      return
    }
    this.#reposition(true)
  }

  readonly #flushReposition = (): void => {
    if (this.#repositionRequested === false) return
    this.#repositionRequested = false
    this.#reposition(false)
  }

  readonly #requestReposition = (): void => {
    this.#cancelSelectionFrame()
    if (this.#repositionRequested === true) return
    this.#repositionRequested = true

    queueMicrotask(this.#flushReposition)
  }

  #reposition(fromSelectionFrame: boolean): void {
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
    this.#showCaret(rect, tail, fromSelectionFrame)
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
    if (next.revealToken !== previous.revealToken || getIsPointerSelection()) return true
    if (next.x === previous.x && next.y === previous.y) return false
    const domSelectionMoved =
      (fromSelectionFrame || this.#view.composing) &&
      (next.focusNode !== previous.focusNode || next.focusOffset !== previous.focusOffset)
    if (next.head === previous.head && !domSelectionMoved) return true
    return shouldSnapCaret(next.x - previous.x, next.y - previous.y, next.height, previous.height)
  }

  #showCaret(rect: CaretRect, tail: CaretTail | undefined, fromSelectionFrame: boolean) {
    const viewWindow = this.#document.defaultView
    // A transform at a fractional device pixel draws a blurred bar.
    const pixelRatio = viewWindow?.devicePixelRatio ?? 1
    const state = this.#view.state
    const domSelection = this.#document.getSelection()
    const next: CaretSnapshot = {
      x: Math.round(rect.left * pixelRatio) / pixelRatio,
      y: Math.round(rect.top * pixelRatio) / pixelRatio,
      height: rect.height,
      head: state.selection.head,
      revealToken: key.getState(state)?.revealToken,
      focusNode: domSelection?.focusNode ?? undefined,
      focusOffset: domSelection?.focusOffset ?? -1,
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
