import { writeClipboard } from '@meowdown/vitest/clipboard'
import { expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { history, undo, redo, undoDepth } from 'wordgard/history'
import { GardSelection } from 'wordgard/state'

import { defineClipboard } from './clipboard.ts'
import { markdownToDoc } from './converters.ts'
import { definePaste, type PasteOptions } from './paste.ts'
import { schema } from './schema.ts'

const youtube = 'https://youtu.be/aqz-KE-bpKQ'
function setupPaste(
  markdown: string,
  from: number,
  to = from,
  options: PasteOptions = { linkPaste: true, embedPaste: true },
) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, history(), defineClipboard(), definePaste(options)],
    doc: markdownToDoc(markdown),
    selection: GardSelection.range(from, to),
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}
it('wraps selected text before testing embed matches and leaves the caret after the link', async () => {
  await writeClipboard({ 'text/plain': youtube })
  using fixture = setupPaste('a mid b', 2, 7)
  const { editor } = fixture
  await userEvent.paste()
  expect(editor.state.doc.textContent()).toBe('a [mid](' + youtube + ') b')
  expect(editor.state.selection.empty).toBe(true)
  expect(editor.state.selection.head).toBe(3 + ('[mid](' + youtube + ')').length)
  expect(Command.dispatch(editor, undo)).toBe(true)
  expect(editor.state.doc.textContent()).toBe('a mid b')
})

it('embeds pasted video at the caret in two undoable transactions', async () => {
  await writeClipboard({ 'text/plain': youtube })
  using fixture = setupPaste('before after', 8)
  const { editor } = fixture
  await userEvent.paste()
  expect(editor.state.doc.textContent()).toBe('before ![](' + youtube + ')after')
  expect(undoDepth(editor.state)).toBe(2)
  Command.dispatch(editor, undo)
  expect(editor.state.doc.textContent()).toBe('before ' + youtube + 'after')
  Command.dispatch(editor, undo)
  expect(editor.state.doc.textContent()).toBe('before after')
  Command.dispatch(editor, redo)
  Command.dispatch(editor, redo)
  expect(editor.state.doc.textContent()).toBe('before ![](' + youtube + ')after')
})

it('embeds an X URL over selected text when link paste is disabled', () => {
  using fixture = setupPaste('site', 1, 5, { embedPaste: true })
  const { editor } = fixture
  editor.paste('', 'https://x.com/jack/status/20')
  expect(editor.state.doc.textContent()).toBe('![](https://x.com/jack/status/20)')
})
