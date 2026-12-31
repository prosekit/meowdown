import { Decoration, Wordgard } from 'wordgard/editor'
import { GardState, type Transaction } from 'wordgard/state'

import { SHOW_CLASS } from '../class-names.ts'
import { guardFieldCreate, guardFieldUpdate } from '../utils/guard-extension.ts'
import type { PositionRange } from '../utils/range.ts'

import type { InlineMark } from './inline-mark.ts'
import type { MdPackAttrs } from './inline-marks.ts'
import { getMarkRange, getMarksAfter, getMarksBefore } from './inline-query.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { isMarkOfType } from './mark-names.ts'

/**
 * Controls how markdown syntax characters are rendered and how the clipboard's
 * `text/plain` treats the inline layer (see `definePlainTextSerializer`).
 *
 * - 'hide':  syntax chars never visible; copy strips the inline syntax.
 * - 'focus': syntax chars hidden by default; revealed near cursor; copy keeps them.
 * - 'show':  syntax chars always visible (dim grey); copy keeps them.
 */
export type MarkMode = 'hide' | 'focus' | 'show'

interface RevealState {
  readonly mode: MarkMode
  readonly ranges: readonly PositionRange[]
  readonly token: symbol
  readonly decorations: Decoration.Range.Set
}

// The highest rank, so that it lands inside every mark element: the stylesheet
// reveals a syntax run with `:has(.show)`.
const showDecoration = /* @__PURE__ */ Decoration.Range.wrapper('span', {
  attributes: { class: SHOW_CLASS },
  rank: 100,
  scope: 'all',
})

const REVEAL_FEATURE = 'reveal the syntax at the selection'

function createEmptyRevealState(mode: MarkMode): RevealState {
  return { mode, ranges: [], token: Symbol('mark-reveal'), decorations: Decoration.Range.none }
}

function createRevealState(state: GardState, mode: MarkMode): RevealState {
  const ranges = mode === 'show' ? [] : getRevealedPackRanges(state, mode)
  return {
    mode,
    ranges,
    token: Symbol('mark-reveal'),
    decorations: createRevealDecorations(ranges),
  }
}

// Each revealed `mdPack` range flips hidden syntax visible via `.show`; `#tag`
// carries no pack and never reveals.
function createRevealDecorations(ranges: readonly PositionRange[]): Decoration.Range.Set {
  if (ranges.length === 0) return Decoration.Range.none
  const sorted = ranges.toSorted((left, right) => left.from - right.from || right.to - left.to)
  return Decoration.Range.set(sorted.map((range) => [showDecoration, range.from, range.to]))
}

function updateRevealState(prev: RevealState, transaction: Transaction): RevealState {
  const state = transaction.state
  const mode = getMarkMode(state)
  if (mode !== prev.mode) return createRevealState(state, mode)
  const ranges = mode === 'show' ? [] : getRevealedPackRanges(state, mode)
  if (prev.ranges.length === 0 && ranges.length === 0) return prev
  const isSameReveal =
    prev.ranges.length === ranges.length &&
    prev.ranges.every((range, i) => {
      return (
        transaction.changes.mapPos(range.from, 1) === ranges[i].from &&
        transaction.changes.mapPos(range.to, -1) === ranges[i].to
      )
    })
  if (!isSameReveal) return createRevealState(state, mode)
  if (!transaction.docChanged) return prev
  return {
    mode,
    ranges,
    token: prev.token,
    decorations: createRevealDecorations(ranges),
  }
}

const revealField: GardState.Field<RevealState> = /* @__PURE__ */ GardState.Field.define({
  name: 'meowdown-mark-reveal',
  create: guardFieldCreate(
    REVEAL_FEATURE,
    (state) => createRevealState(state, getMarkMode(state)),
    (state) => createEmptyRevealState(getMarkMode(state)),
  ),
  update: guardFieldUpdate(REVEAL_FEATURE, updateRevealState, ({ mode }) => {
    return createEmptyRevealState(mode)
  }),
  provide: (field) => Decoration.Range.source.of((state) => state.field(field).decorations),
})

/**
 * A token that changes whenever the set of revealed `mdPack` units changes.
 */
export function getRevealToken(state: GardState): symbol | undefined {
  return state.field(revealField, false)?.token
}

/**
 * The document ranges whose hidden syntax is revealed.
 */
export function getRevealedRanges(state: GardState): readonly PositionRange[] {
  return state.field(revealField, false)?.ranges ?? []
}

// The revealable pack touching `pos` from `direction`: the outermost pack
// on the neighbouring text declaring the flag `mode` honours (outer packs
// sort before inner ones in a chunk's marks, so `find` keeps nested units
// revealing as their enclosing unit). The units that opt into a hide-mode
// reveal hide content, not just syntax, and could not be edited in place
// otherwise; show mode reveals through CSS alone and declares no flag.
function findRevealablePack(
  state: GardState,
  pos: number,
  mode: 'focus' | 'hide',
  direction: -1 | 1,
): InlineMark | undefined {
  const marks = direction === -1 ? getMarksBefore(state, pos) : getMarksAfter(state, pos)
  for (const mark of marks) {
    if (isMarkOfType(mark, 'mdPack')) {
      const attrs = mark.attrs as MdPackAttrs
      if ((mode === 'focus' && attrs.revealInFocus) || (mode === 'hide' && attrs.revealInHide)) {
        return mark
      }
    }
  }
  return undefined
}

/**
 * Document ranges of the `mdPack` units whose syntax reveals around the
 * selection in `mode`. Probes both sides of the selection and dedupes equal
 * ranges so the unit containing the caret reveals once and both units meeting
 * at a shared boundary reveal together.
 */
function getRevealedPackRanges(state: GardState, mode: 'focus' | 'hide'): PositionRange[] {
  const { from, to } = state.selection
  const packBefore = findRevealablePack(state, from, mode, -1)
  const packAfter = findRevealablePack(state, to, mode, 1)

  const ranges: PositionRange[] = []
  for (const [pos, pack] of [
    [from, packBefore],
    [to, packAfter],
  ] as const) {
    if (!pack) continue
    const range = getMarkRange(state, pos, pack)
    if (!range) continue
    if (ranges.some((existing) => existing.from === range.from && existing.to === range.to)) {
      continue
    }
    ranges.push({ from: range.from, to: range.to })
  }
  return ranges
}

export function defineMarkMode(): GardState.Extension {
  return [
    revealField,
    Wordgard.contentAttributes.of((view) => ({ 'data-mark-mode': getMarkMode(view.state) })),
  ]
}
