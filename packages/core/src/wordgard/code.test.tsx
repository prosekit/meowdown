import '../testing/locator.ts'

import { expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'

import { codeEditing } from './code.ts'
import { markdownToDoc, docToMarkdown } from './converters.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')

function setupCode(markdown: string, anchor = 1, head = anchor) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, codeEditing],
    doc: markdownToDoc(markdown),
    selection: { anchor, head },
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('highlights JavaScript without changing its Markdown', async () => {
  const source = '~~~js\nconst answer = 42\n~~~\n'
  using fixture = setupCode(source)
  const { editor } = fixture
  const tokens = root.locate('pre span[style*="light-dark("]')
  await expect.element(tokens.first(), { timeout: 15000 }).toBeInTheDocument()
  expect(
    tokens
      .elements()
      .map((token) => token.textContent)
      .join(''),
  ).toBe('const answer = 42')
  expect(docToMarkdown(editor.state.doc)).toBe(source)
})

it('inserts a tab and newline at the caret', async () => {
  using fixture = setupCode('~~~\nabcd\n~~~', 3)
  const { editor } = fixture
  await userEvent.keyboard('{Tab}X{Enter}Y')
  expect(editor.state.doc.textContent()).toBe('ab\tX\nYcd')
})

it('indents and dedents selected lines without changing blank lines', async () => {
  using fixture = setupCode('~~~\na\n\nb\n~~~', 1, 5)
  const { editor } = fixture
  await userEvent.keyboard('{Tab}')
  expect(editor.state.doc.textContent()).toBe('\ta\n\n\tb')
  await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
  expect(editor.state.doc.textContent()).toBe('a\n\nb')
})

it('creates and exits a tilde fence', async () => {
  using fixture = setupCode('')
  const { editor } = fixture
  await userEvent.keyboard('~~~js{Enter}hello{Shift>}{Enter}{/Shift}next')
  expect(docToMarkdown(editor.state.doc)).toBe('~~~js\nhello\n~~~\n\nnext\n')
})

it('starts a tilde block on space', async () => {
  using fixture = setupCode('')
  const { editor } = fixture
  await userEvent.keyboard('~~~ts let')
  expect(docToMarkdown(editor.state.doc)).toBe('~~~ts\nlet\n~~~\n')
})

it('starts a math block on Enter', async () => {
  using fixture = setupCode('')
  const { editor } = fixture
  await userEvent.keyboard('$${Enter}x')
  expect(docToMarkdown(editor.state.doc)).toBe('$$\nx\n$$\n')
})
