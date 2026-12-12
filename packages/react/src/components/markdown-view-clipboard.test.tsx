import '../testing/index.ts'

import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor } from './editor.tsx'
import { MarkdownView } from './markdown-view.tsx'
import type { EditorHandle } from './types.ts'

const root = page.locate('.ProseMirror')
const selectAll = '{ControlOrMeta>}a{/ControlOrMeta}'

async function copyAndPaste(
  source: 'editor' | 'view',
  markdown: string,
  select?: () => Promise<void>,
) {
  await writeClipboard({ 'text/plain': 'clipboard sentinel' })
  const screen = await render(
    source === 'editor' ? (
      <MarkdownEditor initialMarkdown={markdown} mode="hide" />
    ) : (
      <MarkdownView markdown={markdown} markMode="hide" />
    ),
  )
  if (select) await select()
  else {
    await root.click({ position: { x: 6, y: 6 } })
    await userEvent.keyboard(selectAll)
    if (source === 'editor') await userEvent.keyboard(selectAll)
  }
  await userEvent.copy()
  const { text, html } = await readClipboard()
  await screen.unmount()

  const ref = createRef<EditorHandle>()
  const target = await render(
    <MarkdownEditor handleRef={ref} initialMarkdown={select ? 'Prefix' : ''} />,
  )
  await root.click()
  if (select) await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}{ArrowRight}')
  await userEvent.paste()
  const pasted = ref.current?.getMarkdown()
  await target.unmount()

  return {
    text: text.replaceAll('\r\n', '\n'),
    html: new DOMParser().parseFromString(html, 'text/html').body.innerHTML,
    pasted,
  }
}

function point(text: string, offset: number, occurrence = 0) {
  const walker = document.createTreeWalker(root.element(), NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.textContent?.startsWith(text) || occurrence-- > 0) continue
    const range = document.createRange()
    range.setStart(node, offset)
    range.collapse(true)
    const rect = range.getBoundingClientRect()
    return { x: rect.left, y: rect.top + rect.height / 2 }
  }
  throw new Error(`Missing text ${text}`)
}

async function drag(start: { x: number; y: number }, end: { x: number; y: number }) {
  await mouse.move(start.x, start.y)
  await mouse.down()
  await mouse.move(end.x, end.y, { steps: 12 })
  await mouse.up()
}

describe('MarkdownView clipboard parity with MarkdownEditor', () => {
  it.each([
    'Hello world',
    'First\n\nLast',
    'First\n\n\nLast',
    'First\n\n\n\nLast',
    '- First\n-\n-\n- Last',
    '# Heading',
    'Hello **world**',
    'A [[wikilink]]',
    'A [[target|Alias]] here',
    'See [docs](https://example.com) now',
    '- Parent\n  - First\n  -\n  - Last\n- Next',
    'Before\n\n#\n\n###\n\nAfter',
    '```ts\nconst value = 1\n```',
  ])('copies and pastes %s', async (markdown) => {
    const editor = await copyAndPaste('editor', markdown)
    expect(editor.pasted).toBe(markdown + '\n')
    expect(editor.html).toContain('data-meowdown')
    expect(editor.text).not.toBe('clipboard sentinel')
    expect(await copyAndPaste('view', markdown)).toEqual(editor)
  })

  it.each([
    ['First **wonderful** Last', 0],
    ['- Parent\n  - wonderful item\n- Next', 0],
    ['wonderful\n\n# wonderful', 1],
  ] as const)(
    'copies a reverse selection into existing text from %s',
    async (markdown, occurrence) => {
      const select = () => {
        return drag(point('wonderful', 6, occurrence), point('wonderful', 1, occurrence))
      }
      const editor = await copyAndPaste('editor', markdown, select)
      expect(editor.text).toBe('onder')
      expect(editor.pasted).toContain('Prefix')
      expect(editor.pasted).toContain('onder')
      expect(await copyAndPaste('view', markdown, select)).toEqual(editor)
    },
  )

  it('copies across paragraphs without adjacent text', async () => {
    const markdown = 'First part\n\n\nLast part'
    const select = () => drag(point('First', 2), point('Last', 3))
    const editor = await copyAndPaste('editor', markdown, select)
    expect(editor.text).toBe('rst part\n\n\nLas')
    expect(await copyAndPaste('view', markdown, select)).toEqual(editor)
  })

  it('keeps native page copy across views', async () => {
    await render(
      <>
        <MarkdownView markdown="First" />
        <MarkdownView markdown="Last" />
      </>,
    )
    await root.first().click()
    await userEvent.keyboard(selectAll)
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text).toContain('First')
    expect(text).toContain('Last')
    expect(html).not.toContain('data-meowdown')
  })
})
