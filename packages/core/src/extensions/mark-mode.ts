import {
  definePlugin,
  getMarkRange,
  Priority,
  union,
  withPriority,
  type PlainExtension,
} from '@prosekit/core'
import type { Mark, ResolvedPos } from '@prosekit/pm/model'
import type { EditorState, Transaction } from '@prosekit/pm/state'
import { Plugin, PluginKey } from '@prosekit/pm/state'
import { Decoration, DecorationSet } from '@prosekit/pm/view'

import { SHOW_CLASS } from '../class-names.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'
import type { PositionRange } from '../utils/range.ts'

import type { MdPackAttrs } from './inline-marks.ts'
import { isMarkOfType, type MarkName } from './mark-names.ts'

/**
 * Controls how markdown syntax characters are rendered and how the clipboard's
 * `text/plain` treats the inline layer (see `definePlainTextSerializer`).
 *
 * - 'hide':  syntax chars never visible; copy strips the inline syntax.
 * - 'focus': syntax chars hidden by default; revealed near cursor; copy keeps them.
 * - 'show':  syntax chars always visible (dim grey); copy keeps them.
 */
export type MarkMode = 'hide' | 'focus' | 'show'

type MarkModeGetter = (state: EditorState) => MarkMode

interface RevealState {
  readonly mode: MarkMode
  readonly ranges: readonly PositionRange[]
  readonly token: symbol
}

const revealKey = new PluginKey<RevealState>('meowdown-mark-reveal')

/**
 * A token that changes whenever the set of revealed `mdPack` units changes.
 */
export function getRevealToken(state: EditorState): symbol | undefined {
  return revealKey.getState(state)?.token
}

function createMarkModePlugin(getMode: MarkModeGetter): Plugin {
  return new Plugin({
    props: {
      attributes: (state) => ({ 'data-mark-mode': getMode(state) }),
      decorations: guardDecorations(computeRevealDecorations),
    },
  })
}

function createRevealState(state: EditorState, mode: MarkMode): RevealState {
  return {
    mode,
    ranges: mode === 'show' ? [] : getRevealedPackRanges(state, mode),
    token: Symbol('mark-reveal'),
  }
}

function createRevealPlugin(getMode: MarkModeGetter): Plugin<RevealState> {
  return new Plugin<RevealState>({
    key: revealKey,
    state: {
      init: (_config, state) => createRevealState(state, getMode(state)),
      apply: (tr: Transaction, prev, oldState, newState) => {
        const mode = getMode(newState)
        if (mode !== prev.mode) return createRevealState(newState, mode)
        if (!tr.docChanged && oldState.selection.eq(newState.selection)) return prev
        const ranges = mode === 'show' ? [] : getRevealedPackRanges(newState, mode)
        if (prev.ranges.length === 0 && ranges.length === 0) return prev
        const isSameReveal =
          prev.ranges.length === ranges.length &&
          prev.ranges.every((range, i) => {
            return (
              tr.mapping.map(range.from, 1) === ranges[i].from &&
              tr.mapping.map(range.to, -1) === ranges[i].to
            )
          })
        if (!isSameReveal) return createRevealState(newState, mode)
        return { mode, ranges, token: prev.token }
      },
    },
  })
}

// The revealable pack touching `$pos` from `direction`: the outermost pack
// on the neighbouring node declaring the flag `mode` honours (outer packs
// sort before inner ones in a node's marks, so `find` keeps nested units
// revealing as their enclosing unit). The units that opt into a hide-mode
// reveal hide content, not just syntax, and could not be edited in place
// otherwise; show mode reveals through CSS alone and declares no flag.
function findRevealablePack(
  $pos: ResolvedPos,
  mode: 'focus' | 'hide',
  direction: -1 | 1,
): Mark | undefined {
  const { parent } = $pos
  if (!parent.isTextblock || parent.type.spec.code) return

  const node = direction === -1 ? $pos.nodeBefore : $pos.nodeAfter
  for (const mark of node?.marks ?? []) {
    if (isMarkOfType(mark, 'mdPack')) {
      const attrs = mark.attrs as MdPackAttrs
      if ((mode === 'focus' && attrs.revealInFocus) || (mode === 'hide' && attrs.revealInHide)) {
        return mark
      }
    }
  }
}

/**
 * Document ranges of the `mdPack` units whose syntax reveals around the
 * selection in `mode`. Probes both sides of the selection and dedupes equal
 * ranges so the unit containing the caret reveals once and both units meeting
 * at a shared boundary reveal together.
 */
function getRevealedPackRanges(state: EditorState, mode: 'focus' | 'hide'): PositionRange[] {
  const { $from, $to } = state.selection
  const packBefore = findRevealablePack($from, mode, -1)
  const packAfter = findRevealablePack($to, mode, 1)

  const ranges: PositionRange[] = []
  for (const [$pos, pack] of [
    [$from, packBefore],
    [$to, packAfter],
  ] as const) {
    if (!pack) continue
    const range = getMarkRange($pos, 'mdPack' satisfies MarkName, pack.attrs)
    if (!range) continue
    if (ranges.some((existing) => existing.from === range.from && existing.to === range.to)) {
      continue
    }
    ranges.push({ from: range.from, to: range.to })
  }
  return ranges
}

// Each revealed `mdPack` range flips hidden syntax visible via `.show`; `#tag`
// carries no pack and never reveals.
function computeRevealDecorations(state: EditorState): DecorationSet | undefined {
  const ranges = revealKey.getState(state)?.ranges
  if (ranges == null || ranges.length === 0) return

  const decorations = ranges.map((range) => {
    return Decoration.inline(range.from, range.to, { class: SHOW_CLASS })
  })
  return DecorationSet.create(state.doc, decorations)
}

export function defineMarkMode(getMode: MarkModeGetter): PlainExtension {
  return union(
    definePlugin(createMarkModePlugin(getMode)),
    // Run after `defineEditorConfig` so `getMode(newState)` is populated in `init` and `apply`.
    withPriority(definePlugin(createRevealPlugin(getMode)), Priority.lowest),
  )
}
