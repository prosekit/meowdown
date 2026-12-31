import '../testing/locator.ts'

import { expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'

import { docToMarkdown, markdownToDoc } from './converters.ts'
import { listEditing } from './list.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')

function setupList(markdown: string, anchor: number) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, listEditing],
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

it('folds and expands a nested list from its marker', async () => {
  using fixture = setupList('- parent\n  - child', 2)
  const { editor } = fixture
  const marker = root.getByTestId('list-marker').first()
  await expect.element(root.getByText('child')).toBeVisible()
  await userEvent.click(marker)
  await expect.element(root.getByText('child')).not.toBeVisible()
  expect(docToMarkdown(editor.state.doc)).toBe('+ parent\n  - child\n')
  await userEvent.click(marker)
  await expect.element(root.getByText('child')).toBeVisible()
})

it('toggles a task and continues it unchecked', async () => {
  using fixture = setupList('+ [ ] todo', 6)
  const { editor } = fixture
  await userEvent.click(root.getByRole('checkbox'))
  expect(docToMarkdown(editor.state.doc)).toBe('+ [x] todo\n')
  await userEvent.keyboard('{Enter}next')
  expect(docToMarkdown(editor.state.doc)).toBe('+ [x] todo\n+ [ ] next\n')
})

it('nests and lifts a task using Tab', async () => {
  using fixture = setupList('+ [ ] a\n+ [ ] b', 7)
  const { editor } = fixture
  await userEvent.keyboard('{Tab}')
  expect(docToMarkdown(editor.state.doc)).toBe('+ [ ] a\n  + [ ] b\n')
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
  expect(docToMarkdown(editor.state.doc)).toBe('+ [ ] a\n+ [ ] b\n')
})

it('turns a plus into a circle task', async () => {
  using fixture = setupList('', 1)
  const { editor } = fixture
  await userEvent.keyboard('+ todo')
  expect(docToMarkdown(editor.state.doc)).toBe('+ [ ] todo\n')
  await expect.element(root.getByRole('checkbox')).toHaveAttribute('data-shape', 'circle')
})

it('inserts a sibling below hidden descendants', async () => {
  using fixture = setupList('* parent\n  - child', 8)
  const { editor } = fixture
  await userEvent.click(root.getByTestId('list-marker').first())
  await userEvent.keyboard('{Enter}next')
  expect(docToMarkdown(editor.state.doc)).toBe('+ parent\n  - child\n* next\n')
})

it('unwraps an empty task and continues editing', async () => {
  using fixture = setupList('+ [ ] x', 3)
  const { editor } = fixture
  await userEvent.keyboard('{Backspace}{Enter}plain')
  expect(docToMarkdown(editor.state.doc)).toBe('plain\n')
})
