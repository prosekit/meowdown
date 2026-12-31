import '../testing/index.ts'

import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { resolveWikilinkAlias } from '../testing/resolve-wikilink-alias.ts'

import { MarkdownView } from './markdown-view.tsx'
import { MarkdownEditor } from './wordgard-editor.tsx'
import type { EditorHandle } from './wordgard-editor.tsx'

const root = page.locate('wg-content, [data-testid="markdown-view-content"]')
const selectAll = '{ControlOrMeta>}a{/ControlOrMeta}'

type Source = 'editor' | 'view'

async function selectDocument(source: Source) {
  await root.click({ position: { x: 6, y: 6 } })
  await userEvent.keyboard(selectAll)
  if (source === 'editor') await userEvent.keyboard(selectAll)
}

async function selectTextblock() {
  await root.click({ position: { x: 6, y: 6 } })
  await userEvent.keyboard(selectAll)
}

async function copyAndPaste(
  source: Source,
  markdown: string,
  select: (source: Source) => Promise<void>,
  targetMarkdown = '',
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
  await select(source)
  await userEvent.copy()
  const { text, html } = await readClipboard()
  await screen.unmount()

  const ref = createRef<EditorHandle>()
  const target = await render(<MarkdownEditor handleRef={ref} initialMarkdown={targetMarkdown} />)
  await root.click()
  ref.current?.setSelection('end')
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

/**
 * Select all, copy, and paste into an empty editor, from both components.
 */
async function expectParity(markdown: string, text = markdown, select = selectDocument) {
  const editor = await copyAndPaste('editor', markdown, select)
  expect(editor.text).toBe(text)
  expect(editor.pasted).toBe(markdown + '\n')
  expect(editor.html).toContain('data-meowdown')
  expect(await copyAndPaste('view', markdown, select)).toEqual(editor)
}

/**
 * Drag backwards over `onder` in the given occurrence of `wonderful`, copy,
 * and paste after `Prefix`, from both components.
 */
async function expectReverseParity(markdown: string, occurrence = 0) {
  const select = () => {
    return drag(point('wonderful', 6, occurrence), point('wonderful', 1, occurrence))
  }
  const editor = await copyAndPaste('editor', markdown, select, 'Prefix')
  expect(editor.text).toBe('onder')
  expect(editor.pasted).toBe('Prefixonder\n')
  expect(await copyAndPaste('view', markdown, select, 'Prefix')).toEqual(editor)
}

describe('MarkdownView clipboard parity with MarkdownEditor', () => {
  it('copies and pastes a paragraph', async () => {
    await expectParity('Hello world', 'Hello world', selectTextblock)
  })

  it('copies and pastes a table', async () => {
    await expectParity('| Name | Value |\n| --- | --- |\n| One | Two |')
  })

  it('copies and pastes a list item', async () => {
    await expectParity('- wonderful')
  })

  it('copies and pastes two paragraphs', async () => {
    await expectParity('First\n\nLast')
  })

  it('copies and pastes one empty line', async () => {
    await expectParity('First\n\n\nLast')
  })

  it('copies and pastes two empty lines', async () => {
    await expectParity('First\n\n\n\nLast')
  })

  it('copies and pastes empty list items', async () => {
    await expectParity('- First\n-\n-\n- Last')
  })

  it('copies and pastes a heading', async () => {
    await expectParity('# Heading')
  })

  it('copies and pastes bold text', async () => {
    await expectParity('Hello **world**', 'Hello world', selectTextblock)
  })

  it('copies and pastes a wikilink', async () => {
    await expectParity('A [[wikilink]]', 'A wikilink', selectTextblock)
  })

  it('copies and pastes a wikilink alias', async () => {
    await expectParity('A [[target|Alias]] here', 'A Alias here', selectTextblock)
  })

  it('copies and pastes a link', async () => {
    await expectParity('See [docs](https://example.com) now', 'See docs now', selectTextblock)
  })

  it('copies and pastes nested list items', async () => {
    await expectParity('- Parent\n  - First\n  -\n  - Last\n- Next')
  })

  it('copies and pastes empty headings', async () => {
    await expectParity('Before\n\n#\n\n###\n\nAfter')
  })

  it('copies and pastes a code block', async () => {
    await expectParity('```ts\nconst value = 1\n```')
  })

  it('copies a reverse selection in bold text', async () => {
    await expectReverseParity('First **wonderful** Last')
  })

  it('copies a reverse selection in a nested blockquote', async () => {
    await expectReverseParity('> > wonderful quote')
  })

  it('copies a reverse selection in a nested list item', async () => {
    await expectReverseParity('- Parent\n  - wonderful item\n- Next')
  })

  it('copies a reverse selection in a heading', async () => {
    await expectReverseParity('wonderful\n\n# wonderful', 1)
  })

  it('copies across paragraphs without adjacent text', async () => {
    const markdown = 'First part\n\n\nLast part'
    const select = () => drag(point('First', 2), point('Last', 3))
    const editor = await copyAndPaste('editor', markdown, select, 'Prefix')
    expect(editor.text).toBe('rst part\n\n\nLas')
    expect(await copyAndPaste('view', markdown, select, 'Prefix')).toEqual(editor)
  })

  it('copies a triple-clicked paragraph without the next block', async () => {
    const markdown = 'First part\n\nLast part'
    const select = () => userEvent.tripleClick(root.getByText('First part'))
    const editor = await copyAndPaste('editor', markdown, select, 'Prefix')
    expect(editor.pasted).toBe('PrefixFirst part\n')
    expect(await copyAndPaste('view', markdown, select, 'Prefix')).toEqual(editor)
  })

  it('copies a dragged whole paragraph as inline content', async () => {
    const markdown = 'wonderful words'
    const select = () => drag(point('wonderful', 0), point('wonderful', 15))
    const editor = await copyAndPaste('editor', markdown, select, 'Prefix')
    expect(editor.pasted).toBe('Prefixwonderful words\n')
    expect(await copyAndPaste('view', markdown, select, 'Prefix')).toEqual(editor)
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

  it('copies the source of an image without a preview', async () => {
    await render(
      <MarkdownView markdown="First ![private](private.png) Last" resolveImageUrl={noop} />,
    )
    await root.click()
    await userEvent.keyboard(selectAll)
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text).toBe('First ![private](private.png) Last')
    expect(html).toContain('data-meowdown')
  })

  it('copies only selected text across table cells', async () => {
    await render(
      <MarkdownView markdown={'| Name | Value |\n| --- | --- |\n| wonderful | Second |'} />,
    )
    await drag(point('wonderful', 1), point('Second', 3))
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text.replaceAll('\r\n', '\n')).toBe('onderful\nSec')
    expect(html).toContain('data-meowdown')
  })

  it('copies a triple-clicked paragraph above a thematic break', async () => {
    const markdown = 'First part\n\n---\n\nLast'
    const select = () => userEvent.tripleClick(root.getByText('First part'))
    const editor = await copyAndPaste('editor', markdown, select, 'Prefix')
    expect(editor.text).toBe('First part')
    expect(await copyAndPaste('view', markdown, select, 'Prefix')).toEqual(editor)
  })

  it('copies a triple-clicked paragraph above another view', async () => {
    await render(
      <>
        <MarkdownView markdown="# First part" />
        <MarkdownView markdown="Last part" />
      </>,
    )
    await userEvent.tripleClick(root.first().getByText('First part'))
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text).toBe('# First part')
    expect(html).toContain('data-meowdown')
  })

  it('copies across a rendered math block', async () => {
    await render(<MarkdownView markdown={'**First**\n\n```math\nx^2\n```\n\nLast'} />)
    await expect.element(page.getByTestId('code-block-math-preview')).toBeVisible()
    await root.click({ position: { x: 6, y: 6 } })
    await userEvent.keyboard(selectAll)
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text.replaceAll('\r\n', '\n')).toBe('First\n\n```math\nx^2\n```\n\nLast')
    expect(html).toContain('data-meowdown')
  })

  it('copies a triple-clicked paragraph starting with a wikilink', async () => {
    const markdown = '[[Page]] hello wonderful'
    const select = () => userEvent.tripleClick(root.locate('p'))
    const editor = await copyAndPaste('editor', markdown, select, 'Prefix ')
    expect(editor.text).toBe('Page hello wonderful')
    expect(await copyAndPaste('view', markdown, select, 'Prefix ')).toEqual(editor)
  })

  it('copies a triple-clicked paragraph starting with a bold wikilink', async () => {
    const markdown = '**[[Page]]** wonderful text'
    const select = () => userEvent.tripleClick(root.locate('p'))
    const editor = await copyAndPaste('editor', markdown, select, 'Prefix ')
    expect(editor.text).toBe('Page wonderful text')
    expect(await copyAndPaste('view', markdown, select, 'Prefix ')).toEqual(editor)
  })

  it('copies across a rendered mermaid block', async () => {
    const markdown = '**First**\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\nLast'
    await render(<MarkdownView markdown={markdown} />)
    await expect.element(page.getByTestId('code-block-mermaid-preview')).toBeVisible()
    await drag(point('First', 1), point('Last', 3))
    await userEvent.copy()
    const { text, html } = await readClipboard()
    expect(text.replaceAll('\r\n', '\n')).toBe(
      'irst\n\n```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```\n\nLas',
    )
    expect(html).toContain('data-meowdown')
  })

  it('copies part of a code block inside a blockquote without markers', async () => {
    const markdown = '> ```\n> line wonderful one\n> ```'
    const select = () => drag(point('line', 5), point('line', 14))
    const editor = await copyAndPaste('editor', markdown, select)
    expect(editor.text).toBe('wonderful')
    expect(await copyAndPaste('view', markdown, select)).toEqual(editor)
  })

  it('keeps pre/code HTML when copying part of a code block', async () => {
    const markdown = '```ts\nconst a = 1\nfunction f() {\n    return wonderful\n}\nconst b = 2\n```'
    const select = () => drag(point('function', 0), point('}', 1))
    const editor = await copyAndPaste('editor', markdown, select)
    expect(editor.text).toBe('function f() {\n    return wonderful\n}')
    expect(editor.html).toContain('<pre')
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
