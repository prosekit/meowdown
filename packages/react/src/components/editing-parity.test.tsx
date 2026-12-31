import '../testing/index.ts'

import { isChromium } from '@meowdown/vitest/helpers'
import { sleep } from '@ocavue/utils'
import type {} from '@vitest/browser-playwright'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { cdp, page, userEvent } from 'vitest/browser'

import { MarkdownEditor, type EditorHandle } from '../index.ts'

async function compose(text: string) {
  await cdp().send('Input.imeSetComposition', {
    text,
    selectionStart: text.length,
    selectionEnd: text.length,
  })
}

describe('editing Markdown through the public handle', () => {
  async function setupEditor(markdown: string, selection: 'start' | 'end') {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        mode="hide"
        initialMarkdown={markdown}
        initialSelection={selection}
      />,
    )
    const handle = ref.current
    if (!handle) throw new Error('Missing editor handle')
    handle.focus()
    await sleep(200)
    return handle
  }

  // TODO: WebKit and Firefox lack the Chromium input protocol for IME.
  it.runIf(isChromium())('composes Chinese before a hidden link in a table', async () => {
    const handle = await setupEditor('| first | [[Note]] |\n| :-- | --: |\n| c | d |\n', 'start')
    await page.getByRole('columnheader').first().click()
    await userEvent.keyboard('{Tab}')
    await userEvent.keyboard('{ArrowLeft}')
    const before = handle.getMarkdown()
    await compose('ni')
    expect(handle.getMarkdown()).toBe(before.replace('[[Note]]', 'ni[[Note]]'))
    await compose('nihao')
    await cdp().send('Input.insertText', { text: '你好' })
    await userEvent.keyboard('!')
    expect(handle.getMarkdown()).toBe(before.replace('[[Note]]', '你好![[Note]]'))
  })

  // TODO: WebKit and Firefox lack the Chromium input protocol for IME.
  it.runIf(isChromium())('commits Chinese after a nested task and splits the item', async () => {
    const handle = await setupEditor('- parent\n  - [ ] child\n', 'end')
    await compose('zhong')
    await compose('zhongwen')
    await cdp().send('Input.insertText', { text: '中文' })
    await userEvent.keyboard('{Enter}next')
    expect(handle.getMarkdown()).toBe('- parent\n  - [ ] child中文\n  - [ ] next\n')
  })

  // TODO: WebKit and Firefox lack the Chromium input protocol for IME.
  it.runIf(isChromium())('restores hidden syntax when composition is canceled', async () => {
    const handle = await setupEditor('[[Note]] text', 'start')
    await compose('zhong')
    expect(handle.getMarkdown()).toBe('zhong[[Note]] text\n')
    await compose('')
    expect(handle.getMarkdown()).toBe('[[Note]] text\n')
  })

  it.runIf(isChromium())('preserves a delayed Chinese composition after hidden bold', async () => {
    const handle = await setupEditor('A **bold** B', 'end')
    handle.setSelection({ type: 'text', anchor: 11, head: 11 })
    await sleep(90)
    await compose('n')
    await sleep(90)
    await compose('ni')
    await sleep(90)
    await cdp().send('Input.insertText', { text: '你' })
    expect(handle.getMarkdown()).toBe('A **bold**你 B\n')
  })

  it('replaces the selected wikilink with one keystroke in a nested list', async () => {
    const handle = await setupEditor('- parent\n  - a[[Note]]b\n', 'end')
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await userEvent.keyboard('x')
    expect(handle.getMarkdown()).toBe('- parent\n  - axb\n')
  })

  it('moves across a hidden wikilink before typing in a nested list', async () => {
    const handle = await setupEditor('- parent\n  - a[[Note]]b\n', 'end')
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}')
    await userEvent.keyboard('x')
    expect(handle.getMarkdown()).toBe('- parent\n  - ax[[Note]]b\n')
  })

  it('edits consecutive aligned cells without changing the delimiter row', async () => {
    const handle = await setupEditor('| a | b |\n| :-- | --: |\n| c | d |\n', 'start')
    await page.getByRole('columnheader').first().click()
    await userEvent.keyboard('{Tab}{Shift>}{Tab}{/Shift}')
    await userEvent.keyboard('x{Tab}y')
    expect(handle.getMarkdown()).toBe('| x | y |\n| :-- | --: |\n| c | d |\n')
  })
})
