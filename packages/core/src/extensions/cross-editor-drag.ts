import { isHTMLElement, noop } from '@ocavue/utils'
import { ChangeSet, Slice, type Node, type Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection, GardState, Transaction } from 'wordgard/state'

import { isApple } from '../utils/is-mod-event.ts'
import type { PositionRange } from '../utils/range.ts'

import { getNodeBuilders } from './builders.ts'
import { sliceRange } from './clipboard-slice.ts'
import { serializeClipboardSlice } from './clipboard.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { isNodeOfType } from './node-names.ts'

/**
 * The content that a drag in progress takes from this editor.
 */
export interface DraggedContent extends PositionRange {
  /**
   * The dragged block, or undefined when the drag carries selected text.
   */
  readonly node?: Node
}

// Wordgard drops an effect whose mapped value is `undefined`, so `null` clears.
const setDraggedContentEffect = /* @__PURE__ */ Transaction.Effect.define<DraggedContent | null>({
  name: 'meowdown-dragged-content',
})

const draggedContentField: GardState.Field<DraggedContent | undefined> =
  /* @__PURE__ */ GardState.Field.define<DraggedContent | undefined>({
    name: 'meowdown-dragged-content',
    create: noop,
    update: (value, transaction) => {
      let dragged = value
      if (dragged && transaction.docChanged) {
        const from = transaction.changes.mapPos(dragged.from, 1)
        const to = Math.max(from, transaction.changes.mapPos(dragged.to, -1))
        dragged = { ...dragged, from, to }
      }
      for (const effect of transaction.effects) {
        if (effect.is(setDraggedContentEffect)) dragged = effect.value ?? undefined
      }
      return dragged
    },
  })

/**
 * The content of this editor that is being dragged, if any.
 */
export function getDraggedContent(state: GardState): DraggedContent | undefined {
  return state.field(draggedContentField, false)
}

function clearDraggedContent(view: Wordgard): void {
  if (!getDraggedContent(view.state)) return
  view.dispatch({ effects: setDraggedContentEffect.of(null) })
}

/**
 * Start to drag the block at `position`. Call it from a `dragstart` handler of
 * an element outside the editable content, such as a block handle.
 */
export function startBlockDrag(
  view: Wordgard,
  position: number,
  dataTransfer: DataTransfer | null,
): void {
  const { state } = view
  const node = state.doc.nodeAt(position)
  if (!node) throw new Error(`[meowdown] no node at position ${position}`)
  const to = position + node.length
  if (dataTransfer) {
    const { getChunks } = sliceRange(state, position, to)
    const { html, text } = serializeClipboardSlice(
      { content: [node], openStart: 0, openEnd: 0, getChunks },
      getMarkMode(state),
    )
    dataTransfer.setData('text/html', html)
    dataTransfer.setData('text/plain', text)
    dataTransfer.effectAllowed = 'copyMove'
  }
  view.dispatch({ effects: setDraggedContentEffect.of({ from: position, to, node }) })
}

/**
 * The range to delete when the block leaves its place: the block, and every
 * ancestor that holds nothing else.
 */
function getBlockRemovalRange(doc: Plot.Doc, { from, to }: PositionRange): PositionRange {
  let range: PositionRange = { from, to }
  let parent = doc.resolve(from).parent
  while (parent.parent && parent.node.content.length === 1) {
    range = { from: parent.before, to: parent.after }
    parent = parent.parent
  }
  return range
}

function deleteDraggedContent(view: Wordgard, dragged: DraggedContent): void {
  const { doc } = view.state
  const { from, to, node } = dragged
  const effects = setDraggedContentEffect.of(null)
  if (from >= to || (node && doc.nodeAt(from) !== node)) {
    // The block changed during the drag. Keep it and let the drop degrade to a
    // copy.
    view.dispatch({ effects })
    return
  }
  const userEvent = 'delete.drop'
  if (!node) {
    view.dispatch({ changes: { from, to, fit: [] }, effects, userEvent })
    return
  }
  const range = getBlockRemovalRange(doc, dragged)
  const isWholeDoc = range.from === 0 && range.to === doc.contentLength
  const insert = isWholeDoc ? [getNodeBuilders().paragraph()] : []
  view.dispatch({ changes: { ...range, insert }, effects, userEvent })
}

/**
 * Remove the content that a finished drag moved out of `view`. `dropEffect` is
 * the value the drag source reads on `dragend`.
 *
 * @internal
 */
