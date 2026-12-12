import '../testing/index.ts'

import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'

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
      <MarkdownEditor
        initialMarkdown={markdown}
        resolveWikilink={resolveWikilinkAlias}
        mode="hide"
      />
    ) : (
      <MarkdownView markdown={markdown} resolveWikilink={resolveWikilinkAlias} markMode="hide" />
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
  if (select) ref.current?.setSelection('end')
  await userEvent.paste()
  const pasted = ref.current?.getMarkdown()
  await target.unmount()

  return {
    text: text.replaceAll('\r\n', '\n'),
    html: new DOMParser().parseFromString(html, 'text/html').body.innerHTML,
    pasted,
  }
}

function point(text: string, offset: number, occurrence = 0, locator = root) {
  const walker = document.createTreeWalker(locator.element(), NodeFilter.SHOW_TEXT)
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
    '| Name | Value |\n| --- | --- |\n| One | Two |',
    '- wonderful',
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
    const expected = new Map([
      ['Hello **world**', 'Hello world'],
      ['A [[wikilink]]', 'A wikilink'],
      ['A [[target|Alias]] here', 'A Alias here'],
      ['See [docs](https://example.com) now', 'See docs now'],
    ])
    expect(editor.text).toBe(expected.get(markdown) ?? markdown)
    const body = new DOMParser().parseFromString(editor.html, 'text/html').body
    if (markdown.includes('**'))
      expect(body.getElementsByTagName('strong')[0]?.textContent).toBe('world')
    if (markdown.startsWith('- '))
      expect(body.getElementsByTagName('li')).toHaveLength(markdown.split('\n').length)
    if (markdown.startsWith('First'))
      expect(body.getElementsByTagName('p')).toHaveLength(markdown.split('\n').length - 1)
    if (markdown.startsWith('# '))
      expect(body.getElementsByTagName('h1')[0]?.textContent).toBe('Heading')

    expect(await copyAndPaste('view', markdown)).toEqual(editor)
  })

  it.each([
    ['First **wonderful** Last', 0],
    ['> > wonderful quote', 0],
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

  it('uses the selected view and skips unrelated hidden blocks', async () => {
    await render(
      <>
        <MarkdownView markdown="Other" />
        <MarkdownView markdown={'<!-- hidden -->\n\n# wonderful'} />
      </>,
    )
    await drag(point('wonderful', 1, 0, root.last()), point('wonderful', 6, 0, root.last()))
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text).toBe('onder')
    expect(html).toContain('data-md="onder"')
    expect(html).not.toContain('hidden')
  })

  it('resolves references without copying the definition', async () => {
    await render(<MarkdownView markdown={'See [docs][link] now\n\n[link]: https://example.com'} />)
    await root.click()
    await userEvent.keyboard(selectAll)
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text).toBe('See docs now')
    expect(html).toContain('href="https://example.com')
    expect(html).not.toContain('[link]:')
  })

  it('keeps native copy when an image has no preview', async () => {
    await render(
      <MarkdownView markdown="First ![private](private.png) Last" resolveImageUrl={noop} />,
    )
    await root.click()
    await userEvent.keyboard(selectAll)
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text).toContain('First')
    expect(text).toContain('Last')
    expect(html).not.toContain('data-meowdown')
  })

  it('copies only selected text across table cells', async () => {
    const markdown = '| Name | Value |\n| --- | --- |\n| wonderful | Second |'
    const result = await copyAndPaste('view', markdown, () => {
      return drag(point('wonderful', 1), point('Second', 3))
    })
    expect(result.text).toBe('onderful\nSec')
    expect(result.html).toContain('<table data-pm-slice="3 3 -2 ')
    expect(result.pasted).toContain('onderful')
    expect(result.pasted).toContain('Sec')
    expect(result.pasted).not.toContain('Second')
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
