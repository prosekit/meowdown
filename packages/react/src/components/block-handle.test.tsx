import '../testing/index.ts'

import { createRef, type Ref } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent, type Locator } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'

import { ProseKitEditor } from './prosekit-editor.tsx'
import type { EditorHandle } from './types.ts'

const pmRoot = page.locate('.ProseMirror')
const handle = page.getByTestId('block-handle')
const dropIndicator = page.getByTestId('drop-indicator')

interface RenderOptions {
  ref?: Ref<EditorHandle>
  markdown?: string
  blockHandle?: boolean
  readOnly?: boolean
}

// The mouse position persists across tests; park it first so a leftover
// position over the new editor cannot open the handle.
async function renderEditor({
  ref,
  markdown = 'Alpha\n\nBravo',
  blockHandle,
  readOnly,
}: RenderOptions = {}) {
  await unhover()
  return await render(
    <ProseKitEditor
      ref={ref}
      initialMarkdown={markdown}
      blockHandle={blockHandle}
      readOnly={readOnly}
    />,
  )
}

describe('BlockHandle', () => {
  it('shows when hovering a block', async () => {
    await renderEditor()
    await expect.element(handle).not.toBeVisible()
    await hover(pmRoot.getByText('Alpha'))
    await expect.element(handle).toBeVisible()
  })

  it('hides when typing', async () => {
    await renderEditor()
    await pmRoot.getByText('Alpha').click()
    await expect.element(handle).toBeVisible()
    await userEvent.keyboard('x')
    await expect.element(handle).not.toBeVisible()
  })

  it('hides while text is selected', async () => {
    await renderEditor()
    await pmRoot.getByText('Alpha').click()
    await expect.element(handle).toBeVisible()
    await userEvent.keyboard('{Shift>}{Home}{/Shift}')
    await expect.element(handle).not.toBeVisible()
  })

  it('keeps the gutter padding on the editor but off a bare ProseMirror drag preview', async () => {
    await renderEditor()
    // The editor's gutter padding lives on `.meowdown-content`, not `.ProseMirror`.
    await expect.element(pmRoot).not.toHaveStyle({ paddingLeft: '0px' })

    // The block handle builds its drag preview as a bare `.ProseMirror.prosekit-dragging`
    // container appended to <body>; it must not inherit that gutter padding.
    const preview = document.createElement('div')
    preview.className = 'ProseMirror prosekit-dragging'
    preview.dataset.testid = 'drag-preview-probe'
    document.body.append(preview)
    try {
      await expect
        .element(page.getByTestId('drag-preview-probe'))
        .toHaveStyle({ paddingLeft: '0px' })
    } finally {
      preview.remove()
    }
  })

  it('selects the hovered block when pressing the drag handle', async () => {
    await renderEditor()
    await hover(pmRoot.getByText('Bravo'))
    await page.getByTestId('block-handle-drag').click()
    await expect.element(pmRoot.locate('p.ProseMirror-selectednode')).toHaveTextContent('Bravo')
  })

  it('does not render when blockHandle is false', async () => {
    await renderEditor({ blockHandle: false })
    await hover(pmRoot.getByText('Alpha'))
    await expect.element(handle).not.toBeInTheDocument()
    await expect.element(dropIndicator).not.toBeInTheDocument()
  })

  it('does not render when readOnly', async () => {
    await renderEditor({ readOnly: true })
    await hover(pmRoot.getByText('Alpha'))
    await expect.element(handle).not.toBeInTheDocument()
  })

  it('drags a block to a new position, showing the drop indicator', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor({ ref })
    await hover(pmRoot.getByText('Bravo'))

    const start = await hover(page.getByTestId('block-handle-drag'))
    await mouse.down()
    // Move a bit to fire dragstart before targeting the drop position.
    await mouse.move(start.x - 5, start.y - 5)
    // Drop near the top-left corner of "Alpha", i.e. before it.
    const target = await hover(pmRoot.getByText('Alpha'), { position: { x: 5, y: 5 } })
    // A move that changes the drag target dispatches only dragenter/dragleave;
    // nudge once more so the target receives the dragover that shows the
    // drop indicator.
    await mouse.move(target.x + 1, target.y)
    await expect.element(dropIndicator).toBeVisible()
    await mouse.up()

    await expect.element(dropIndicator).not.toBeVisible()
    await expect.element(pmRoot.locate('p').first()).toHaveTextContent('Bravo')
    expect(ref.current?.getMarkdown()).toBe('Bravo\n\nAlpha\n')
  })
})

