import {
  defineKeymap,
  definePlugin,
  isApple,
  isNodeSelection,
  isTextSelection,
  Priority,
  union,
  withPriority,
  type MarkRange,
  type PlainExtension,
} from '@prosekit/core'
import type { ProseMirrorNode, ResolvedPos } from '@prosekit/pm/model'
import type { Command, EditorState } from '@prosekit/pm/state'
import { Plugin, PluginKey, Selection, TextSelection } from '@prosekit/pm/state'
import { Decoration, DecorationSet } from '@prosekit/pm/view'

import { ATOM_SELECTED_CLASS } from '../class-names.ts'
import { getIsComposing } from '../utils/composition.ts'
import { guardAppendTransaction, guardDecorations } from '../utils/guard-plugin.ts'
import { hasPointerSelectionTransaction } from '../utils/transaction.ts'

import { ATOM_SOURCE_MARK_NAMES, type MarkName } from './mark-names.ts'
import {
  getMarkRangeAfter,
  getMarkRangeAt,
  getMarkRangeBefore,
  getMarkRangeStrictlyAround,
} from './mark-range.ts'

const UNIT_MARK_NAMES: readonly MarkName[] = [...ATOM_SOURCE_MARK_NAMES, 'mdPack']

type Direction = -1 | 1

type Granularity = 'grapheme' | 'word'

// Stands for one whole atom unit in projected text.
const OBJECT = '\u{FFFC}'

const graphemeSegmenter = /* @__PURE__ */ new Intl.Segmenter(undefined, {
  granularity: 'grapheme',
})
const wordSegmenter = /* @__PURE__ */ new Intl.Segmenter(undefined, { granularity: 'word' })

function hasAtomMark(node: ProseMirrorNode): boolean {
  return node.marks.some((mark) => ATOM_SOURCE_MARK_NAMES.includes(mark.type.name as MarkName))
}

/**
 * The atom source unit the selection exactly spans, or undefined.
 */
export function getSelectedAtomRange(state: EditorState): MarkRange | undefined {
  const { from, to, empty } = state.selection
  if (empty) return
  for (const name of ATOM_SOURCE_MARK_NAMES) {
    const range = getMarkRangeAt(state, from, name)
    if (range && range.from === from && range.to === to) return range
  }
  return
}

// The textblock's text with every atom unit collapsed to one OBJECT, and the
// document position before each of its code units, then the textblock end.
function projectTextblock(
  state: EditorState,
  $pos: ResolvedPos,
): { text: string; positions: number[] } {
  const start = $pos.start()
  const positions: number[] = []
  let text = ''
  let unitEnd = start
  $pos.parent.forEach((node, offset) => {
    const pos = start + offset
    if (pos < unitEnd) return
    const unit = hasAtomMark(node)
      ? getMarkRangeAfter(state, pos, ATOM_SOURCE_MARK_NAMES)
      : undefined
    if (unit) {
      unitEnd = unit.to
      text += OBJECT
      positions.push(pos)
      return
    }
    text += node.textContent
    for (let i = 0; i < node.nodeSize; i++) {
      positions.push(pos + i)
    }
  })
  positions.push($pos.end())
  return { text, positions }
}

// The index in projected `text` one step from `index`, which is not at the
// edge of `text` in `direction`. A word step ends at the far side of the next
// word, and an atom unit is a word of its own.
function findBoundary(
  text: string,
  index: number,
  direction: Direction,
  granularity: Granularity,
): number {
  const segmenter = granularity === 'word' ? wordSegmenter : graphemeSegmenter
  if (direction === 1) {
    if (text[index] === OBJECT) return index + 1
    const object = text.indexOf(OBJECT, index)
    const end = object < 0 ? text.length : object
    for (const segment of segmenter.segment(text.slice(index, end))) {
      if (granularity === 'grapheme' || segment.isWordLike) {
        return index + segment.index + segment.segment.length
      }
    }
    return object < 0 ? end : object + 1
  }
  if (text[index - 1] === OBJECT) return index - 1
  const start = text.lastIndexOf(OBJECT, index - 1) + 1
  let boundary = Math.max(start - 1, 0)
  for (const segment of segmenter.segment(text.slice(start, index))) {
    if (granularity === 'grapheme' || segment.isWordLike) {
      boundary = start + segment.index
    }
  }
  return boundary
}

