import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Slice } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { defineClipboard, serializeClipboardSlice } from './clipboard.ts'
import { markdownToDoc, docToMarkdown } from './converters.ts'
import { schema } from './schema.ts'

function setupClipboard(markdown = '', from = 1, to = from) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineClipboard({ markMode: 'hide' })],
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

it('writes stripped text and semantic HTML and restores Markdown on paste', async () => {
  using fixture = setupClipboard('**bold**', 1, 9)
  const { editor } = fixture
  await userEvent.copy()
  const { text, html } = await readClipboard()
  expect(text).toBe('bold')
  expect(html).toContain('<strong>bold</strong>')
  editor.focus()
  await userEvent.keyboard('{ArrowRight}')
  await userEvent.paste()
  expect(docToMarkdown(editor.state.doc)).toBe('**bold****bold**\n')
})

it('cuts a partial selection without heading markers', async () => {
  using fixture = setupClipboard('## heading', 2, 5)
  const { editor } = fixture
  await userEvent.cut()
  expect(docToMarkdown(editor.state.doc)).toBe('## hing\n')
  expect((await readClipboard()).text).toBe('ead')
})

it('preserves blank lines, soft breaks and closed headings', async () => {
  await writeClipboard({ 'text/plain': '\r\n## heading\r\n\r\n\r\na\nb\n' })
  using fixture = setupClipboard()
  const { editor } = fixture
  await userEvent.paste()
  expect(docToMarkdown(editor.state.doc)).toBe('## heading\n\n\na\nb\n')
})

it('converts foreign HTML to formatted Markdown', async () => {
  await writeClipboard({
    'text/html': '<p>Hello <strong>world</strong></p>',
    'text/plain': 'Hello world',
  })
  using fixture = setupClipboard()
  const { editor } = fixture
  await userEvent.paste()
  expect(docToMarkdown(editor.state.doc)).toBe('Hello **world**\n')
})

it('preserves nested tasks, headings, tables and fenced code in semantic HTML', () => {
  const source =
    '## Heading\n\n- [x] **top**\n  - child\n\n| A | B |\n| :-- | --: |\n| x | y |\n\n```ts\nlet x\n```\n'
  const doc = markdownToDoc(source)
  const { text, html } = serializeClipboardSlice(Slice.get(doc, 0))
  expect(text).toBe(source.trimEnd())
  expect(html).toContain('<strong>top</strong>')
  expect(html).toContain('<th align="right">')
  using fixture = setupClipboard()
  const { editor } = fixture
  editor.paste(html, text)
  expect(docToMarkdown(editor.state.doc)).toBe(source)
})

it('copies visible labels while preserving math and image source', () => {
  const doc = markdownToDoc('[[Note]] **bold** [label](https://example.org) $x$ ![cat](cat.png)')
  const result = serializeClipboardSlice(Slice.get(doc, 0), { markMode: 'hide' })
  expect(result.text).toBe('Note bold label $x$ ![cat](cat.png)')
  expect(result.html).toContain('<img src="cat.png" alt="cat">')
})

it('flattens multiple pasted paragraphs into a single cell', () => {
  using fixture = setupClipboard('| A | B |\n| --- | --- |\n| x | y |', 4)
  const { editor } = fixture
  editor.paste('', 'one\n\ntwo')
  expect(editor.state.doc.resolve(4).textblockParent?.node.textContent()).toBe('one\ntwoA')
})

it('pastes styled code editor lines as unescaped Markdown', () => {
  using fixture = setupClipboard()
  const { editor } = fixture
  editor.paste('<div style="color: red"># Title</div><div>**bold**</div>')
  expect(docToMarkdown(editor.state.doc)).toBe('# Title\n\n**bold**\n')
})

it('pastes literal code without parsing Markdown', () => {
  using fixture = setupClipboard('```\ncode\n```')
  const { editor } = fixture
  editor.paste('<strong>text</strong>', '# raw\r\n')
  expect(editor.state.doc.firstChild?.isPlot && editor.state.doc.firstChild.textContent()).toBe(
    '# raw\ncode',
  )
})
