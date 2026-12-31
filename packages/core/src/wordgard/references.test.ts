import { it, expect } from 'vitest'
import { Leaf } from 'wordgard/doc'
import { GardState } from 'wordgard/state'

import { markdownToDoc } from './converters.ts'
import { defineInline } from './inline.ts'
import { getLinkUnitAt } from './interactions.ts'
import { schema } from './schema.ts'

it('refreshes a reference after editing its definition and removing it', () => {
  const state = GardState.create({
    doc: markdownToDoc('[Docs][doc]\n\n[doc]: /old'),
    config: [schema, defineInline()],
  })
  expect(getLinkUnitAt(state, 3)?.href).toBe('/old')
  const end = state.doc.length - 1
  const next = state.update({
    changes: { from: end - 3, to: end, insert: [Leaf.text('new')] },
  }).state
  expect(getLinkUnitAt(next, 3)?.href).toBe('/new')
  const removed = next.update({
    changes: { from: next.doc.content[0].length, to: next.doc.length },
  }).state
  expect(getLinkUnitAt(removed, 3)).toBeUndefined()
})

it('keeps the first matching definition when the second changes', () => {
  const state = GardState.create({
    doc: markdownToDoc('[Docs][doc]\n\n[doc]: /one\n\n[doc]: /two'),
    config: [schema, defineInline()],
  })
  const end = state.doc.length - 1
  const next = state.update({
    changes: { from: end - 3, to: end, insert: [Leaf.text('three')] },
  }).state
  expect(getLinkUnitAt(next, 3)?.href).toBe('/one')
  expect(getLinkUnitAt(state, 3)?.href).toBe('/one')
})