export function removeMovedContent(view: Wordgard, dropEffect: string | undefined): void {
  // A drop inside this view has already cleared the dragged content: the drop
  // handler moves the content itself there.
  const dragged = getDraggedContent(view.state)
  if (!dragged || !view.editable || dropEffect !== 'move') return
  deleteDraggedContent(view, dragged)
}

const dragSourcePlugin = /* @__PURE__ */ Wordgard.Plugin.define((view) => {
  let controller: AbortController | undefined
  return {
    connect: () => {
      controller = new AbortController()
      // The block handle lives outside the content, so its `dragend` never
      // reaches the view; listen on the document instead.
      view.contentDOM.ownerDocument.addEventListener(
        'dragend',
        (event) => {
          removeMovedContent(view, event.dataTransfer?.dropEffect)
          clearDraggedContent(view)
        },
        { signal: controller.signal },
      )
    },
    disconnect: () => controller?.abort(),
  }
})

// Browsers only fire `drop` on an element that cancels `dragenter` and
// `dragover`.
const acceptDrag = (_event: DragEvent, view: Wordgard): boolean => view.editable

/**
 * Dragging content out of a meowdown editor moves it when the drop target
 * accepts a move: another meowdown editor on the same page, or one in another
 * window or tab. The content leaves the source document once the drag ends.
 * Hold Alt (Ctrl on Windows and Linux) to copy instead.
 */
export function defineCrossEditorDrag(): GardState.Extension {
  return [
    draggedContentField,
    dragSourcePlugin.extension,
    Wordgard.domEventHandler('dragenter', acceptDrag),
    Wordgard.domEventHandler('dragover', acceptDrag),
    Wordgard.domEventObserver('dragstart', (_event, view) => {
      const { from, to } = view.state.selection
      if (from === to) return
      view.dispatch({ effects: setDraggedContentEffect.of({ from, to }) })
    }),
    Wordgard.domEventObserver('drop', (_event, view) => {
      // The drop handlers of this event still read the dragged content.
      queueMicrotask(() => clearDraggedContent(view))
    }),
  ]
}

export interface DropIndicatorPoint {
  readonly x: number
  readonly y: number
}

export interface DropIndicatorLine {
  readonly p1: DropIndicatorPoint
  readonly p2: DropIndicatorPoint
}

/**
 * Options for the `onShow` handler of a drop indicator.
 */
export interface ShowHandlerOptions {
  view: Wordgard

  /**
   * The document position where the content drops.
   */
  pos: number

  /**
   * The line that the drop indicator draws, in viewport coordinates.
   */
  line: DropIndicatorLine
}

/**
 * Options for the `onDrag` handler of a drop indicator.
 */
export interface DragEventHandlerOptions {
  view: Wordgard
  pos: number
  event: DragEvent
}

export interface DropIndicatorOptions {
  /**
   * Called when the drop indicator moves to a new place.
   */
  onShow?: (options: ShowHandlerOptions) => void

  /**
   * Called when the drop indicator hides.
   */
  onHide?: () => void

  /**
   * Return `false` to disallow a drop at the given position.
   */
  onDrag?: (options: DragEventHandlerOptions) => boolean | void
}

interface DropTarget {
  readonly pos: number
  readonly line: DropIndicatorLine
}

const HIDE_DELAY_MS = 30
const MAX_CANDIDATES = 8

function collectDropTargets(view: Wordgard): DropTarget[] {
  const targets: DropTarget[] = []
  view.state.doc.iterate((node, position) => {
    const dom = view.nodeDOM(position)
    if (dom && isHTMLElement(dom)) {
      const { top, bottom, left, right } = dom.getBoundingClientRect()
      targets.push(
        { pos: position, line: { p1: { x: left, y: top }, p2: { x: right, y: top } } },
        {
          pos: position + node.length,
          line: { p1: { x: left, y: bottom }, p2: { x: right, y: bottom } },
        },
      )
    }
    // Blocks cannot drop between the rows and cells of a table.
    return node.isPlot && !node.isTextblock && !isNodeOfType(node, 'table')
  })
  return targets
}

function getPointDistance(left: DropIndicatorPoint, right: DropIndicatorPoint): number {
  return Math.abs(left.x - right.x) + Math.abs(left.y - right.y)
}

function getLineDistance(point: DropIndicatorPoint, { p1, p2 }: DropIndicatorLine): number {
  return Math.min(getPointDistance(point, p1), getPointDistance(point, p2))
}

function isCopyDrag(event: DragEvent): boolean {
  return isApple ? event.altKey : event.ctrlKey
}

/**
 * Whether the drop leaves the dragged block where it is, for example a list
 * item that drops just below itself.
 */
