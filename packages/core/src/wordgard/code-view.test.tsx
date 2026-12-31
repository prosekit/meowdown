import '../testing/locator.ts'

import { expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'

import { defineCodeBlockViews, type CodeBlockSlot } from './code-view.ts'
import { markdownToDoc, docToMarkdown } from './converters.ts'
import { schema } from './schema.ts'

function setupCodeViews() {
  let slots: CodeBlockSlot[] = []
  const extension = defineCodeBlockViews('code', (active) => {
    slots = active
  })
  const editor = Wordgard.create({
    parent: document.body,
    doc: markdownToDoc('~~~js\nfirst\n~~~\n\n~~~rust\nsecond\n~~~'),
    config: [schema, extension],
  })
  return {
    editor,
    getSlots: () => slots,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

it('keeps each toolbar attached to its own block when changing languages', async () => {
  using fixture = setupCodeViews()
  const { editor, getSlots } = fixture
  await expect.element(page.getByTestId('code-block').nth(1)).toHaveTextContent('second')
  await expect.poll(() => getSlots().map((slot) => slot.language)).toEqual(['js', 'rust'])
  getSlots()[1].setLanguage('python')
  await expect
    .element(page.locate('wg-content pre[data-language="python"]'))
    .toHaveTextContent('second')
  expect(docToMarkdown(editor.state.doc)).toBe('~~~js\nfirst\n~~~\n\n~~~python\nsecond\n~~~\n')
})
