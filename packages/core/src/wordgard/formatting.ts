import { Command, selectedTextblocks } from 'wordgard/command'
import { Leaf } from 'wordgard/doc'
import { KeyBinding } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'
import { CodeBlock } from 'wordgard/types'

import {
  caretPlan,
  isInlineActive,
  TOGGLE_SPECS,
  toggleInlineEdits,
  trimRange,
  type ToggleName,
} from '../extensions/inline-toggle.ts'

export const toggleInline: Command.Pure<ToggleName> = ({ state }, name) => {
  if (state.readOnly) return false
  const spec = TOGGLE_SPECS[name]
  const { from, to, anchor, head } = state.selection
  const blocks = selectedTextblocks(state).filter((block) => block.type !== CodeBlock.type)
  if (from === to) {
    const block = blocks[0]
    if (!block) return false
    const plan = caretPlan(block.node.textContent(), from - block.start, spec)
    if (!plan) return false
    if (plan.kind === 'unwrap')
      return {
        changes: { from: block.start + plan.from, to: block.start + plan.to },
        scrollIntoView: true,
      }
    const pos = block.start + plan.pos
    if (plan.kind === 'move') return { selection: GardSelection.cursor(pos), scrollIntoView: true }
    return {
      changes: { from: pos, insert: [Leaf.text(spec.delim.repeat(2))] },
      selection: GardSelection.cursor(pos + spec.delim.length),
      scrollIntoView: true,
    }
  }
  const segments = blocks.flatMap((block) => {
    const text = block.node.textContent()
    const base = block.start
    const [start, end] = trimRange(text, Math.max(0, from - base), Math.min(text.length, to - base))
    return start < end
      ? { text, base, start, end, active: isInlineActive(text, start, end, spec) }
      : []
  })
  const remove = segments.every((segment) => segment.active)
  const changes = segments
    .filter((segment) => remove || !segment.active)
    .flatMap(({ text, base, start, end }) => {
      return toggleInlineEdits(text, start, end, spec, remove).map((edit) => ({
        from: base + edit.from,
        to: base + edit.to,
        insert: edit.insert ? [Leaf.text(edit.insert)] : [],
      }))
    })
    .sort((left, right) => left.from - right.from || left.to - right.to)
  if (changes.length === 0) return false
  return {
    changes,
    selection: (_context, mapping) => {
      return GardSelection.range(
        mapping.mapPos(anchor, anchor < head ? 1 : -1),
        mapping.mapPos(head, head < anchor ? 1 : -1),
      )
    },
    scrollIntoView: true,
  }
}

const shortcuts: Record<ToggleName, string> = {
  em: 'Mod-i',
  strong: 'Mod-b',
  code: 'Mod-e',
  del: 'Mod-Shift-x',
  highlight: 'Mod-Shift-h',
}

export const formattingKeys = (Object.keys(shortcuts) as ToggleName[]).map((name) => {
  return KeyBinding.of({ key: shortcuts[name], run: Command.bind(toggleInline, name) })
})
