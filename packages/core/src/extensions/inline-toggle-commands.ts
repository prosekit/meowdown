import { returnTrue } from '@ocavue/utils'
import {
  Command,
  toggleEmphasis as toggleWordgardEmphasis,
  toggleStrong as toggleWordgardStrong,
  toggleUnderline as toggleWordgardUnderline,
} from 'wordgard/command'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { textToLeaves } from './builders.ts'
import { isInlineMarkTextblock } from './inline-mark-plugin.ts'
import type { TextEdit, ToggleSpec } from './inline-toggle.ts'
import {
  caretPlan,
  isInlineActive,
  TOGGLE_SPECS,
  toggleInlineEdits,
  trimRange,
} from './inline-toggle.ts'

/**
 * Per-textblock slice of the selection, in text-offset space.
 */
interface Segment {
  text: string
  base: number
  from: number
  to: number
  active: boolean
}

/**
 * Collect the trimmed part of every textblock in the selection. Code blocks
 * hold no inline syntax.
 */
function collectSegments(state: GardState, spec: ToggleSpec): Segment[] {
  const segments: Segment[] = []
  for (const { from, to } of state.selection.ranges) {
    state.doc.iterate(from, to, (node, pos) => {
      if (!node.isPlot) return false
      if (!node.isTextblock) return true
      if (!isInlineMarkTextblock(node)) return false
      const text = node.textContent()
      const base = pos + 1
      const [textFrom, textTo] = trimRange(
        text,
        Math.max(from - base, 0),
        Math.min(to - base, text.length),
      )
      if (textFrom < textTo) {
        segments.push({
          text,
          base,
          from: textFrom,
          to: textTo,
          active: isInlineActive(text, textFrom, textTo, spec),
        })
      }
      return false
    })
  }
  return segments
}

/**
 * Map a selection end through `edits`, which are in document order. An edit
 * either deletes or inserts. At an insertion, a positive `assoc` moves the
 * position after the new text.
 */
function mapThroughEdits(edits: readonly TextEdit[], pos: number, assoc: -1 | 1): number {
  let shift = 0
  for (const edit of edits) {
    if (edit.from > pos) break
    if (edit.to > edit.from) shift -= Math.min(edit.to, pos) - edit.from
    else if (edit.from < pos || assoc > 0) shift += edit.insert.length
  }
  return pos + shift
}

function toggleInline(spec: ToggleSpec): EditorCommand {
  return (state, dispatch) => {
    if (state.selection.empty) return toggleAtCaret(spec, state, dispatch)

    const segments = collectSegments(state, spec)
    const remove = segments.length > 0 && segments.every((segment) => segment.active)
    const edits: TextEdit[] = segments
      .filter((segment) => remove || !segment.active)
      .flatMap((segment) => {
        return toggleInlineEdits(segment.text, segment.from, segment.to, spec, remove).map(
          (edit) => ({
            from: edit.from + segment.base,
            to: edit.to + segment.base,
            insert: edit.insert,
          }),
        )
      })
    if (edits.length === 0) return false

    if (dispatch) {
      // On a position tie the insertion comes before the deletion.
      edits.sort((left, right) => left.from - right.from || left.to - right.to)
      const { selection } = state
      const { anchor, head } = selection
      dispatch({
        changes: edits.map(({ from, to, insert }) => ({ from, to, insert: textToLeaves(insert) })),
        selection:
          selection instanceof GardSelection.Text
            ? GardSelection.range(
                mapThroughEdits(edits, anchor, anchor <= head ? 1 : -1),
                mapThroughEdits(edits, head, head < anchor ? 1 : -1),
              )
            : undefined,
        scrollIntoView: true,
      })
    }
    return true
  }
}

function toggleAtCaret(
  spec: ToggleSpec,
  state: GardState,
  dispatch?: (transaction: Transaction.Spec) => void,
): boolean {
  const { head } = state.selection
  const block = state.sel.head.textblockParent
  if (!block || !isInlineMarkTextblock(block.node)) return false
  const base = block.start
  const plan = caretPlan(block.node.textContent(), head - base, spec)
  if (!plan) return false
  if (dispatch) {
    switch (plan.kind) {
      case 'unwrap':
        dispatch({
          changes: { from: base + plan.from, to: base + plan.to },
          scrollIntoView: true,
        })
        break
      case 'move':
        dispatch({ selection: GardSelection.cursor(base + plan.pos), scrollIntoView: true })
        break
      case 'insert':
        dispatch({
          changes: { from: base + plan.pos, insert: textToLeaves(spec.delim + spec.delim) },
          selection: GardSelection.cursor(base + plan.pos + spec.delim.length),
          scrollIntoView: true,
        })
        break
    }
  }
  return true
}

export const toggleEm = (): EditorCommand => toggleInline(TOGGLE_SPECS.em)
export const toggleStrong = (): EditorCommand => toggleInline(TOGGLE_SPECS.strong)
export const toggleCode = (): EditorCommand => toggleInline(TOGGLE_SPECS.code)
export const toggleDel = (): EditorCommand => toggleInline(TOGGLE_SPECS.del)
export const toggleHighlight = (): EditorCommand => toggleInline(TOGGLE_SPECS.highlight)

/**
 * The browser formatting commands, such as those of the context menu or of a
 * declined key. The Wordgard defaults need marks that this schema leaves out.
 */
function defineFormatInputHandlers(): GardState.Extension {
  const claim = (command: EditorCommand): Command => {
    const run = toWordgardCommand(command)
    return (view) => {
      run(view, null)
      return true
    }
  }
  return [
    Command.handler(toggleWordgardStrong, claim(toggleStrong())),
    Command.handler(toggleWordgardEmphasis, claim(toggleEm())),
    Command.handler(toggleWordgardUnderline, returnTrue),
  ]
}

export function defineInlineToggleKeymap(): GardState.Extension {
  return [
    defineKeymap({
      'Mod-b': toggleStrong(),
      'Mod-i': toggleEm(),
      'Mod-e': toggleCode(),
      'Mod-Shift-x': toggleDel(),
      'Mod-Shift-h': toggleHighlight(),
    }),
    defineFormatInputHandlers(),
  ]
}
