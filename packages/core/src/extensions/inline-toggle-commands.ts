import { Leaf, type ChangeSet } from 'wordgard/doc'
import type { Command } from 'wordgard/command'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import { defineKeymap } from '../editor.ts'
import { getPlotText, MeowdownCodeBlock } from '../schema/index.ts'

import type { TextEdit, ToggleSpec } from './inline-toggle.ts'
import {
  caretPlan,
  isInlineActive,
  TOGGLE_SPECS,
  toggleInlineEdits,
  trimRange,
} from './inline-toggle.ts'

interface Segment {
  text: string
  base: number
  from: number
  to: number
  active: boolean
}

function caretToggle(spec: ToggleSpec, state: GardState): false | Transaction.Spec {
  const resolved = state.doc.resolve(state.selection.from)
  const parent = resolved.parent
  if (!parent.node.isTextblock || parent.type === MeowdownCodeBlock) return false
  const parentOffset = resolved.pos - parent.start
  const plan = caretPlan(getPlotText(parent.node), parentOffset, spec)
  if (!plan) return false

  const base = parent.start
  if (plan.kind === 'unwrap') {
    return {
      changes: { from: base + plan.from, to: base + plan.to },
      scrollIntoView: true,
    }
  }
  if (plan.kind === 'move') {
    return {
      selection: GardSelection.cursor(base + plan.pos),
      scrollIntoView: true,
    }
  }
  return {
    changes: {
      from: base + plan.pos,
      insert: [Leaf.text(spec.delim + spec.delim)],
    },
    selection: GardSelection.cursor(base + plan.pos + spec.delim.length),
    scrollIntoView: true,
  }
}

function toggleInline(spec: ToggleSpec): Command.Pure {
  return ({ state }) => {
    if (state.selection.empty) return caretToggle(spec, state)

    const { from, to, anchor, head } = state.selection
    const segments: Segment[] = []
    state.doc.iterate(from, to, (node, pos) => {
      if (!node.isPlot) return false
      if (node.type === MeowdownCodeBlock) return false
      if (!node.isTextblock) return true
      const text = getPlotText(node)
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

    // Ascending order; on a position tie, place zero-width insertions before
    // deletions starting at the same offset so ChangeSet sections stay ordered.
    edits.sort((left, right) => left.from - right.from || left.to - right.to)
    const changes: ChangeSet.Change[] = edits.map((edit) =>
      edit.insert
        ? { from: edit.from, to: edit.to, insert: [Leaf.text(edit.insert)] }
        : { from: edit.from, to: edit.to },
    )

    return {
      changes,
      selection: (_cx, changeSet) =>
        GardSelection.range(
          changeSet.mapPos(anchor, anchor <= head ? 1 : -1),
          changeSet.mapPos(head, head < anchor ? 1 : -1),
        ),
      scrollIntoView: true,
    }
  }
}

export const toggleBold: Command.Pure = toggleInline(TOGGLE_SPECS.strong)
export const toggleItalic: Command.Pure = toggleInline(TOGGLE_SPECS.em)
export const toggleCode: Command.Pure = toggleInline(TOGGLE_SPECS.code)
export const toggleStrike: Command.Pure = toggleInline(TOGGLE_SPECS.del)
export const toggleHighlight: Command.Pure = toggleInline(TOGGLE_SPECS.highlight)

export function defineInlineToggle(): GardState.Extension {
  return defineKeymap({
    'Mod-b': (wg) => toggleBold(wg, null),
    'Mod-i': (wg) => toggleItalic(wg, null),
    'Mod-e': (wg) => toggleCode(wg, null),
    'Mod-Shift-x': (wg) => toggleStrike(wg, null),
    'Mod-Shift-h': (wg) => toggleHighlight(wg, null),
  })
}
