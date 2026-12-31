import { expect, it } from 'vitest'
import { Leaf } from 'wordgard/doc'
import { GardState } from 'wordgard/state'

import { deleteInlineUnit } from './caret.ts'
import { markdownToDoc } from './converters.ts'
import { defineInline, getInlineRuns } from './inline.ts'
import { schema } from './schema.ts'

const options = { markMode: 'hide' } as const

function setupCaret(markdown: string, anchor = 1) {
  return GardState.create({
    config: [schema, defineInline(options)],
    doc: markdownToDoc(markdown),
    selection: { anchor },
  })
}

it('moves across strong delimiters in either direction and selects them whole', () => {
  const state = setupCaret('**中文**')
  const next = state.update({ selection: { anchor: 2 } }).state
  expect(next.selection.head).toBe(3)
  expect(next.update({ selection: { anchor: 2 } }).newSelection.head).toBe(1)
  const selection = state.update({ selection: { anchor: 6, head: 2 } }).newSelection
  expect([selection.anchor, selection.head]).toEqual([7, 1])
})

it('lands outside the source unit when clicking its visible edges', () => {
  const state = setupCaret('**word**')
  expect(
    state.update({ selection: { anchor: 3 }, userEvent: 'select.pointer' }).newSelection.head,
  ).toBe(1)
  expect(
    state.update({ selection: { anchor: 7 }, userEvent: 'select.pointer' }).newSelection.head,
  ).toBe(9)
})

it('keeps the composing caret and does not rewrite composing text', () => {
  const state = setupCaret('**中文**')
  const next = state.update({
    selection: { anchor: 2 },
    userEvent: 'input.type.compose.start',
  }).state
  expect(next.selection.head).toBe(2)
  const commit = next.update({
    changes: { from: 3, insert: [Leaf.text('测试')] },
    selection: { anchor: 5 },
    userEvent: 'input.type.compose',
  })
  expect(commit.newDoc.textContent()).toBe('**测试中文**')
  expect(commit.newSelection.head).toBe(5)
})

it('unwraps a link without deleting its label', () => {
  const state = setupCaret('[测试](https://example.com)', 4)
  const spec = deleteInlineUnit(state, 'forward', options)
  if (!spec) throw new Error('Expected link removal')
  expect(state.update(spec).newDoc.textContent()).toBe('测试')
})

it('keeps adjacent wikilink units separate and deletes one atom', () => {
  const state = setupCaret('[[one]][[two]]', 8)
  expect(state.update({ selection: { anchor: 9 } }).newSelection.head).toBe(15)
  const spec = deleteInlineUnit(state, 'backward', options)
  if (!spec) throw new Error('Expected atom removal')
  expect(state.update(spec).newDoc.textContent()).toBe('[[two]]')
})

it('reparses a changed block and leaves code literal', () => {
  const state = setupCaret('hello **world*')
  const next = state.update({ changes: { from: 15, insert: [Leaf.text('*')] } }).state
  const block = next.doc.resolve(1).textblockParent
  if (!block) throw new Error('Expected paragraph')
  expect(getInlineRuns(block.node).some((run) => run.mark.name === 'mdStrong')).toBe(true)
  const code = setupCaret('```\n**world**\n```').doc.resolve(1).textblockParent
  if (!code) throw new Error('Expected code block')
  expect(getInlineRuns(code.node)).toEqual([])
})

it('preserves a search match within hidden wikilink syntax', () => {
  const state = setupCaret('[[one]]')
  const selection = state.update({
    selection: { anchor: 3, head: 6 },
    userEvent: 'select.search',
  }).newSelection
  expect([selection.anchor, selection.head]).toEqual([3, 6])
})

it('preserves a backward selection during focus updates', () => {
  const state = setupCaret('Cat').update({ selection: { anchor: 4, head: 2 } }).state
  const { selection } = state.update({}).state
  expect([selection.anchor, selection.head]).toEqual([4, 2])
})