// The blockwise step out of `pos`'s textblock in `direction`, or undefined when
// the step is not this keymap's to take. Chromium and WebKit cannot move the
// native caret across the contenteditable=false preview at a textblock edge,
// and prosemirror-view's own blockwise handling only covers vertical arrows.
// The probes look past the atom marks to every inline unit: WebKit's native
// entry into a block skips all caret stops inside a `display: contents`
// subtree (the mdPack wrapper), so a unit touching the boundary from either
// side takes the owned step.
function findSelectionAcrossBlockBoundary(
  state: EditorState,
  $pos: ResolvedPos,
  direction: Direction,
): Selection | undefined {
  const pos = $pos.pos
  // The unit being left behind: one starting (going left) or ending (going
  // right) exactly at the caret. Chromium/WebKit cannot walk out past an
  // atom's preview; a plain unit exits natively, but owning its step too
  // keeps the walk deterministic.
  const nearUnit =
    direction === -1
      ? getMarkRangeAfter(state, pos, UNIT_MARK_NAMES)
      : getMarkRangeBefore(state, pos, UNIT_MARK_NAMES)
  // The nearest selection past the boundary: the adjacent textblock's near
  // edge, or a NodeSelection for a selectable block such as a horizontal rule
  // (the same landing prosemirror-view's moveSelectionBlock would pick).
  const boundary = direction === -1 ? $pos.before() : $pos.after()
  const target = Selection.findFrom(state.doc.resolve(boundary), direction)
  if (!target) return
  // The unit being entered: one touching the landing position from the far
  // side. WebKit skips caret stops when walking into such a block.
  const farUnit = isTextSelection(target)
    ? direction === -1
      ? getMarkRangeBefore(state, target.head, UNIT_MARK_NAMES)
      : getMarkRangeAfter(state, target.head, UNIT_MARK_NAMES)
    : undefined
  // No unit on either side of the boundary: stay out of the browser's way
  // (native handles bidi/RTL horizontal motion better than we can).
  if (nearUnit == null && farUnit == null) return
  return target
}

// Where one step from `$pos` lands, or undefined when the step is the
// browser's to take: a grapheme step that touches no atom unit, a word step in
// a textblock without one, or a step from inside a unit's source. A word step
// that crossed a block boundary to get here is taken either way.
function findMotionTarget(
  state: EditorState,
  $pos: ResolvedPos,
  direction: Direction,
  granularity: Granularity,
  crossedBoundary: boolean,
): Selection | undefined {
  const { text, positions } = projectTextblock(state, $pos)
  const index = positions.indexOf($pos.pos)
  if (index < 0) return
  if (index === (direction === 1 ? text.length : 0)) {
    const target = findSelectionAcrossBlockBoundary(state, $pos, direction)
    if (granularity === 'grapheme' || !target || !isTextSelection(target)) return target
    return findMotionTarget(state, target.$head, direction, granularity, true) ?? target
  }
  const touchesUnit =
    granularity === 'word'
      ? text.includes(OBJECT)
      : text[index] === OBJECT || text[index - 1] === OBJECT
  if (!touchesUnit && !crossedBoundary) return
  const boundary = findBoundary(text, index, direction, granularity)
  return TextSelection.create(state.doc, positions[boundary])
}

// A grapheme step onto an atom unit selects the unit whole, and the next step
// collapses it to its far edge.
function createMove(direction: Direction, granularity: Granularity): Command {
  return (state, dispatch) => {
    const selection = state.selection
    if (!isTextSelection(selection)) return false
    let target: Selection | undefined
    if (granularity === 'grapheme') {
      const selected = getSelectedAtomRange(state)
      if (selected) {
        target = TextSelection.create(state.doc, direction === 1 ? selected.to : selected.from)
      } else if (!selection.empty) {
        return false
      } else if (direction === 1) {
        const unit = getMarkRangeAfter(state, selection.head, ATOM_SOURCE_MARK_NAMES)
        target = unit && TextSelection.create(state.doc, unit.from, unit.to)
      } else {
        const unit = getMarkRangeBefore(state, selection.head, ATOM_SOURCE_MARK_NAMES)
        target = unit && TextSelection.create(state.doc, unit.to, unit.from)
      }
    }
    target ??= findMotionTarget(state, selection.$head, direction, granularity, false)
    if (!target) return false
    dispatch?.(state.tr.setSelection(target).scrollIntoView())
    return true
  }
}

// Only a textblock landing can extend a text selection.
function createExtend(direction: Direction, granularity: Granularity): Command {
  return (state, dispatch) => {
    const selection = state.selection
    if (!isTextSelection(selection)) return false
    const target = findMotionTarget(state, selection.$head, direction, granularity, false)
    if (!target || !isTextSelection(target)) return false
    dispatch?.(
      state.tr
        .setSelection(TextSelection.create(state.doc, selection.anchor, target.head))
        .scrollIntoView(),
    )
    return true
  }
}

// A selection falls through to the base `deleteSelection`, and a step out of
// the textblock to the base block joins.
function createDelete(direction: Direction, granularity: Granularity): Command {
  return (state, dispatch) => {
    const selection = state.selection
    if (!isTextSelection(selection) || !selection.empty) return false
    const target = findMotionTarget(state, selection.$head, direction, granularity, false)
    if (!target?.$head.sameParent(selection.$head)) return false
    dispatch?.(
      state.tr.delete(Math.min(selection.head, target.head), Math.max(selection.head, target.head)),
    )
    return true
  }
}

