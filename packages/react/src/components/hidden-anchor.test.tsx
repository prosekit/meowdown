import '../testing/index.ts'

import { getVirtualElementFromRange } from '@meowdown/core'
import { createRef } from 'react'
import { it, expect } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import { MarkdownEditor, type EditorHandle } from '../index.ts'

it.each(['**bold**', '[[Note]]', '[link](https://example.org)'])(
  'anchors floating controls to visible text in %s',
  async (markdown) => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor mode="hide" initialMarkdown={markdown} handleRef={ref} />,
    )
    const editor = ref.current!.getEditor()!
    const anchor = getVirtualElementFromRange(editor.view, { from: 1, to: markdown.length + 1 })
    const paragraph = page.locate('.ProseMirror p')
    await expect.element(paragraph).toBeVisible()
    const line = paragraph.element().getBoundingClientRect()
    const box = anchor.getBoundingClientRect()
    expect(box.width).toBeGreaterThan(5)
    expect(box.height).toBeGreaterThan(5)
    expect(box.top).toBeGreaterThanOrEqual(line.top - 2)
    expect(box.bottom).toBeLessThanOrEqual(line.bottom + 2)
    await screen.unmount()
    expect(anchor.getBoundingClientRect()).toEqual(box)
  },
)
