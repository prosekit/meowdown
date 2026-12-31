import '../testing/locator.ts'

import { expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { markdownToDoc, docToMarkdown } from './converters.ts'
import { defineCrossEditorDrag, moveBlock } from './drag.ts'
import { schema } from './schema.ts'

function setupDrag(markdown: string, anchor: number, head = anchor) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineCrossEditorDrag()],
    doc: markdownToDoc(markdown),
    selection: GardSelection.range(anchor, head),
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('moves a checked task with all its children and preserves the caret', async () => {
  using fixture = setupDrag('+ [x] a\n  - child\n+ [ ] b', 3)
  const { editor } = fixture
  await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}')
  expect(docToMarkdown(editor.state.doc)).toBe('+ [ ] b\n+ [x] a\n  - child\n')
  expect(editor.state.selection.head).toBe(8)
  await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}')
  expect(editor.state.selection.head).toBe(3)
})

it('moves the enclosing quote above a heading', async () => {
  using fixture = setupDrag('# A\n\n> B', 5)
  const { editor } = fixture
  await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}')
  expect(docToMarkdown(editor.state.doc)).toBe('> B\n\n# A\n')
})

it('rejects a move across a selection spanning multiple blocks', () => {
  using fixture = setupDrag('a\n\nb\n\nc', 1, 4)
  const { editor } = fixture
  expect(moveBlock(editor, 1)).toBe(false)
})

it('keeps the table in place when editing one cell', () => {
  using fixture = setupDrag('| A | B |\n| --- | --- |\n| x | y |\n\nlast', 4)
  const { editor } = fixture
  expect(moveBlock(editor, 1)).toBe(false)
})
