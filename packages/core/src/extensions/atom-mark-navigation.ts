import { Command, deleteUnit, deleteWord, moveByUnit, moveByWord } from 'wordgard/command'
import type { Plot } from 'wordgard/doc'
import { Decoration } from 'wordgard/editor'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { ATOM_SELECTED_CLASS } from '../class-names.ts'
import { guardDecorations } from '../utils/guard-extension.ts'
import type { PositionRange } from '../utils/range.ts'

import { getMarkTextblockRange } from './hidden-run.ts'
import { forEachChunk } from './inline-query.ts'
import { hasSyntaxMark } from './inline-runs.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { ATOM_SOURCE_MARK_NAMES, isMarkOfTypes } from './mark-names.ts'
import {
  getMarkRangeAfter,
  getMarkRangeAt,
  getMarkRangeBefore,
  type MarkRange,
} from './mark-range.ts'

type Direction = -1 | 1

export type MotionName = 'left' | 'right' | 'forward' | 'backward'

// Stands for one whole atom unit in projected text. A line separator is a
// segment of its own for the word segmenter.
const OBJECT = '\u{2028}'

// The word segmenter reports an emoji as not word-like.
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u

const wordSegmenter = /* @__PURE__ */ new Intl.Segmenter(undefined, { granularity: 'word' })

/**
 * The atom source unit the selection exactly spans, or undefined.
 */
export function getSelectedAtomRange(state: GardState): MarkRange | undefined {
  const { from, to, empty } = state.selection
  if (empty) return
  for (const name of ATOM_SOURCE_MARK_NAMES) {
    const range = getMarkRangeAt(state, from, name)
    if (range && range.from === from && range.to === to) return range
  }
  return
}

function getAdjacentAtomRange(
  state: GardState,
  pos: number,
  direction: Direction,
): MarkRange | undefined {
  const getUnit = direction === 1 ? getMarkRangeAfter : getMarkRangeBefore
  return getUnit(state, pos, ATOM_SOURCE_MARK_NAMES)
}

// The far edge of the atom unit next to the head, or undefined.
function findAdjacentAtomEdge(
  state: GardState,
  head: number,
  direction: Direction,
): number | undefined {
  const unit = getAdjacentAtomRange(state, head, direction)
  return unit && (direction === 1 ? unit.to : unit.from)
}

interface ProjectedText {
  readonly text: string
  /**
   * The document position before each code unit, then the textblock end.
   */
  readonly positions: readonly number[]
}

// The textblock's text with every atom unit collapsed to one OBJECT and, in
// hide mode, hidden syntax blanked so it holds no word.
function projectTextblock(state: GardState, textblock: PositionRange): ProjectedText {
  const hidesSyntax = getMarkMode(state) === 'hide'
  const positions: number[] = []
  let text = ''
  let end = textblock.from
  const addText = (to: number, isHidden: boolean): void => {
    if (to <= end) return
    text += isHidden ? ' '.repeat(to - end) : state.doc.textContent({ from: end, to })
    for (let pos = end; pos < to; pos++) positions.push(pos)
    end = to
  }
  forEachChunk(state, textblock.from, textblock.to, (from, to, marks) => {
    if (from < end) return
    addText(from, false)
    const unit = marks.some((mark) => isMarkOfTypes(mark, ATOM_SOURCE_MARK_NAMES))
      ? getAdjacentAtomRange(state, from, 1)
      : undefined
    if (unit) {
      text += OBJECT
      positions.push(from)
      end = unit.to
      return
    }
    addText(to, hidesSyntax && hasSyntaxMark(marks))
  })
  addText(textblock.to, false)
  positions.push(textblock.to)
  return { text, positions }
}

// The index in projected `text` one word from `index`. A step ends at the far
// side of the next word, and an atom unit is a word.
function findWordBoundary(text: string, index: number, direction: Direction): number {
  let boundary = direction === 1 ? text.length : 0
  for (const { segment, index: start, isWordLike } of wordSegmenter.segment(text)) {
    if (!isWordLike && segment !== OBJECT && !EMOJI_PATTERN.test(segment)) continue
    const end = start + segment.length
    if (direction === 1 && end > index) return end
    if (direction === -1 && start >= index) break
    boundary = start
  }
  return boundary
}

// Where one word step from the head lands, or undefined when no atom unit is
// in the text and the regular word motion applies.
function findWordTarget(state: GardState, direction: Direction): number | undefined {
  const { selection } = state
  const textblock = getMarkTextblockRange(state, selection.head)
  if (!textblock) return
  const { text, positions } = projectTextblock(state, textblock)
  const index = positions.indexOf(selection.head)
  if (index < 0) return
  if (index !== (direction === 1 ? text.length : 0)) {
    if (!text.includes(OBJECT)) return
    return positions[findWordBoundary(text, index, direction)]
  }

  const landing = selection.nextNormalCursor(state, direction === 1)?.head
  if (landing == null) return
  const nextTextblock = getMarkTextblockRange(state, landing)
  if (!nextTextblock) return
  const next = projectTextblock(state, nextTextblock)
  if (!text.includes(OBJECT) && !next.text.includes(OBJECT)) return
  const edge = direction === 1 ? 0 : next.text.length
  return next.positions[findWordBoundary(next.text, edge, direction)]
}

