import '../testing/index.ts'

import { sleep, noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { setupCollisionBoundary } from '../testing/collision-boundary.ts'

import type { SelectionMenuContext, SelectionMenuItem } from './types.ts'
import { MarkdownEditor, type EditorHandle } from './wordgard-editor.tsx'

const editorRoot = page.locate('wg-content')
const menu = page.getByTestId('selection-menu')
const affordance = page.getByTestId('selection-menu-affordance')

const ITEMS: SelectionMenuItem[] = [
  { id: 'fix', label: 'Fix grammar', onSelect: noop },
  { id: 'summarize', label: 'Summarize', detail: 'Short summary', onSelect: noop },
  { id: 'rephrase', label: 'Rephrase', onSelect: noop },
]

function searchItems(query: string): SelectionMenuItem[] {
  return ITEMS.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
}

// The doc is one paragraph 'say hello end'; 'hello' spans positions 5..10.
const HELLO_SELECTION = { anchor: 5, head: 10 } as const

// Base UI keeps the positioner transparent until it has placed the menu.
function getPlacedMenuRect(): DOMRect {
  const popup = menu.element()
  expect(popup.parentElement && getComputedStyle(popup.parentElement).opacity).toBe('1')
  return popup.getBoundingClientRect()
}

// Paragraphs that wrap across the editor's width: 'line 01 word word ...'.
// Each holds 107 characters, so paragraph `n` (1-based) spans positions
// 109n - 108 .. 109n - 1.
function createParagraphs(count: number): string {
  const words = 'word '.repeat(20).trim()
  return Array.from(
    { length: count },
    (_, i) => `line ${String(i + 1).padStart(2, '0')} ${words}`,
  ).join('\n\n')
}

describe('SelectionMenu', () => {
  it('opens over a selection via the handle and lists the items', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
      />,
    )
    ref.current?.setSelection(HELLO_SELECTION)
    await expect.element(menu).not.toBeInTheDocument()

    ref.current?.openSelectionMenu()
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Fix grammar')).toBeVisible()
    await expect.element(menu.getByText('Short summary')).toBeVisible()
  })

  it('stays closed when the selection is empty', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
      />,
    )
    ref.current?.setSelection({ anchor: 3, head: 3 })
    ref.current?.openSelectionMenu()
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('passes the filter text and the selection to the search handler', async () => {
    const ref = createRef<EditorHandle>()
    const search = vi.fn((query: string, _context: SelectionMenuContext) => searchItems(query))
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={search}
      />,
    )
    ref.current?.setSelection(HELLO_SELECTION)
    ref.current?.openSelectionMenu()
    await expect.element(menu).toBeVisible()

    await userEvent.keyboard('sum')
    await expect.element(menu.getByText('Summarize')).toBeVisible()
    await expect.element(menu.getByText('Fix grammar')).not.toBeInTheDocument()

    const lastCall = search.mock.calls.at(-1)
    expect(lastCall?.[0]).toBe('sum')
    expect(lastCall?.[1]).toEqual({ selectedText: 'hello', from: 5, to: 10 })
  })

  it('Enter picks the active item with the captured selection and closes', async () => {
    const ref = createRef<EditorHandle>()
    const onSelect = vi.fn()
    const search = (): SelectionMenuItem[] => [{ id: 'fix', label: 'Fix grammar', onSelect }]
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={search}
      />,
    )
    ref.current?.setSelection(HELLO_SELECTION)
    ref.current?.openSelectionMenu()
    await expect.element(menu.getByText('Fix grammar')).toBeVisible()

    await userEvent.keyboard('{Enter}')
    await expect.element(menu).not.toBeInTheDocument()
    expect(onSelect).toHaveBeenCalledWith({ selectedText: 'hello', from: 5, to: 10 })
  })

  it('shows the affordance on a selection and opens the menu from it', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
      />,
    )
    await expect.element(affordance).not.toBeVisible()
    await editorRoot.click()
    ref.current?.setSelection(HELLO_SELECTION)
    await expect.element(affordance).toBeVisible()

    await affordance.click()
    await expect.element(menu).toBeVisible()
    await expect.element(affordance).not.toBeInTheDocument()
  })

  it('hides the affordance when the editor loses focus', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <>
        <MarkdownEditor
          handleRef={ref}
          initialMarkdown="say hello end"
          onSelectionMenuSearch={searchItems}
        />
        <input data-testid="outside" />
      </>,
    )
    await editorRoot.click()
    ref.current?.setSelection(HELLO_SELECTION)
    await expect.element(affordance).toBeVisible()

    await page.getByTestId('outside').click()
    await expect.element(affordance).not.toBeVisible()
  })

  it('moves the affordance along the line when the selection grows', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
      />,
    )
    await editorRoot.click()
    ref.current?.setSelection(HELLO_SELECTION)
    await expect.element(affordance).toBeVisible()

    const button = affordance.element()
    const left = button.getBoundingClientRect().left
    const onHide = vi.fn()
    const observer = new MutationObserver(() => {
      if (!button.hasAttribute('data-visible')) onHide()
    })
    observer.observe(button, { attributes: true, attributeFilter: ['data-visible'] })
    await userEvent.keyboard('{Shift>}{ArrowRight}{ArrowRight}{/Shift}')
    await vi.waitFor(() => {
      expect(button.getBoundingClientRect().left).toBeGreaterThan(left)
    })
    observer.disconnect()
    expect(onHide).not.toHaveBeenCalled()
  })

  it('keeps the affordance up through a click that keeps the editor focus', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <>
        <button data-testid="outside" onMouseDown={(event) => event.preventDefault()}>
          Outside
        </button>
        <MarkdownEditor
          handleRef={ref}
          initialMarkdown="say hello end"
          onSelectionMenuSearch={searchItems}
        />
      </>,
    )
    await editorRoot.click()
    ref.current?.setSelection(HELLO_SELECTION)
    await expect.element(affordance).toBeVisible()

    const button = affordance.element()
    const onHide = vi.fn()
    const observer = new MutationObserver(() => {
      if (!button.hasAttribute('data-visible')) onHide()
    })
    observer.observe(button, { attributes: true, attributeFilter: ['data-visible'] })
    await page.getByTestId('outside').click()
    observer.disconnect()
    expect(onHide).not.toHaveBeenCalled()
  })

  it('keeps the affordance up through a transaction that keeps the selection', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
      />,
    )
    await editorRoot.click()
    ref.current?.setSelection(HELLO_SELECTION)
    await expect.element(affordance).toBeVisible()

    const onHide = vi.fn()
    const button = affordance.element()
    const observer = new MutationObserver(() => {
      if (!button.hasAttribute('data-visible')) onHide()
    })
    observer.observe(button, { attributes: true, attributeFilter: ['data-visible'] })
    await screen.rerender(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
        placeholder="Write"
      />,
    )
    await sleep(400)
    observer.disconnect()
    expect(onHide).not.toHaveBeenCalled()
    await expect.element(affordance).toBeVisible()
  })

  it('hides the affordance when selectionMenuAffordance is off', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
        selectionMenuAffordance={false}
      />,
    )
    await editorRoot.click()
    ref.current?.setSelection(HELLO_SELECTION)
    // Give the (absent) affordance delay a chance to elapse.
    await sleep(400)
    await expect.element(affordance).not.toBeInTheDocument()
  })

  it('renders nothing when onSelectionMenuSearch is not given', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} initialMarkdown="say hello end" />)
    ref.current?.setSelection(HELLO_SELECTION)
    ref.current?.openSelectionMenu()
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('stays inside the collision boundary', async () => {
    using boundary = setupCollisionBoundary(300)
    const ref = createRef<EditorHandle>()
    await render(
      <div style={{ paddingTop: 200 }}>
        <MarkdownEditor
          handleRef={ref}
          initialMarkdown="say hello end"
          onSelectionMenuSearch={searchItems}
          collisionBoundary={boundary.element}
        />
      </div>,
    )
    ref.current?.setSelection(HELLO_SELECTION)
    ref.current?.openSelectionMenu()
    await expect.element(menu.getByText('Fix grammar')).toBeVisible()
    await vi.waitFor(() => {
      const rect = getPlacedMenuRect()
      expect(rect.top).toBeGreaterThan(0)
      expect(rect.bottom).toBeLessThanOrEqual(300)
    })
  })

  it('stays on screen for a selection taller than a third of the viewport', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={createParagraphs(12)}
        onSelectionMenuSearch={searchItems}
      />,
    )
    const { innerWidth, innerHeight } = window
    // A phone-sized viewport: no room beside the text, and the tenth paragraph
    // ends just above the bottom edge.
    await page.viewport(400, innerHeight)
    const height = Math.round(editorRoot.element().children[9].getBoundingClientRect().bottom + 60)
    await page.viewport(400, height)
    try {
      // From the start of the first paragraph to the end of the tenth.
      ref.current?.setSelection({ anchor: 1, head: 1089 })
      expect(ref.current?.getSelectedText()).toMatch(/^line 01 [\s\S]* word$/)
      ref.current?.openSelectionMenu()
      await expect.element(menu.getByText('Fix grammar')).toBeVisible()
      await vi.waitFor(() => {
        const rect = getPlacedMenuRect()
        expect(rect.top).toBeGreaterThan(0)
        expect(rect.bottom).toBeLessThanOrEqual(height)
      })
    } finally {
      await page.viewport(innerWidth, innerHeight)
    }
  })

  it('moves with the selection when the editor scroll container scrolls', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <div data-testid="scroller" style={{ height: 300, overflowY: 'auto' }}>
        <MarkdownEditor
          handleRef={ref}
          initialMarkdown={createParagraphs(30)}
          onSelectionMenuSearch={searchItems}
        />
      </div>,
    )
    const scroller = page.getByTestId('scroller')
    const line = editorRoot.element().children[3]
    const getGap = () => getPlacedMenuRect().top - line.getBoundingClientRect().top
    ref.current?.setSelection({ anchor: 328, head: 335 })
    expect(ref.current?.getSelectedText()).toBe('line 04')
    ref.current?.openSelectionMenu()
    await expect.element(menu.getByText('Fix grammar')).toBeVisible()
    await vi.waitFor(() => expect(getGap()).toBeGreaterThan(0))
    const gap = getGap()

    await userEvent.wheel(scroller, { delta: { y: 40 } })
    await vi.waitFor(() => {
      expect(scroller.element().scrollTop).toBeGreaterThan(0)
      expect(getGap()).toBeCloseTo(gap, 0)
    })
  })

  it('passes onSelectionMenuSearch through <MarkdownEditor>', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="say hello end"
        onSelectionMenuSearch={searchItems}
      />,
    )
    ref.current?.setSelection(HELLO_SELECTION)
    ref.current?.openSelectionMenu()
    await expect.element(menu.getByText('Fix grammar')).toBeVisible()
    expect(ref.current?.getSelectedText()).toBe('hello')
  })
})