function createKeymap(): Record<string, Command> {
  const word = isApple ? 'Alt' : 'Mod'
  const keymap: Record<string, Command> = {
    ArrowRight: createMove(1, 'grapheme'),
    ArrowLeft: createMove(-1, 'grapheme'),
    'Shift-ArrowRight': createExtend(1, 'grapheme'),
    'Shift-ArrowLeft': createExtend(-1, 'grapheme'),
    Backspace: createDelete(-1, 'grapheme'),
    Delete: createDelete(1, 'grapheme'),
    [`${word}-ArrowRight`]: createMove(1, 'word'),
    [`${word}-ArrowLeft`]: createMove(-1, 'word'),
    [`${word}-Shift-ArrowRight`]: createExtend(1, 'word'),
    [`${word}-Shift-ArrowLeft`]: createExtend(-1, 'word'),
    [`${word}-Backspace`]: createDelete(-1, 'word'),
    [`${word}-Delete`]: createDelete(1, 'word'),
  }
  if (isApple) {
    keymap['Ctrl-f'] = keymap['ArrowRight']
    keymap['Ctrl-b'] = keymap['ArrowLeft']
    keymap['Ctrl-h'] = keymap['Backspace']
    keymap['Ctrl-d'] = keymap['Delete']
  }
  return keymap
}

// The edge a caret found inside `range` belongs on. Keyboard motion and
// programmatic jumps leave in the travel direction; a pointer takes the edge it
// landed nearest, the same split `getRestPosition` makes for hidden runs.
function getUnitEdge(range: MarkRange, oldPos: number, newPos: number, isPointer: boolean): number {
  if (isPointer) return newPos - range.from <= range.to - newPos ? range.from : range.to
  return newPos >= oldPos ? range.to : range.from
}

// Keep the selection out of a unit's hidden source, whatever put it there: a
// pointer, a programmatic setSelection, a position remapped by undo or paste.
// Every write from inside dissolves the unit, and the keymap commands that
// would prevent it only cover the keys they bind.
function createCaretSnapPlugin(): Plugin {
  return new Plugin({
    key: new PluginKey('atom-mark-caret-snap'),
    appendTransaction: guardAppendTransaction((transactions, oldState, newState) => {
      if (getIsComposing()) return null
      const selection = newState.selection
      if (!isTextSelection(selection)) return null
      if (!selection.empty) {
        // Only a dragged range grows to whole units. Find deliberately selects
        // text inside a unit's source so it can highlight and replace it.
        if (!hasPointerSelectionTransaction(transactions)) return null
        const from =
          getMarkRangeStrictlyAround(newState, selection.from, ATOM_SOURCE_MARK_NAMES)?.from ??
          selection.from
        const to =
          getMarkRangeStrictlyAround(newState, selection.to, ATOM_SOURCE_MARK_NAMES)?.to ??
          selection.to
        if (from === selection.from && to === selection.to) return null
        const anchor = selection.anchor === selection.from ? from : to
        const head = selection.head === selection.from ? from : to
        return newState.tr.setSelection(TextSelection.create(newState.doc, anchor, head))
      }
      const range = getMarkRangeStrictlyAround(newState, selection.head, ATOM_SOURCE_MARK_NAMES)
      if (!range) return null
      const isPointer = hasPointerSelectionTransaction(transactions)
      const head = getUnitEdge(range, oldState.selection.head, selection.head, isPointer)
      return newState.tr.setSelection(TextSelection.create(newState.doc, head))
    }),
  })
}

// Decorate each selected atom's source range with `md-atom-selected`, so its
// mark view can ring the rendered preview/label.
function createSelectionPlugin(): Plugin {
  return new Plugin({
    key: new PluginKey('atom-mark-selection'),
    props: {
      decorations: guardDecorations((state) => {
        // A node selection already outlines the whole block; atom rings inside
        // it would read as a second, nested selection.
        if (isNodeSelection(state.selection)) return
        const range = getSelectedAtomRange(state)
        if (range) {
          return DecorationSet.create(state.doc, [
            Decoration.inline(range.from, range.to, { class: ATOM_SELECTED_CLASS }),
          ])
        }

        const { from, to, empty } = state.selection
        if (empty) return null

        const decorations: Decoration[] = []
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (hasAtomMark(node)) {
            decorations.push(
              Decoration.inline(pos, pos + node.nodeSize, { class: ATOM_SELECTED_CLASS }),
            )
          }
        })
        return DecorationSet.create(state.doc, decorations)
      }),
    },
  })
}

/**
 * Make a text-backed source unit a single caret stop: arrowing onto it selects
 * the whole source, Shift-arrowing extends over it whole, arrows cross
 * textblock boundaries it touches (which the browser's native caret cannot),
 * Backspace/Delete remove it as a unit, word motion and word deletion count it
 * as one word, and a caret that lands inside the source moves back out to a
 * unit edge.
 */
export function defineAtomMarkNavigation(): PlainExtension {
  return union(
    withPriority(defineKeymap(createKeymap()), Priority.high),
    definePlugin(createCaretSnapPlugin()),
    definePlugin(createSelectionPlugin()),
  )
}
