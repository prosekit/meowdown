import '../testing/locator.ts'

import type {} from '@vitest/browser-playwright'
import { expect, it } from 'vitest'
import { cdp, page, server, userEvent } from 'vitest/browser'
import { Wordgard } from 'wordgard/editor'

import { markdownToDoc } from './converters.ts'
import { defineInline, type InlineOptions } from './inline.ts'
import { schema } from './schema.ts'

const root = page.locate('wg-content')

function setupInline(markdown: string, options: InlineOptions, anchor = 1) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineInline(options)],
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

it('skips hidden strong markers and enters text at the visible boundary', async () => {
  using fixture = setupInline('**word**', { markMode: 'hide' })
  const { editor } = fixture
  await expect.element(root.locate('strong')).toHaveTextContent('**word**')
  await userEvent.keyboard('{ArrowRight}')
  expect(editor.state.selection.head).toBe(3)
  await userEvent.keyboard('A')
  expect(editor.state.doc.textContent()).toBe('**Aword**')
  await userEvent.keyboard('{Backspace}')
  await userEvent.keyboard('{Backspace}')
  expect(editor.state.doc.textContent()).toBe('word')
})

it('reveals a focused pack and collapses it on exit', async () => {
  using fixture = setupInline('a **word** b', { markMode: 'focus' })
  const { editor } = fixture
  const markers = root.locate('[data-md-syntax]').first()
  await expect.element(markers).toHaveStyle({ display: 'none' })
  await userEvent.keyboard('{ArrowRight}{ArrowRight}')
  await expect.element(markers).not.toHaveStyle({ display: 'none' })
  expect(editor.coordsAtPos(editor.state.selection.head).height).toBeGreaterThan(0)
  await userEvent.keyboard('{ArrowLeft}')
  await expect.element(markers).toHaveStyle({ display: 'none' })
})

it('renders a resolved wikilink and skips its complete source', async () => {
  using fixture = setupInline('[[one]] x', { resolveWikilink: () => ({ display: 'First' }) })
  const { editor } = fixture
  await expect.element(root.locate('[data-md-preview]')).toHaveTextContent('First')
  await userEvent.keyboard('{ArrowRight}')
  expect(editor.state.selection.head).toBe(8)
  expect(editor.state.selection.anchor).toBe(1)
  await userEvent.keyboard('{ArrowRight}')
  expect(editor.state.selection.empty).toBe(true)
  await userEvent.keyboard('{ArrowLeft}')
  await userEvent.keyboard('x')
  expect(editor.state.doc.textContent()).toBe('x x')
})

async function composePinyin() {
  for (const text of ['n', 'ni']) {
    await cdp().send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    })
  }
}

it.skipIf(server.browser !== 'chromium')(
  'keeps the preview and composing text visible before a wikilink',
  async () => {
    using fixture = setupInline('[[Daily journal]]', {})
    const { editor } = fixture
    await composePinyin()
    await expect.element(root.locate('[data-md-preview]')).toBeVisible()
    expect(editor.state.doc.textContent()).toBe('ni[[Daily journal]]')
    expect(editor.coordsAtPos(editor.state.selection.head).height).toBeGreaterThan(0)
    await cdp().send('Input.insertText', { text: '你' })
    expect(editor.state.doc.textContent()).toBe('你[[Daily journal]]')
    expect(editor.state.selection.head).toBe(2)
  },
)

it.skipIf(server.browser !== 'chromium')(
  'commits Chinese text inside a strong marker boundary',
  async () => {
    using fixture = setupInline('**你好**', { markMode: 'hide' }, 3)
    const { editor } = fixture
    await composePinyin()
    expect(editor.state.doc.textContent()).toBe('**ni你好**')
    expect(editor.coordsAtPos(editor.state.selection.head).height).toBeGreaterThan(0)
    await cdp().send('Input.insertText', { text: '你' })
    expect(editor.state.doc.textContent()).toBe('**你你好**')
    expect(editor.state.selection.head).toBe(4)
  },
)

it('keeps one strong wrapper through repeated typing and deletion', async () => {
  using fixture = setupInline('**word**', { markMode: 'hide' }, 3)
  const { editor } = fixture
  await userEvent.keyboard('abcdefgh')
  await userEvent.keyboard('{Backspace}{Backspace}')
  await expect.element(root.locate('strong')).toHaveTextContent('**abcdefword**')
  expect(editor.state.doc.textContent()).toBe('**abcdefword**')
  await expect.element(root.locate('strong strong')).not.toBeInTheDocument()
})
