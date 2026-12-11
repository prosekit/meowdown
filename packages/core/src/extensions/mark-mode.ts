import { definePlugin, getMarkRange } from '@prosekit/core'
import type { Mark, ResolvedPos } from '@prosekit/pm/model'
import type { EditorState } from '@prosekit/pm/state'
import { Plugin } from '@prosekit/pm/state'
import { Decoration, DecorationSet } from '@prosekit/pm/view'

import { SHOW_CLASS } from '../class-names.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'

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

function createMarkModePlugin(getMode: MarkModeGetter): Plugin {
  return new Plugin({
    props: {
      attributes: (state) => ({ 'data-mark-mode': getMode(state) }),
      decorations: guardDecorations((state) => {
        const mode = getMode(state)
        return mode === 'focus' || mode === 'hide'
          ? computeRevealDecorations(state, mode)
          : undefined
      }),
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
 * Reveal the markdown syntax of the inline units the selection touches: the
 * unit before its start and the unit after its end, which for a caret are
 * the two units meeting at it.
 *
 * Every unit carries one `mdPack` mark spanning it, so one `getMarkRange`
 * per probed pack expands it to its whole unit, and one decoration over
 * each range flips the hidden punctuation/url/source visible via the `.show`
 * CSS rule. The two probes land on the same unit when the selection sits
 * inside one (equal ranges dedupe to one decoration), and on two units at a
 * shared boundary, so the characters an edit would touch are never hidden.
 * `#tag` carries no pack and never reveals.
 */
// FIXME: please check the comment above and below. (1) the JSDOC formammt is clear not correct (you should only have 1 jsdoc comment block instead of 2 blocks); (2) could you also simplify the comment here.
/**
 * Returns the document ranges of the inline units whose syntax is currently
 * revealed around the selection in `mode`.
 */
export function getRevealedPackRanges(
  state: EditorState,
  mode: 'focus' | 'hide',
): Array<{ from: number; to: number }> {
  const { $from, $to } = state.selection
  const packBefore = findRevealablePack($from, mode, -1)
  const packAfter = findRevealablePack($to, mode, 1)

  const ranges: Array<{ from: number; to: number }> = []
  for (const [$pos, pack] of [
    [$from, packBefore],
    [$to, packAfter],
  ] as const) {
    if (!pack) continue
    const range = getMarkRange($pos, 'mdPack' satisfies MarkName, pack.attrs)
    if (!range) continue
    if (ranges.some((r) => r.from === range.from && r.to === range.to)) continue
    ranges.push({ from: range.from, to: range.to })
  }
  return ranges
}

function computeRevealDecorations(
  state: EditorState,
  mode: 'focus' | 'hide',
): DecorationSet | undefined {
  const ranges = getRevealedPackRanges(state, mode)
  if (ranges.length === 0) return

  const decorations = ranges.map((range) => {
    return Decoration.inline(range.from, range.to, { class: SHOW_CLASS })
  })
  return DecorationSet.create(state.doc, decorations)
}

export function defineMarkMode(getMode: MarkModeGetter) {
  return definePlugin(createMarkModePlugin(getMode))
}
