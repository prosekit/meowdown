import '../testing/index.ts'

import { createRef } from 'react'
import { expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor, type EditorHandle } from '../index.ts'

const root = page.locate('wg-content')
it('updates search and editor attributes without losing edits', async () => {
  const ref = createRef<EditorHandle>()
  const onSearchChange = vi.fn()
  const screen = await render(
    <MarkdownEditor initialMarkdown="one one" handleRef={ref} initialSelection="end" />,
  )
  const handle = ref.current
  if (!handle) throw new Error('Missing editor')
  handle.focus()
  await userEvent.keyboard('!')
  await screen.rerender(
    <MarkdownEditor
      handleRef={ref}
      onSearchChange={onSearchChange}
      searchQuery="one"
      spellCheck={false}
      lang="fr"
    />,
  )
  await expect.element(root).toHaveAttribute('lang', 'fr')
  await expect.element(root).toHaveAttribute('spellcheck', 'false')
  expect(handle.getMarkdown()).toBe('one one!\n')
  expect(onSearchChange).toHaveBeenLastCalledWith({ active: 1, total: 2 })
  handle.findNext()
  expect(onSearchChange).toHaveBeenLastCalledWith({ active: 2, total: 2 })
  handle.findPrevious()
  expect(handle.getSelectedText()).toBe('one')
  await userEvent.keyboard('{Escape}')
  expect(handle.getSelectedText()).toBe('')
})

it('inserts inline Markdown at the current caret', async () => {
  const ref = createRef<EditorHandle>()
  await render(<MarkdownEditor initialMarkdown="one" handleRef={ref} initialSelection="end" />)
  const handle = ref.current
  if (!handle) throw new Error('Missing editor')
  handle.insertMarkdown('**two**')
  expect(handle.getMarkdown()).toBe('one**two**\n')
})

it('dismisses autocomplete when editing becomes read-only', async () => {
  const props = { onTagSearch: () => [{ tag: 'music' }] }
  const screen = await render(<MarkdownEditor {...props} />)
  await root.click()
  await userEvent.keyboard('#m')
  await expect.element(page.getByTestId('tag-menu')).toBeVisible()
  await screen.rerender(<MarkdownEditor {...props} readOnly />)
  await expect.element(page.getByTestId('tag-menu')).not.toBeInTheDocument()
})

it('preserves the YAML header when changing Markdown through the handle', async () => {
  const ref = createRef<EditorHandle>()
  await render(<MarkdownEditor handleRef={ref} frontmatter />)
  const source = '---\ntitle: Example\n---\n\nBody\n'
  ref.current?.setMarkdown(source)
  expect(ref.current?.getMarkdown()).toBe(source)
})
