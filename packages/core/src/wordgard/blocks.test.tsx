import '../testing/locator.ts'

import { expect, it, vi } from 'vitest'
import { userEvent, page } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'

import {
  defineBlocks,
  toggleHeading,
  toggleBlockquote,
  type BlockOptions,
  type ExitBoundaryHandler,
} from './blocks.ts'
import { markdownToDoc, docToMarkdown } from './converters.ts'
import { listEditing } from './list.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')

function setupBlocks(markdown: string, anchor = 1, options: BlockOptions = {}) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineBlocks(options), listEditing],
    doc: markdownToDoc(markdown),
    selection: { anchor },
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('types a heading and opens a bullet after the title', async () => {
  using fixture = setupBlocks('', 1, { bulletAfterHeading: true })
  const { editor } = fixture
  await userEvent.keyboard('## Title{Enter}first')
  expect(docToMarkdown(editor.state.doc)).toBe('## Title\n\n- first\n')
  await expect.element(root.getByRole('heading')).toHaveTextContent('Title')
})

it('toggles a heading and removes the heading at its start', async () => {
  using fixture = setupBlocks('Title')
  const { editor } = fixture
  Command.dispatch(editor, toggleHeading, 4)
  expect(docToMarkdown(editor.state.doc)).toBe('#### Title\n')
  await userEvent.keyboard('{Backspace}')
  expect(docToMarkdown(editor.state.doc)).toBe('Title\n')
})

it('types a blockquote, adds a soft break, and unwraps it', async () => {
  using fixture = setupBlocks('')
  const { editor } = fixture
  await userEvent.keyboard('> one{Shift>}{Enter}{/Shift}two')
  expect(docToMarkdown(editor.state.doc)).toBe('> one\n> two\n')
  Command.dispatch(editor, toggleBlockquote)
  expect(docToMarkdown(editor.state.doc)).toBe('one\ntwo\n')
})

it('creates a horizontal rule with a following paragraph', async () => {
  using fixture = setupBlocks('')
  const { editor } = fixture
  await userEvent.keyboard('---after')
  expect(docToMarkdown(editor.state.doc)).toBe('---\n\nafter\n')
})

it('consumes a pending line break when splitting a task', async () => {
  using fixture = setupBlocks('- [x] ab', 3)
  const { editor } = fixture
  await userEvent.keyboard('{Shift>}{Enter}{Enter}{/Shift}X')
  expect(docToMarkdown(editor.state.doc)).toBe('- [x] a\n- [ ] Xb\n')
})

it('removes an empty first paragraph without changing the following heading', async () => {
  using fixture = setupBlocks('\n# title', 1, { backspaceDeletesEmptyFirstBlock: true })
  const { editor } = fixture
  await userEvent.keyboard('{Backspace}X')
  expect(docToMarkdown(editor.state.doc)).toBe('# Xtitle\n')
})

it('reports vertical exits only when no other line is reachable', async () => {
  const onExitBoundary = vi.fn<ExitBoundaryHandler>()
  using fixture = setupBlocks('a\n\nb', 1, { onExitBoundary })
  const { editor } = fixture
  await userEvent.keyboard('{ArrowUp}{ArrowDown}{ArrowDown}')
  expect(onExitBoundary.mock.calls.map(([options]) => options.direction)).toEqual(['up', 'down'])
  expect(editor.state.selection.head).toBe(4)
})

it('replaces a newly typed bullet with a rule and a trailing paragraph', async () => {
  using fixture = setupBlocks('')
  const { editor } = fixture
  await userEvent.keyboard('- ---')
  expect(docToMarkdown(editor.state.doc)).toBe('---\n\n')
  await userEvent.keyboard('next')
  expect(docToMarkdown(editor.state.doc)).toBe('---\n\nnext\n')
})

it('splits a list around a rule and keeps both siblings', async () => {
  using fixture = setupBlocks('- a\n- x\n- b', 7)
  const { editor } = fixture
  await userEvent.keyboard('{Delete}---')
  expect(docToMarkdown(editor.state.doc)).toBe('- a\n\n---\n\n- b\n')
})

it('extends a selection from a task to the document end and collapses at the head', async () => {
  using fixture = setupBlocks('- [ ] a\n\nb', 7)
  const { editor } = fixture
  await userEvent.keyboard('{ControlOrMeta>}{ArrowUp}{/ControlOrMeta}')
  expect(editor.state.selection.head).toBe(2)
  await userEvent.keyboard('{ControlOrMeta>}{Shift>}{ArrowDown}{/Shift}{/ControlOrMeta}')
  expect(editor.state.selection.anchor).toBe(2)
  expect(editor.state.selection.head).toBe(7)
  await userEvent.keyboard('{Escape}')
  expect(editor.state.selection.isCursor).toBe(true)
  expect(editor.state.selection.head).toBe(7)
})
