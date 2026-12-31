import { expect, it } from 'vitest'
import type { Command } from 'wordgard/command'
import { GardSelection, GardState } from 'wordgard/state'

import { docToMarkdown, markdownToDoc } from './converters.ts'
import {
  cycleBulletOrderedList,
  cycleCheckableList,
  dedentList,
  indentList,
  listEditing,
  rotateTask,
  splitList,
  toggleListCollapsed,
  wrapInCircleTask,
  wrapInSquareTask,
} from './list.ts'
import { schema } from './schema.ts'

function setupList(markdown: string, anchor?: number) {
  return GardState.create({
    config: [schema, listEditing],
    doc: markdownToDoc(markdown),
    selection:
      anchor == null ? (context) => GardSelection.atEnd(context) : GardSelection.cursor(anchor),
  })
}

function applyCommand(state: GardState, command: Command.Pure) {
  const spec = command({ state }, null)
  if (!spec) throw new Error('Command was unavailable')
  return state.update(spec).state
}

it('cycles a task without losing its uppercase marker', () => {
  let state = setupList('* [X] todo')
  state = applyCommand(state, cycleCheckableList)
  expect(docToMarkdown(state.doc)).toBe('+ [X] todo\n')
  state = applyCommand(state, wrapInSquareTask)
  expect(docToMarkdown(state.doc)).toBe('- [X] todo\n')
  state = applyCommand(state, wrapInCircleTask)
  expect(docToMarkdown(state.doc)).toBe('+ [X] todo\n')
})

it('cycles only the closest nested item', () => {
  let state = setupList('- parent\n  - child')
  state = applyCommand(state, cycleBulletOrderedList)
  expect(docToMarkdown(state.doc)).toBe('- parent\n  1. child\n')
  state = applyCommand(state, cycleBulletOrderedList)
  expect(docToMarkdown(state.doc)).toBe('- parent\n\n  child\n')
  state = applyCommand(state, cycleBulletOrderedList)
  expect(docToMarkdown(state.doc)).toBe('- parent\n  - child\n')
})

it('keeps a subtask and moves following siblings underneath the lifted item', () => {
  const state = setupList('+ [ ] a\n  + [ ] b\n    + [ ] c\n  + [ ] d', 6)
  expect(docToMarkdown(applyCommand(state, dedentList).doc)).toBe(
    '+ [ ] a\n+ [ ] b\n  + [ ] c\n  + [ ] d\n',
  )
})

it('rejects indenting the first item and folding leaf items or tasks', () => {
  const state = setupList('- a')
  expect(indentList({ state }, null)).toBe(false)
  expect(toggleListCollapsed({ state }, null)).toBe(false)
  expect(toggleListCollapsed({ state: setupList('- [ ] parent\n  - child', 2) }, null)).toBe(false)
})

it('splits a checked item and keeps its marker gap', () => {
  const state = setupList('+   [x] todo', 4)
  expect(docToMarkdown(applyCommand(state, splitList).doc)).toBe('+   [x] to\n+   [ ] do\n')
})

it('cycles both checkbox shapes through unchecked, checked and bullet', () => {
  for (const shape of ['square', 'circle'] as const) {
    let state = setupList('todo')
    const marker = shape === 'square' ? '-' : '+'
    for (const expected of [marker + ' [ ] todo', marker + ' [x] todo', '- todo']) {
      const spec = rotateTask({ state }, shape)
      if (!spec) throw new Error('Cannot rotate')
      state = state.update(spec).state
      expect(docToMarkdown(state.doc)).toBe(expected + '\n')
    }
  }
})
