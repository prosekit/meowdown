import { writeClipboard } from '@meowdown/vitest/clipboard'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { history, undo, redo, undoDepth } from 'wordgard/history'
import { GardSelection } from 'wordgard/state'

import { defineClipboard } from './clipboard.ts'
import { markdownToDoc } from './converters.ts'
import { definePaste, detectLinkUrl, detectEmbedUrl, type PasteOptions } from './paste.ts'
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
describe('detectLinkUrl', () => {
  it.each([
    ['https://example.com/page?q=1', 'https://example.com/page?q=1'],
    ['x-devonthink-item://ABCD-1234', 'x-devonthink-item://ABCD-1234'],
    ['obsidian://open?vault=notes', 'obsidian://open?vault=notes'],
    ['www.example.com', 'https://www.example.com'],
    ['google.com/path', 'https://google.com/path'],
    ['someone@example.com', 'mailto:someone@example.com'],
  ])('accepts a lone URL: %s', (text, href) => {
    expect(detectLinkUrl(text)).toBe(href)
  })

  it('trims surrounding whitespace and newlines', () => {
    expect(detectLinkUrl('  https://example.com\n')).toBe('https://example.com')
  })

  it.each([
    'read https://example.com', // text + url
    'https://a.com https://b.com', // two urls
    'node.js', // not a linkable bare domain
    'plain words',
    '',
    '   ',
  ])('declines %s', (text) => {
    expect(detectLinkUrl(text)).toBeUndefined()
  })
})

describe('detectEmbedUrl', () => {
  it.each([
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    'https://youtu.be/aqz-KE-bpKQ',
    'https://www.youtube.com/shorts/aqz-KE-bpKQ',
    'https://twitter.com/jack/status/20',
    'https://x.com/jack/status/20',
  ])('accepts a lone embed URL: %s', (src) => {
    expect(detectEmbedUrl(src)).toBe(src)
  })

  it('trims surrounding whitespace and newlines', () => {
    expect(detectEmbedUrl('  https://youtu.be/aqz-KE-bpKQ\n')).toBe('https://youtu.be/aqz-KE-bpKQ')
  })

  it.each([
    'watch https://youtu.be/aqz-KE-bpKQ', // text + url
    'https://youtu.be/aqz-KE-bpKQ https://x.com/jack/status/20', // two urls
    'https://example.com/cat.png', // plain image
    'https://twitter.com/jack', // profile, not a status
    'https://example.com', // not embeddable
    '',
    '   ',
  ])('declines %s', (text) => {
    expect(detectEmbedUrl(text)).toBeUndefined()
  })
})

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

it('embeds over a selection spanning multiple paragraphs', () => {
  using fixture = setupPaste('one\n\ntwo', 1, 9)
  const { editor } = fixture
  editor.paste('', youtube)
  expect(editor.state.doc.textContent()).toBe('![](' + youtube + ')')
})

it('leaves pasted URLs in a code block literal', () => {
  using fixture = setupPaste('```\ncode\n```', 1, 5)
  const { editor } = fixture
  editor.paste('', youtube)
  expect(editor.state.doc.textContent()).toBe(youtube)
})

it('leaves ordinary text around an embed URL intact', () => {
  using fixture = setupPaste('', 1)
  const { editor } = fixture
  editor.paste('', 'see ' + youtube)
  expect(editor.state.doc.textContent()).toBe('see ' + youtube)
})

it('normalizes an implied scheme for a selected label', () => {
  using fixture = setupPaste('site', 1, 5)
  const { editor } = fixture
  editor.paste('', 'www.example.com')
  expect(editor.state.doc.textContent()).toBe('[site](https://www.example.com)')
})

it('embeds an X URL over selected text when link paste is disabled', () => {
  using fixture = setupPaste('site', 1, 5, { embedPaste: true })
  const { editor } = fixture
  editor.paste('', 'https://x.com/jack/status/20')
  expect(editor.state.doc.textContent()).toBe('![](https://x.com/jack/status/20)')
})
