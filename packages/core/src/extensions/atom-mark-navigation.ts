import type { Node, Pos } from 'wordgard/doc'
import { Decoration } from 'wordgard/editor'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { ATOM_SELECTED_CLASS } from '../class-names.ts'
import {
  defineKeymap,
  isApple,
  Priority,
  union,
  withPriority,
  type KeymapHandler,
} from '../editor.ts'
import { isTextLeaf } from '../schema/index.ts'
import { getIsComposing } from '../utils/composition.ts'
import { getIsPointerSelection } from '../utils/input-modality.ts'

import type { DocHolder } from './hidden-run.ts'
import { hasSyntaxMark } from './inline-runs.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { ATOM_SOURCE_MARK_NAMES, isMarkOfTypes, type MarkName } from './mark-names.ts'
import {
  getMarkRangeAfter,
  getMarkRangeAt,
  getMarkRangeBefore,
  getMarkRangeStrictlyAround,
  type MarkRange,
} from './mark-range.ts'

const UNIT_MARK_NAMES: readonly MarkName[] = [...ATOM_SOURCE_MARK_NAMES, 'mdPack']

type Direction = -1 | 1

type Granularity = 'grapheme' | 'word'

// Stands for one whole atom unit in projected text. A line separator is a
// segment of its own for both segmenters.
const OBJECT = '\u{2028}'

const graphemeSegmenter = /* @__PURE__ */ new Intl.Segmenter(undefined, {
  granularity: 'grapheme',
})
// The word segmenter reports an emoji as not word-like.
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u

const wordSegmenter = /* @__PURE__ */ new Intl.Segmenter(undefined, { granularity: 'word' })

const atomSelectedDecoration = Decoration.Range.wrapper('span', {
  attributes: { class: ATOM_SELECTED_CLASS },
  rank: 6,
})

function hasAtomMark(node: Node): boolean {
  return node.marks.some((mark) => isMarkOfTypes(mark, ATOM_SOURCE_MARK_NAMES))
}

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

// The textblock's text with every atom unit collapsed to one OBJECT and, in
// hide mode, hidden syntax blanked so it holds no word. `positions` has the
// document position before each code unit, then the textblock end.
function projectTextblock(state: GardState, resolved: Pos): { text: string; positions: number[] } {
  const start = resolved.parent.start
  const hidesSyntax = getMarkMode(state) === 'hide'
  const positions: number[] = []
  let text = ''
  let unitEnd = start
  let pos = start

  for (const child of resolved.parent.content) {
    const childPos = pos
    pos += child.length
    if (childPos < unitEnd) continue

    const unit =
      child.isLeaf && hasAtomMark(child)
        ? getMarkRangeAfter(state, childPos, ATOM_SOURCE_MARK_NAMES)
        : undefined
    if (unit) {
      unitEnd = unit.to
      text += OBJECT
      positions.push(childPos)
      continue
    }

    if (isTextLeaf(child)) {
      text += hidesSyntax && hasSyntaxMark(child.marks) ? ' '.repeat(child.length) : child.param
      for (let i = 0; i < child.length; i++) {
        positions.push(childPos + i)
      }
    } else {
      text += '\n'
      positions.push(childPos)
    }
  }
  positions.push(resolved.parent.end)
  return { text, positions }
}

// The index in projected `text` one step from `index`. A word step ends at
// the far side of the next word, and an atom unit is a word.
function findBoundary(
  text: string,
  index: number,
  direction: Direction,
  granularity: Granularity,
): number {
  const segmenter = granularity === 'word' ? wordSegmenter : graphemeSegmenter
  let boundary = direction === 1 ? text.length : 0
  for (const { segment, index: start, isWordLike } of segmenter.segment(text)) {
    if (
      granularity === 'word' &&
      !isWordLike &&
      segment !== OBJECT &&
      !EMOJI_PATTERN.test(segment)
    ) {
      continue
    }
    const end = start + segment.length
    if (direction === 1 && end > index) return end
    if (direction === -1 && start >= index) break
    boundary = start
  }
  return boundary
}

