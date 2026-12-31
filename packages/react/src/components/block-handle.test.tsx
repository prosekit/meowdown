import '../testing/index.ts'

import { createRef, type Ref } from 'react'
import { describe, expect, it } from 'vitest'
import { mouse } from 'vitest-browser-commands/playwright'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { hover, unhover } from '../testing/mouse.ts'

import { MarkdownEditor } from './wordgard-editor.tsx'
import type { EditorHandle } from './wordgard-editor.tsx'

const root = page.locate('wg-content')
const handle = page.getByTestId('block-handle')
const dropIndicator = page.getByTestId('drop-indicator')

interface RenderOptions {
  ref?: Ref<EditorHandle>
  blockHandle?: boolean
  readOnly?: boolean
}

// The mouse position persists across tests; park it first so a leftover
// position over the new editor cannot open the handle.
async function renderEditor({ ref, blockHandle, readOnly }: RenderOptions = {}) {
  await unhover()
  return await render(
    <MarkdownEditor
      handleRef={ref}
      initialMarkdown={'Alpha\n\nBravo'}
      blockHandle={blockHandle}
      readOnly={readOnly}
    />,
  )
}

describe('BlockHandle', () => {
  it('shows when hovering a block', async () => {
    await renderEditor()
    await expect.element(handle).not.toBeInTheDocument()
    await hover(root.getByText('Alpha'))
    await expect.element(handle).toBeVisible()
  })

  it('hides when typing', async () => {
    await renderEditor()
    await root.getByText('Alpha').click()
    await expect.element(handle).toBeVisible()
    await userEvent.keyboard('x')
    await expect.element(handle).not.toBeInTheDocument()
  })

  it('hides while text is selected', async () => {
    await renderEditor()
    await root.getByText('Alpha').click()
    await expect.element(handle).toBeVisible()
    await userEvent.keyboard('{Shift>}{Home}{/Shift}')
    await expect.element(handle).not.toBeInTheDocument()
  })

  it('keeps the gutter padding off the block used as the drag preview', async () => {
    await renderEditor()
    await expect.element(root).not.toHaveStyle({ paddingLeft: '0px' })
    await expect.element(root.getByText('Alpha')).toHaveStyle({ paddingLeft: '0px' })
  })

  it('selects the hovered block when pressing the drag handle', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor({ ref })
    await hover(root.getByText('Bravo'))
    await page.getByTestId('block-handle-drag').click()
    expect(
      ref.current
        ?.getEditor()
        .state.selection.toSlice(ref.current.getEditor().state.doc)
        .textContent(),
    ).toBe('Bravo')
  })

  it('does not render when blockHandle is false', async () => {
    await renderEditor({ blockHandle: false })
    await hover(root.getByText('Alpha'))
    await expect.element(handle).not.toBeInTheDocument()
    await expect.element(dropIndicator).not.toBeInTheDocument()
  })

  it('does not render when readOnly', async () => {
    await renderEditor({ readOnly: true })
    await hover(root.getByText('Alpha'))
    await expect.element(handle).not.toBeInTheDocument()
  })

  it('drags a block to a new position, showing the drop indicator', async () => {
    const ref = createRef<EditorHandle>()
    await renderEditor({ ref })
    await hover(root.getByText('Bravo'))

    const start = await hover(page.getByTestId('block-handle-drag'))
    await mouse.down()
    // Move a bit to fire dragstart before targeting the drop position.
    await mouse.move(start.x - 5, start.y - 5)
    // Drop near the top-left corner of "Alpha", i.e. before it.
    const target = await hover(root.getByText('Alpha'), { position: { x: 5, y: 5 } })
    // A move that changes the drag target dispatches only dragenter/dragleave;
    // nudge once more so the target receives the dragover that shows the
    // drop indicator.
    await mouse.move(target.x + 1, target.y)
    await expect.element(dropIndicator).toBeVisible()
    await mouse.up()

    await expect.element(dropIndicator).not.toBeInTheDocument()
    await expect.element(root.locate('p').first()).toHaveTextContent('Bravo')
    expect(ref.current?.getMarkdown()).toBe('Bravo\n\nAlpha\n')
  })
})
