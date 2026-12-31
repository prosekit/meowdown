import type { Pos } from 'wordgard/doc'
import { Decoration, Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

import { SHOW_CLASS } from '../class-names.ts'
import { Priority, union, withPriority } from '../editor.ts'
import { isTextLeaf, MdPack, MeowdownCodeBlock, type MdPackAttrs } from '../schema/index.ts'
import type { PositionRange } from '../utils/range.ts'

import { packAttrsEqual } from './inline-marks.ts'

/**
 * Controls how markdown syntax characters are rendered and how the clipboard's
 * `text/plain` treats the inline layer (see `definePlainTextSerializer`).
 *
 * - 'hide':  syntax chars never visible; copy strips the inline syntax.
 * - 'focus': syntax chars hidden by default; revealed near cursor; copy keeps them.
 * - 'show':  syntax chars always visible (dim grey); copy keeps them.
 */
export type MarkMode = 'hide' | 'focus' | 'show'

type MarkModeGetter = (state: GardState) => MarkMode

interface RevealState {
  readonly mode: MarkMode
  readonly ranges: readonly PositionRange[]
  readonly token: symbol
}

const showDecoration = Decoration.Range.wrapper('span', {
  attributes: { class: SHOW_CLASS },
  rank: 95,
})

let activeRevealField: GardState.Field<RevealState> | undefined

/**
 * A token that changes whenever the set of revealed `mdPack` units changes.
 */
export function getRevealToken(state: GardState): symbol | undefined {
  return activeRevealField ? state.field(activeRevealField, false)?.token : undefined
}

function getPackAttrRange(resolved: Pos, attr: MdPackAttrs): PositionRange | undefined {
  const children = resolved.parent.content
  let cursor = resolved.parent.start

  const probeAfter = resolved.nodeAfter
  const probeBefore = resolved.nodeBefore
  const hasAttr = (node: typeof probeAfter): boolean => {
    if (!node || !isTextLeaf(node)) return false
    const pack = MdPack.isInSet(node.marks)
    return pack != null && pack.value.some((entry) => packAttrsEqual(entry, attr))
  }

  let probePos: number
  if (hasAttr(probeAfter)) {
    probePos = resolved.pos
  } else if (hasAttr(probeBefore)) {
    probePos = resolved.pos - 1
  } else {
    return
  }

  let matchIndex = -1
  let matchStart = cursor
  let matchEnd = cursor
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    const next = cursor + child.length
    if (cursor <= probePos && probePos < next) {
      matchIndex = i
      matchStart = cursor
      matchEnd = next
      break
    }
    cursor = next
  }
  if (matchIndex < 0) return

  let from = matchStart
  for (let i = matchIndex - 1; i >= 0; i--) {
    const child = children[i]
    if (!hasAttr(child)) break
    from -= child.length
  }

  let to = matchEnd
  for (let i = matchIndex + 1; i < children.length; i++) {
    const child = children[i]
    if (!hasAttr(child)) break
    to += child.length
  }

  return { from, to }
}

// Find the outermost revealable pack range touching `resolved` from `direction`.
// Because `MdPack` is set-valued and sorted alphabetically, expand every
// revealable entry in `pack.value` and keep the largest (outermost) range.
function findOutermostRevealablePackRange(
  resolved: Pos,
  mode: 'focus' | 'hide',
  direction: -1 | 1,
): PositionRange | undefined {
  const parent = resolved.parent
  if (!parent.node.isTextblock || parent.type === MeowdownCodeBlock) return

  const node = direction === -1 ? resolved.nodeBefore : resolved.nodeAfter
  if (!node || !isTextLeaf(node)) return

  const pack = MdPack.isInSet(node.marks)
  if (!pack) return

  let outermost: PositionRange | undefined
  for (const attr of pack.value) {
    const matches =
      (mode === 'focus' && attr.revealInFocus === true) ||
      (mode === 'hide' && attr.revealInHide === true)
    if (!matches) continue
    const range = getPackAttrRange(resolved, attr)
    if (range && (outermost == null || range.to - range.from > outermost.to - outermost.from)) {
      outermost = range
    }
  }
  return outermost
}

/**
 * Document ranges of the `mdPack` units whose syntax reveals around the
 * selection in `mode`. Probes both sides of the selection and dedupes equal
 * ranges so the unit containing the caret reveals once and both units meeting
 * at a shared boundary reveal together.
 */
function getRevealedPackRanges(state: GardState, mode: 'focus' | 'hide'): PositionRange[] {
  const fromPos = state.doc.resolve(state.selection.from)
  const toPos = state.doc.resolve(state.selection.to)
  const rangeBefore = findOutermostRevealablePackRange(fromPos, mode, -1)
  const rangeAfter = findOutermostRevealablePackRange(toPos, mode, 1)

  const ranges: PositionRange[] = []
  for (const range of [rangeBefore, rangeAfter]) {
    if (!range) continue
    if (ranges.some((existing) => existing.from === range.from && existing.to === range.to)) {
      continue
    }
    ranges.push(range)
  }
  ranges.sort((a, b) => a.from - b.from || a.to - b.to)
  return ranges
}

function createRevealState(state: GardState, mode: MarkMode): RevealState {
  return {
    mode,
    ranges: mode === 'show' ? [] : getRevealedPackRanges(state, mode),
    token: Symbol('mark-reveal'),
  }
}

export function defineMarkMode(getMode: MarkModeGetter): GardState.Extension {
  const revealField = GardState.Field.define<RevealState>({
    name: 'meowdown-mark-reveal',
    create: (state) => createRevealState(state, getMode(state)),
    update: (prev, tr) => {
      const nextState = tr.state
      const mode = getMode(nextState)
      if (mode !== prev.mode) return createRevealState(nextState, mode)
      if (!tr.docChanged && tr.startState.selection.eq(nextState.selection)) return prev
      const ranges = mode === 'show' ? [] : getRevealedPackRanges(nextState, mode)
      if (prev.ranges.length === 0 && ranges.length === 0) return prev
      const isSameReveal =
        prev.ranges.length === ranges.length &&
        prev.ranges.every((range, i) => {
          return (
            tr.changes.mapPos(range.from, 1) === ranges[i].from &&
            tr.changes.mapPos(range.to, -1) === ranges[i].to
          )
        })
      if (!isSameReveal) return createRevealState(nextState, mode)
      return { mode, ranges, token: prev.token }
    },
  })

  activeRevealField = revealField

  const contentAttrs = Wordgard.contentAttributes.of((wg) => {
    const mode = getMode(wg.state)
    return {
      'data-mark-mode': mode,
      class: `meowdown-mark-mode-${mode}`,
    }
  })

  const decorations = Decoration.Range.source.of((state) => {
    try {
      const ranges = state.field(revealField, false)?.ranges
      if (ranges == null || ranges.length === 0) return Decoration.Range.none
      return Decoration.Range.set((add) => {
        for (const range of ranges) {
          if (range.from < range.to) {
            add(showDecoration, range.from, range.to)
          }
        }
      })
    } catch (error) {
      reportError(error)
      return Decoration.Range.none
    }
  })

  return union(
    contentAttrs,
    decorations,
    // Run after `defineEditorConfig` so `getMode` sees updated config.
    withPriority(revealField, Priority.lowest),
  )
}