/**
 * Whether a motion goes forward (`1`) or backward (`-1`) in the document.
 */
export function getMotionDirection(state: GardState, name: MotionName): Direction {
  if (name === 'forward') return 1
  if (name === 'backward') return -1
  const textblock: Plot | undefined = state.sel.head.textblockParent?.node
  const isLTR = textblock ? state.textblockLTR(textblock) : state.textLTR
  return (name === 'right') === isLTR ? 1 : -1
}

function createSelect(anchor: number, head: number): Transaction.Spec {
  return { selection: { anchor, head }, scrollIntoView: true, userEvent: 'select' }
}

const moveOverAtom: Command.Pure<{ dir: MotionName; extend?: boolean }> = (
  { state },
  { dir, extend = false },
) => {
  const { selection } = state
  if (!(selection instanceof GardSelection.Text)) return false
  if (!extend && !selection.empty) return false
  const edge = findAdjacentAtomEdge(state, selection.head, getMotionDirection(state, dir))
  return edge == null ? false : createSelect(selection.anchor, edge)
}

const moveByWordOverAtom: Command.Pure<{ dir: 'left' | 'right'; extend?: boolean }> = (
  { state },
  { dir, extend = false },
) => {
  const { selection } = state
  if (!(selection instanceof GardSelection.Text)) return false
  const target = findWordTarget(state, getMotionDirection(state, dir))
  return target == null ? false : createSelect(extend ? selection.anchor : target, target)
}

function createDelete(
  findTarget: (state: GardState, direction: Direction) => number | undefined,
): Command.Pure<'forward' | 'backward'> {
  return ({ state }, dir) => {
    const { selection } = state
    if (state.readOnly || !selection.isCursor) return false
    const { head } = selection
    const target = findTarget(state, dir === 'forward' ? 1 : -1)
    if (target == null) return false
    // A step out of the textblock belongs to the regular block joins.
    const textblock = getMarkTextblockRange(state, head)
    if (!textblock || target < textblock.from || target > textblock.to) return false
    return {
      changes: { from: Math.min(head, target), to: Math.max(head, target) },
      scrollIntoView: true,
      userEvent: `delete.${dir}`,
    }
  }
}

const deleteAtom = /* @__PURE__ */ createDelete((state, direction) => {
  return findAdjacentAtomEdge(state, state.selection.head, direction)
})

const deleteWordOverAtom = /* @__PURE__ */ createDelete(findWordTarget)

const selectedDecoration = /* @__PURE__ */ Decoration.Range.wrapper('span', {
  attributes: { class: ATOM_SELECTED_CLASS },
  // Inside every mark wrapper, so the wrapper of the unit contains it.
  rank: 100,
  scope: 'all',
})

// Decorate each selected atom's source range with `md-atom-selected`, so its
// wrapper can ring the rendered preview/label.
function createSelectionDecorations(state: GardState): Decoration.Range.Set {
  const { selection } = state
  // A node selection already outlines the whole block; atom rings inside
  // it would read as a second, nested selection.
  if (selection.empty || selection instanceof GardSelection.Node) return Decoration.Range.none

  const units: PositionRange[] = []
  forEachChunk(state, selection.from, selection.to, (from, _to, marks) => {
    if (from < (units.at(-1)?.to ?? 0)) return
    if (!marks.some((mark) => isMarkOfTypes(mark, ATOM_SOURCE_MARK_NAMES))) return
    const unit = getAdjacentAtomRange(state, from, 1)
    if (unit) units.push(unit)
  })
  if (units.length === 0) return Decoration.Range.none
  return Decoration.Range.set(units.map(({ from, to }) => [selectedDecoration, from, to]))
}

/**
 * Make a text-backed source unit a single caret stop: arrowing onto it selects
 * the whole source, Shift-arrowing extends over it whole, Backspace/Delete
 * remove it as a unit, and word motion and word deletion count it as one word.
 */
export function defineAtomMarkNavigation(): GardState.Extension {
  return [
    GardState.prec.high([
      Command.handler(moveByUnit, moveOverAtom),
      Command.handler(moveByWord, moveByWordOverAtom),
      Command.handler(deleteUnit, deleteAtom),
      Command.handler(deleteWord, deleteWordOverAtom),
    ]),
    Decoration.Range.source.of(
      guardDecorations('decorate the selected units', createSelectionDecorations),
    ),
  ]
}