describe('BlockHandle position', () => {
  /**
   * Hovers `target` and expects the handle in the gutter at the left of
   * `block`, centered on the first line of `line`.
   */
  async function expectHandle(target: Locator, block: Locator, line: Locator) {
    await hover(target)
    await expect.element(handle).toBeVisible()
    await vi.waitFor(() => {
      const handleRect = handle.element().getBoundingClientRect()
      const blockRect = block.element().getBoundingClientRect()
      const lineElement = line.element()
      const lineStyle = getComputedStyle(lineElement)
      const lineTop =
        lineElement.getBoundingClientRect().top +
        Number.parseFloat(lineStyle.paddingTop) +
        Number.parseFloat(lineStyle.borderTopWidth)
      const lineCenter = lineTop + Number.parseFloat(lineStyle.lineHeight) / 2
      expect(Math.abs(handleRect.top + handleRect.height / 2 - lineCenter)).toBeLessThan(2)
      expect(handleRect.right).toBeLessThanOrEqual(blockRect.left)
      expect(handleRect.right).toBeGreaterThan(blockRect.left - 12)
    })
  }

  it('sits beside a heading', async () => {
    await renderEditor({ markdown: '# Title\n\nBody' })
    const heading = pmRoot.locate('h1')
    await expectHandle(heading, heading, heading)
  })

  it('sits beside the first line of a wrapped paragraph', async () => {
    await renderEditor({ markdown: 'wonderful '.repeat(60).trim() })
    const paragraph = pmRoot.locate('p')
    await expectHandle(paragraph, paragraph, paragraph)
  })

  it('sits beside a list item when hovering its text', async () => {
    await renderEditor({ markdown: '- One\n- Two' })
    const paragraph = pmRoot.getByText('Two')
    await expectHandle(paragraph, pmRoot.locate('[data-list-kind]').nth(1), paragraph)
  })

  it('sits beside a nested list item', async () => {
    await renderEditor({ markdown: '- One\n  - Two' })
    const paragraph = pmRoot.getByText('Two')
    await expectHandle(paragraph, pmRoot.locate('[data-list-kind]').nth(1), paragraph)
  })

  it('sits beside a blockquote when hovering its first paragraph', async () => {
    await renderEditor({ markdown: '> One\n>\n> Two' })
    const paragraph = pmRoot.getByText('One')
    await expectHandle(paragraph, pmRoot.locate('blockquote'), paragraph)
  })

  it('sits beside the second paragraph of a blockquote', async () => {
    await renderEditor({ markdown: '> One\n>\n> Two' })
    const paragraph = pmRoot.getByText('Two')
    await expectHandle(paragraph, paragraph, paragraph)
  })

  it('sits beside a table when hovering a body cell', async () => {
    await renderEditor({ markdown: '| a | b |\n| --- | --- |\n| 1 | 2 |' })
    const table = pmRoot.locate('table')
    await expectHandle(pmRoot.locate('td').first(), table, table)
  })
})

describe('BlockHandle scrolling', () => {
  it('hides on scroll until the pointer moves', async () => {
    await unhover()
    await render(
      <div data-testid="scroller" style={{ height: 200, overflow: 'auto' }}>
        <ProseKitEditor initialMarkdown={'Line\n\n'.repeat(40)} />
      </div>,
    )
    const scroller = page.getByTestId('scroller')
    const position = await hover(pmRoot.getByText('Line').nth(1))
    await expect.element(handle).toBeVisible()
    await mouse.wheel(0, 60)
    await vi.waitFor(() => expect(scroller.element().scrollTop).toBeGreaterThan(0))
    await expect.element(handle).not.toBeVisible()
    await mouse.move(position.x + 5, position.y, { steps: 3 })
    await expect.element(handle).toBeVisible()
  })
})

describe('BlockHandle list drop', () => {
  it('drops a list item before another item, never as its first child', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor({ ref, markdown: '- One\n- Two\n- Three' })
    await hover(pmRoot.getByText('Three'))
    const start = await hover(page.getByTestId('block-handle-drag'))
    await mouse.down()
    await mouse.move(start.x - 5, start.y - 5)
    const target = await hover(pmRoot.getByText('One'), { position: { x: 5, y: 5 } })
    await mouse.move(target.x + 1, target.y)
    await expect.element(dropIndicator).toBeVisible()
    await mouse.up()
    await expect.element(dropIndicator).not.toBeVisible()
    expect(ref.current?.getMarkdown()).toBe('- Three\n- One\n- Two\n')
  })
})
