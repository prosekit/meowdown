import '../testing/index.ts'

import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { isChromium, isSafari } from '@meowdown/vitest/helpers'
import { createRef } from 'react'
import { beforeAll, describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor } from './editor.tsx'
import { MarkdownView } from './markdown-view.tsx'
import type { EditorHandle } from './types.ts'

const root = page.locate('.ProseMirror')
const selectAll = '{ControlOrMeta>}a{/ControlOrMeta}'

async function copyAndPaste(source: 'editor' | 'view', markdown: string) {
  await writeClipboard({ 'text/plain': 'clipboard sentinel' })
  const screen = await render(
    source === 'editor' ? (
      <MarkdownEditor initialMarkdown={markdown} mode="hide" />
    ) : (
      <MarkdownView markdown={markdown} markMode="hide" />
    ),
  )
  await root.click({ position: { x: 6, y: 6 } })
  await userEvent.keyboard(selectAll)
  if (source === 'editor') await userEvent.keyboard(selectAll)
  await userEvent.copy()
  const { text, html } = await readClipboard()
  await screen.unmount()

  const ref = createRef<EditorHandle>()
  const target = await render(<MarkdownEditor handleRef={ref} />)
  await root.click()
  await userEvent.paste()
  const pasted = ref.current?.getMarkdown()
  await target.unmount()

  return {
    text: text.replaceAll('\r\n', '\n').replaceAll(/^\n+|\n+$/g, ''),
    html: new DOMParser().parseFromString(html, 'text/html').body,
    pasted,
  }
}

type Result = Awaited<ReturnType<typeof copyAndPaste>>

function elements(body: HTMLElement, tag: string) {
  return Array.from(body.getElementsByTagName(tag), (element) => element.textContent)
}

describe('MarkdownView clipboard parity with MarkdownEditor', () => {
  function compare(markdown: string, first: string, last = first) {
    let editor: Result
    let view: Result

    beforeAll(async () => {
      editor = await copyAndPaste('editor', markdown)
      view = await copyAndPaste('view', markdown)
    })

    it('copies the whole selection in both formats', () => {
      for (const result of [editor, view]) {
        for (const content of [result.text, result.html.textContent, result.pasted]) {
          expect(content).toContain(first)
          expect(content).toContain(last)
        }
      }
      expect(editor.pasted).toBe(markdown + '\n')
    })

    return {
      text: () => expect(view.text).toBe(editor.text),
      html: () => {
        return expect(view.html.textContent.trim()).toBe(editor.html.textContent.trim())
      },
      tags: (tag: string) => {
        const expected = elements(editor.html, tag)
        expect(expected.length).toBeGreaterThan(0)
        expect(elements(view.html, tag)).toEqual(expected)
      },
      paste: () => expect(view.pasted).toBe(editor.pasted),
    }
  }

  describe('plain text', () => {
    const check = compare('Hello world', 'Hello', 'world')
    it('copies the same text', check.text)
    it('copies the same HTML content', check.html)
    it('pastes the same Markdown', check.paste)
  })

  describe('paragraphs', () => {
    const check = compare('First\n\nLast', 'First', 'Last')
    // TODO: WebKit separates paragraphs with a single newline.
    const text = isSafari() ? it.fails : it
    text('copies the same paragraph separator', check.text)
    it('copies both paragraphs', () => check.tags('p'))
    it('pastes the same Markdown', check.paste)
  })

  function emptyParagraphs(markdown: string) {
    const check = compare(markdown, 'First', 'Last')
    // TODO: WebKit and Firefox collapse empty paragraphs in plain text.
    const text = isChromium() ? it : it.fails
    text('copies the same blank lines', check.text)
    it('copies the same empty paragraphs in HTML', () => check.tags('p'))
    it.fails('pastes the same blank lines', check.paste)
  }

  describe('one empty paragraph', () => emptyParagraphs('First\n\n\nLast'))
  describe('two empty paragraphs', () => emptyParagraphs('First\n\n\n\nLast'))

  describe('empty bullets', () => {
    const check = compare('- First\n-\n-\n- Last', 'First', 'Last')
    it.fails('copies the same bullet markers', check.text)
    it.fails('copies the same list items', () => check.tags('li'))
    it.fails('pastes the same list', check.paste)
  })

  describe('heading', () => {
    const check = compare('# Heading', 'Heading')
    it.fails('copies the same heading marker', check.text)
    it('copies the same heading', () => check.tags('h1'))
    it('pastes the same Markdown', check.paste)
  })

  describe('bold text', () => {
    const check = compare('Hello **world**', 'Hello', 'world')
    it.fails('copies the same visible text', check.text)
    it.fails('copies the same strong content', () => check.tags('strong'))
    it.fails('pastes the same bold text', check.paste)
  })

  describe('wikilink', () => {
    const check = compare('A [[wikilink]]', 'A', 'wikilink')
    it.fails('copies the same visible text', check.text)
    it.fails('copies the same HTML content', check.html)
    it('pastes the same wikilink', check.paste)
  })
})