function findSelectionAcrossBlockBoundary(
  state: GardState,
  resolved: Pos,
  direction: Direction,
): GardSelection | undefined {
  const nearUnit =
    direction === -1
      ? getMarkRangeAfter(state, resolved.pos, UNIT_MARK_NAMES)
      : getMarkRangeBefore(state, resolved.pos, UNIT_MARK_NAMES)

  const boundary = direction === -1 ? resolved.parent.before : resolved.parent.after
  let target: GardSelection | null = null

  if (direction === -1) {
    const prev = resolved.parent.previousSibling
    if (prev && prev.isLeaf && prev.type.isSelectable) {
      target = GardSelection.node(boundary - prev.length, prev)
    }
  } else {
    const next = resolved.parent.nextSibling
    if (next && next.isLeaf && next.type.isSelectable) {
      target = GardSelection.node(boundary, next)
    }
  }

  target ??= GardSelection.cursor(boundary).nextNormalCursor(state, direction === 1)
  if (!target) return

  const farUnit =
    target instanceof GardSelection.Text
      ? direction === -1
        ? getMarkRangeBefore(state, target.head, UNIT_MARK_NAMES)
        : getMarkRangeAfter(state, target.head, UNIT_MARK_NAMES)
      : undefined

  if (nearUnit == null && farUnit == null) return
  return target
}

function findMotionTarget(
  state: GardState,
  resolved: Pos,
  direction: Direction,
  granularity: Granularity,
): GardSelection | undefined {
  if (!resolved.parent.node.isTextblock) return
  const { text, positions } = projectTextblock(state, resolved)
  const index = positions.indexOf(resolved.pos)
  if (index < 0) return

  if (index === (direction === 1 ? text.length : 0)) {
    const target = findSelectionAcrossBlockBoundary(state, resolved, direction)
    if (granularity === 'grapheme' || !target || !(target instanceof GardSelection.Text)) {
      return target
    }
    const next = projectTextblock(state, state.doc.resolve(target.head))
    if (!next.text) return target
    const edge = direction === 1 ? 0 : next.text.length
    return GardSelection.cursor(
      next.positions[findBoundary(next.text, edge, direction, granularity)],
    )
  }

  const touchesUnit =
    granularity === 'word'
      ? text.includes(OBJECT)
      : text[index] === OBJECT || text[index - 1] === OBJECT
  if (!touchesUnit) return

  const boundary = findBoundary(text, index, direction, granularity)
  return GardSelection.cursor(positions[boundary])
}

function createMove(direction: Direction, granularity: Granularity): KeymapHandler {
  return ({ state }) => {
    const selection = state.selection
    if (!(selection instanceof GardSelection.Text)) return false

    let target: GardSelection | undefined
    if (granularity === 'grapheme') {
      const selected = getSelectedAtomRange(state)
      if (selected) {
        target = GardSelection.cursor(direction === 1 ? selected.to : selected.from)
      } else if (!selection.empty) {
        return false
      } else {
        const getUnit = direction === 1 ? getMarkRangeAfter : getMarkRangeBefore
        const unit = getUnit(state, selection.head, ATOM_SOURCE_MARK_NAMES)
        target = unit && GardSelection.range(selection.head, direction === 1 ? unit.to : unit.from)
      }
    }

    target ??= findMotionTarget(state, state.doc.resolve(selection.head), direction, granularity)
    if (!target) return false
    return { selection: target, scrollIntoView: true }
  }
}

function createExtend(direction: Direction, granularity: Granularity): KeymapHandler {
  return ({ state }) => {
    const selection = state.selection
    if (!(selection instanceof GardSelection.Text)) return false
    const target = findMotionTarget(
      state,
      state.doc.resolve(selection.head),
      direction,
      granularity,
    )
    if (!target || !(target instanceof GardSelection.Text)) return false
    return {
      selection: GardSelection.range(selection.anchor, target.head),
      scrollIntoView: true,
    }
  }
}

