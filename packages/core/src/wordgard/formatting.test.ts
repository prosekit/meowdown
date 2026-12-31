import { expect, it } from 'vitest'
import { GardSelection, GardState } from 'wordgard/state'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import { toggleInline } from './formatting.ts'
import { schema } from './schema.ts'

function setupFormatting(markdown: string, anchor: number, head = anchor) {
  return GardState.create({
    config: schema,
    doc: markdownToDoc(markdown),
    selection: GardSelection.range(anchor, head),
  })
}

it('places a caret between empty strong delimiters', () => {
  const state = setupFormatting('abc', 2)
  const spec = toggleInline({ state }, 'strong')
  if (!spec) throw new Error('Missing toggle')
  const next = state.update(spec).state
  expect(next.doc.textContent()).toBe('a****bc')
  expect(next.selection.head).toBe(4)
})

it('keeps backward selections across paragraphs when toggling emphasis', () => {
  const state = setupFormatting('abc\n\ndef', 9, 1)
  const spec = toggleInline({ state }, 'em')
  if (!spec) throw new Error('Missing toggle')
  const next = state.update(spec).state
  expect(docToMarkdown(next.doc)).toBe('*abc*\n\n*def*\n')
  expect(next.selection.anchor).toBeGreaterThan(next.selection.head)
  const remove = toggleInline({ state: next }, 'em')
  if (!remove) throw new Error('Missing removal')
  expect(state.doc.eq(next.update(remove).state.doc)).toBe(true)
})
