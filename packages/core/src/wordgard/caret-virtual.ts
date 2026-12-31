import { Wordgard } from 'wordgard/editor'

import { VIRTUAL_CARET_CLASS, VIRTUAL_CARET_LAYER_CLASS } from '../class-names.ts'
import { CaretMotion, shouldSnapCaret } from '../utils/caret-spring.ts'
import {
  getIsPointerSelection,
  getIsTouchInput,
  onIsTouchInputChange,
} from '../utils/input-modality.ts'

import { getCaretTail } from './caret-hidden.ts'
import { measureCaret, findNativeCaretRect } from './caret-rect.ts'

const theme = Wordgard.theme({
  'wg-cursor-layer': { display: 'none' },
  'wg-content[data-native-caret]': { caretColor: 'auto !important' },
  '.md-virtual-caret-layer': {
    position: 'absolute',
    left: 0,
    top: 0,
    pointerEvents: 'none',
    zIndex: 100,
  },
  '.md-virtual-caret': {
    position: 'absolute',
    top: 0,
    left: '-1px',
    width: '2px',
    borderRadius: '999px',
    background: 'var(--meowdown-caret,currentColor)',
    transformOrigin: '0 50%',
    willChange: 'transform',
    animation: 'md-virtual-caret-blink 1.2s ease-in-out infinite',
  },
  '.md-virtual-caret[data-tail]::after': {
    content: '""',
    position: 'absolute',
    bottom: 0,
    height: '2px',
    width: '6px',
    borderRadius: '999px',
    background: 'inherit',
  },
  '.md-virtual-caret[data-tail="left"]::after': { right: 0 },
  '.md-virtual-caret[data-tail="right"]::after': { left: 0 },
})

interface CaretPosition {
  x: number
  y: number
  height: number
  head: number
  revealed: number | undefined
}
function shouldSnap(last: CaretPosition | undefined, next: CaretPosition, root: HTMLElement) {
  return (
    !last ||
    root.dataset.caretGlide === 'false' ||
    getIsPointerSelection() ||
    last.revealed !== next.revealed ||
    (last.head === next.head && (last.x !== next.x || last.y !== next.y)) ||
    shouldSnapCaret(next.x - last.x, next.y - last.y, next.height, last.height)
  )
}

function revealedPosition(view: Wordgard, head: number) {
  if (view.contentDOM.dataset.markMode !== 'focus') return
  const { node } = view.domAtPos(head)
  const parent = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element)
  const revealed =
    parent?.closest('[data-md-reveal]') ??
    parent?.closest('p,h1,h2,h3,h4,h5,h6')?.querySelector('[data-md-reveal]')
  if (revealed) return view.posAtDOM(revealed, 0)
}

function mountCaret(view: Wordgard) {
  const root = view.contentDOM
  const doc = root.ownerDocument
  const layer = view.scrollDOM.appendChild(doc.createElement('div'))
  layer.className = VIRTUAL_CARET_LAYER_CLASS
  const caret = layer.appendChild(doc.createElement('div'))
  caret.className = VIRTUAL_CARET_CLASS
  caret.dataset.testid = 'virtual-caret'
  caret.hidden = true
  const motion = new CaretMotion(caret)
  const controller = new AbortController()
  const { signal } = controller
  let previous: CaretPosition | undefined
  let pending = false
  function hide() {
    if (!previous) return
    previous = undefined
    motion.reset()
    caret.hidden = true
    delete root.dataset.meowdownVirtualCaret
  }
  function showNative() {
    hide()
    root.dataset.nativeCaret = ''
  }
  function draw() {
    pending = false
    if (signal.aborted) return
    if (view.compositionStarted) return showNative()
    const { state } = view
    if (!view.hasFocus || !state.selection.isCursor) return hide()
    const { head } = state.selection
    const tail = root.dataset.markMode === 'hide' ? getCaretTail(state, head) : undefined
    if (getIsTouchInput() && !tail && findNativeCaretRect(view)) return showNative()
    const rect = measureCaret(view)
    if (!rect) return hide()
    const origin = layer.getBoundingClientRect()
    const scale = doc.defaultView?.devicePixelRatio ?? 1
    const x = Math.round((rect.left - origin.left) * scale) / scale
    const y = Math.round((rect.top - origin.top) * scale) / scale
    const revealPos = revealedPosition(view, head)
    const last = previous
    previous = { x, y, head, height: rect.height, revealed: revealPos }
    const snap = shouldSnap(last, previous, root)
    paint(previous, last, snap, tail)
  }
  function paint(
    position: CaretPosition,
    last: CaretPosition | undefined,
    snap: boolean,
    tail: string | undefined,
  ) {
    const { head, x, y } = position
    if (last?.head !== head)
      for (const animation of caret.getAnimations())
        if (animation instanceof CSSAnimation) animation.currentTime = 0
    motion.move(x, y, snap, !tail)
    if (tail && !getIsTouchInput()) caret.dataset.tail = tail
    else delete caret.dataset.tail
    if (last?.height !== position.height) caret.style.height = position.height + 'px'
    if (!last) {
      delete root.dataset.nativeCaret
      caret.hidden = false
      root.dataset.meowdownVirtualCaret = ''
    }
  }
  function request() {
    if (!pending) {
      pending = true
      if (getIsPointerSelection()) view.scheduleDOMRead(draw)
      else queueMicrotask(draw)
    }
  }
  const observer = new ResizeObserver(request)
  observer.observe(root)
  observer.observe(view.scrollDOM)
  observer.observe(view.dom)
  root.addEventListener('focus', request, { signal })
  root.addEventListener('compositionend', request, { signal })
  root.addEventListener('blur', hide, { signal })
  doc.addEventListener('selectionchange', request, { signal })
  signal.addEventListener('abort', onIsTouchInputChange(request))
  request()
  return {
    request,
    destroy() {
      controller.abort()
      observer.disconnect()
      hide()
      delete root.dataset.nativeCaret
      layer.remove()
    },
  }
}
export const virtualCaret = [
  theme,
  Wordgard.Plugin.define((view) => {
    let active: ReturnType<typeof mountCaret> | undefined
    return {
      connect() {
        active ??= mountCaret(view)
      },
      update() {
        active?.request()
      },
      disconnect() {
        active?.destroy()
        active = undefined
      },
    }
  }),
]