function createDelete(direction: Direction, granularity: Granularity): KeymapHandler {
  return ({ state }) => {
    const selection = state.selection
    if (!(selection instanceof GardSelection.Text) || !selection.empty) return false
    const headPos = state.doc.resolve(selection.head)
    const target = findMotionTarget(state, headPos, direction, granularity)
    if (!target) return false
    const targetPos = state.doc.resolve(target.head)
    if (targetPos.parent.start !== headPos.parent.start) return false
    return {
      changes: {
        from: Math.min(selection.head, target.head),
        to: Math.max(selection.head, target.head),
      },
    }
  }
}

function createKeymap(): Record<string, KeymapHandler> {
  const word = isApple ? 'Alt' : 'Mod'
  const keymap: Record<string, KeymapHandler> = {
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

function getUnitEdge(range: MarkRange, oldPos: number, newPos: number, isPointer: boolean): number {
  if (isPointer) return newPos - range.from <= range.to - newPos ? range.from : range.to
  return newPos >= oldPos ? range.to : range.from
}

function isPointerSelectionTransaction(tr: Transaction): boolean {
  return (
    tr.isUserEvent('select.pointer') ||
    (getIsPointerSelection() && tr.selection != null && !tr.docChanged)
  )
}

// Keep the selection out of a unit's hidden source, whatever put it there: a
// pointer, a programmatic setSelection, a position remapped by undo or paste.
const caretSnapExtender = Transaction.extender.of((tr) => {
  try {
    if (getIsComposing()) return null
    const selection = tr.newSelection
    if (!(selection instanceof GardSelection.Text)) return null

    const docHolder: DocHolder = { doc: tr.newDoc }

    if (!selection.empty) {
      if (!isPointerSelectionTransaction(tr)) return null
      const from =
        getMarkRangeStrictlyAround(docHolder, selection.from, ATOM_SOURCE_MARK_NAMES)?.from ??
        selection.from
      const to =
        getMarkRangeStrictlyAround(docHolder, selection.to, ATOM_SOURCE_MARK_NAMES)?.to ??
        selection.to
      if (from === selection.from && to === selection.to) return null
      const anchor = selection.anchor === selection.from ? from : to
      const head = selection.head === selection.from ? from : to
      return { selection: GardSelection.range(anchor, head) }
    }

    const range = getMarkRangeStrictlyAround(docHolder, selection.head, ATOM_SOURCE_MARK_NAMES)
    if (!range) return null
    const isPointer = isPointerSelectionTransaction(tr)
    const head = getUnitEdge(range, tr.startState.selection.head, selection.head, isPointer)
    return { selection: GardSelection.cursor(head) }
  } catch (error) {
    reportError(error)
    return null
  }
})

// Decorate each selected atom's source range with `md-atom-selected`, so its
// view can ring the rendered preview/label.
const selectionDecorations = Decoration.Range.source.of((state) => {
  try {
    if (state.selection instanceof GardSelection.Node) return Decoration.Range.none
    const range = getSelectedAtomRange(state)
    if (range) {
      return Decoration.Range.set([[atomSelectedDecoration, range.from, range.to]])
    }

    const { from, to, empty } = state.selection
    if (empty) return Decoration.Range.none

    const entries: [Decoration.Range, number, number][] = []
    state.doc.iterate(from, to, (node, pos) => {
      if (node.isLeaf && hasAtomMark(node)) {
        entries.push([atomSelectedDecoration, pos, pos + node.length])
      }
    })
    return entries.length > 0 ? Decoration.Range.set(entries) : Decoration.Range.none
  } catch (error) {
    reportError(error)
    return Decoration.Range.none
  }
})

/**
 * Make a text-backed source unit a single caret stop: arrowing onto it selects
 * the whole source, Shift-arrowing extends over it whole, arrows cross
 * textblock boundaries it touches, Backspace/Delete remove it as a unit, word
 * motion and word deletion count it as one word, and a caret that lands inside
 * the source moves back out to a unit edge.
 */
export function defineAtomMarkNavigation(): GardState.Extension {
  return union(
    withPriority(defineKeymap(createKeymap()), Priority.high),
    caretSnapExtender,
    selectionDecorations,
  )
}