function isDraggingToItself(view: Wordgard, position: number, event: DragEvent): boolean {
  const dragged = getDraggedContent(view.state)
  if (!dragged?.node || isCopyDrag(event)) return false
  return dragged.from <= position && position <= dragged.to
}

const dropIndicatorFacet: GardState.Facet<DropIndicatorOptions> =
  /* @__PURE__ */ GardState.Facet.define<DropIndicatorOptions>({
    name: 'meowdown-drop-indicator',
  })

function findDropTarget(view: Wordgard, event: DragEvent): DropTarget | undefined {
  if (!view.editable) return undefined
  const point = { x: event.clientX, y: event.clientY }
  const candidates = collectDropTargets(view)
    .map((target) => ({ target, distance: getLineDistance(point, target.line) }))
    .sort((left, right) => left.distance - right.distance || left.target.pos - right.target.pos)
    .slice(0, MAX_CANDIDATES)
  const handlers = view.state.facet(dropIndicatorFacet)
  const match = candidates.find(({ target }) => {
    return handlers.every(({ onDrag }) => onDrag?.({ view, pos: target.pos, event }) !== false)
  })
  if (!match || isDraggingToItself(view, match.target.pos, event)) return undefined
  return match.target
}

function isSameTarget(left: DropTarget, right: DropTarget): boolean {
  return (
    left.pos === right.pos &&
    getPointDistance(left.line.p1, right.line.p1) === 0 &&
    getPointDistance(left.line.p2, right.line.p2) === 0
  )
}

const dropIndicatorPlugin = /* @__PURE__ */ Wordgard.Plugin.define((view) => {
  let controller: AbortController | undefined
  let hideTimer: ReturnType<typeof setTimeout> | undefined
  let shownTarget: DropTarget | undefined

  const hide = () => {
    clearTimeout(hideTimer)
    if (!shownTarget) return
    shownTarget = undefined
    for (const { onHide } of view.state.facet(dropIndicatorFacet)) onHide?.()
  }

  const scheduleHide = () => {
    clearTimeout(hideTimer)
    hideTimer = setTimeout(hide, HIDE_DELAY_MS)
  }

  const handleDragOver = (event: DragEvent) => {
    clearTimeout(hideTimer)
    const target = findDropTarget(view, event)
    if (!target) {
      hide()
      return
    }
    if (shownTarget && isSameTarget(shownTarget, target)) return
    shownTarget = target
    for (const { onShow } of view.state.facet(dropIndicatorFacet)) onShow?.({ view, ...target })
  }

  return {
    connect: () => {
      controller = new AbortController()
      const { signal } = controller
      const { contentDOM } = view
      contentDOM.addEventListener('dragover', handleDragOver, { signal })
      contentDOM.addEventListener('dragleave', scheduleHide, { signal })
      contentDOM.addEventListener('drop', scheduleHide, { signal })
      contentDOM.ownerDocument.addEventListener('dragend', scheduleHide, { signal })
    },
    disconnect: () => {
      controller?.abort()
      hide()
    },
  }
})

const blockDropHandler = /* @__PURE__ */ Wordgard.dropHandler.of(
  (view, event, _position, move, slice) => {
    const { state } = view
    const dragged = getDraggedContent(state)
    const target = findDropTarget(view, event)
    // A block that drops onto itself stays where it is.
    if (!target) return dragged?.node != null

    const isMove = dragged != null && !isCopyDrag(event)
    const changes: ChangeSet.Spec[] = []
    if (isMove && dragged.node) {
      changes.push(getBlockRemovalRange(state.doc, dragged))
    } else if (move) {
      changes.push(move)
    }

    const container = state.doc.resolve(target.pos).parent
    const node = dragged?.node
    if (node && state.schema.canContain(container.type, node.type)) {
      changes.push({ from: target.pos, insert: [node] })
    } else {
      changes.push({ from: target.pos, fit: node ? Slice.of([node]) : slice })
    }

    const changeSet = ChangeSet.create(state.doc, { merge: changes })
    view.focus()
    view.dispatch({
      changes: changeSet,
      selection: GardSelection.undirectionalRange(
        changeSet.mapPos(target.pos, -1),
        changeSet.mapPos(target.pos, 1),
      ),
      userEvent: isMove ? 'move.drop' : 'input.drop',
    })
    return true
  },
)

/**
 * Drop dragged content between two blocks, and report where it lands so a UI
 * layer can draw a line there.
 */
export function defineDropIndicator(options: DropIndicatorOptions): GardState.Extension {
  return [dropIndicatorFacet.of(options), dropIndicatorPlugin.extension, blockDropHandler]
}
