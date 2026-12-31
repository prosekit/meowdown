import '../testing/locator.ts'

import { expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import {
  defineFind,
  findNext,
  findPrevious,
  findNextNoWrap,
  getSearchStatus,
  setSearchQuery,
  replaceAll,
  replaceNext,
} from './find.ts'
import { defineInline } from './inline.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')
const active = root.locate('[data-search-match="active"]')
function setupFind(markdown: string) {
  const onSearchChange = vi.fn()
  const editor = Wordgard.create({
    parent: document.body,
    doc: markdownToDoc(markdown),
    config: [schema, defineInline({ markMode: 'hide' }), defineFind({ onSearchChange })],
  })
  editor.focus()
  return {
    editor,
    onSearchChange,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('reveals the active hidden destination and wraps matches', async () => {
  using fixture = setupFind('[a](https://example.com) [b](https://example.com)')
  const { editor, onSearchChange } = fixture
  Command.dispatch(editor, setSearchQuery, 'EXAMPLE.com')
  expect(getSearchStatus(editor.state)).toEqual({ active: 1, total: 2 })
  await expect.element(active).toBeVisible()
  await expect.element(active).toHaveTextContent('example.com')
  expect(onSearchChange).toHaveBeenLastCalledWith({ active: 1, total: 2 })
  Command.dispatch(editor, findPrevious)
  expect(getSearchStatus(editor.state)).toEqual({ active: 2, total: 2 })
  expect(Command.dispatch(editor, findNextNoWrap)).toBe(false)
  Command.dispatch(editor, findNext)
  expect(getSearchStatus(editor.state)).toEqual({ active: 1, total: 2 })
  expect(Command.dispatch(editor, setSearchQuery, 'EXAMPLE.com')).toBe(false)
  expect(onSearchChange).toHaveBeenCalledTimes(3)
})

it('selects the literal alias inside a wikilink', async () => {
  using fixture = setupFind('see [[target|Shown label]] here')
  const { editor } = fixture
  Command.dispatch(editor, setSearchQuery, 'shown label')
  expect(getSearchStatus(editor.state)).toEqual({ active: 1, total: 1 })
  await expect.element(active).toBeVisible()
  await expect.element(active).toHaveTextContent('Shown label')
  const selection = editor.state.selection
  Command.dispatch(editor, setSearchQuery, '')
  expect(editor.state.selection.eq(selection)).toBe(true)
  await expect.element(active).not.toBeInTheDocument()
})

it('updates matches after editing and collapses a stale active selection', async () => {
  using fixture = setupFind('try try')
  const { editor } = fixture
  Command.dispatch(editor, setSearchQuery, 'try')
  await userEvent.keyboard('x')
  expect(getSearchStatus(editor.state)).toEqual({ active: 0, total: 1 })
  Command.dispatch(editor, findNext)
  Command.dispatch(editor, setSearchQuery, 'gone')
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.head).toBe(3)
})

it('replaces whole words and maps the next selection', () => {
  using fixture = setupFind('cat catch Cat')
  const { editor } = fixture
  Command.dispatch(editor, setSearchQuery, { search: 'cat', wholeWord: true, replace: 'horse' })
  Command.dispatch(editor, replaceNext)
  expect(getSearchStatus(editor.state)).toEqual({ active: 1, total: 1 })
  expect(docToMarkdown(editor.state.doc)).toBe('horse catch Cat\n')
  Command.dispatch(editor, replaceAll)
  expect(docToMarkdown(editor.state.doc)).toBe('horse catch horse\n')
})

it('supports regular expression capture substitutions', () => {
  using fixture = setupFind('a1 b2')
  const { editor } = fixture
  Command.dispatch(editor, setSearchQuery, {
    search: '([a-z])(\\d)',
    regexp: true,
    replace: '$2-$1',
  })
  Command.dispatch(editor, replaceAll)
  expect(docToMarkdown(editor.state.doc)).toBe('1-a 2-b\n')
})
