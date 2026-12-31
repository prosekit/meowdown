import '../testing/index.ts'

import { waitForAnimationFrame } from '@meowdown/vitest/helpers'
import { createRef, type RefObject } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import type { WikilinkItem } from './types.ts'
import { MarkdownEditor, type EditorHandle } from './wordgard-editor.tsx'

const editorRoot = page.locate('wg-content')
const menu = page.getByTestId('wikilink-menu')

const WIKILINKS: WikilinkItem[] = [
  { target: 'Cat naps' },
  { target: 'Meeting notes' },
  { target: 'Reading list' },
]

function searchNotes(query: string): WikilinkItem[] {
  const normalizedQuery = query.toLowerCase()
  return WIKILINKS.filter((item) => item.target.toLowerCase().includes(normalizedQuery))
}

// In `userEvent.keyboard`, a literal `[` is escaped by doubling it.
const TWO_BRACKETS = '[[[['

async function pressInsertShortcut(): Promise<void> {
  await userEvent.keyboard('{ControlOrMeta>}{Shift>}K{/Shift}{/ControlOrMeta}')
}

/**
 * Walk the caret `count` characters to the right and confirm it arrived.
 */
async function pressArrowRight(ref: RefObject<EditorHandle | null>, count: number): Promise<void> {
  const getPos = () => {
    return ref.current?.getSelection().head ?? 0
  }
  const startPos = getPos()
  const targetPos = startPos + count
  const maxRetries = 10 // ArrowRight event could be dropped outright, so we retry
  for (let press = 0; press < count + maxRetries; press++) {
    await waitForAnimationFrame()
    if (getPos() >= targetPos) break
    await userEvent.keyboard('{ArrowRight}')
    await waitForAnimationFrame()
  }
  expect(getPos()).toEqual(targetPos)
}

describe('WikilinkMenu', () => {
  it('opens right after typing "[[" and lists every note', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
    await expect.element(menu.getByText('Meeting notes')).toBeVisible()
    await expect.element(menu.getByText('Reading list')).toBeVisible()
  })

  it('filters notes while typing after "[["', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS}re`)
    await expect.element(menu.getByText('Reading list')).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).not.toBeInTheDocument()
  })

  it('passes the typed wikilink query with casing preserved', async () => {
    const onWikilinkSearch = vi.fn((): WikilinkItem[] => [{ target: 'Project Note' }])
    await render(<MarkdownEditor onWikilinkSearch={onWikilinkSearch} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS}Project Note`)

    await vi.waitFor(() => {
      expect(onWikilinkSearch).toHaveBeenLastCalledWith('Project Note')
    })
  })

  it('passes the typed wikilink query with punctuation preserved', async () => {
    const onWikilinkSearch = vi.fn((): WikilinkItem[] => [{ target: 'C++ Notes' }])
    await render(<MarkdownEditor onWikilinkSearch={onWikilinkSearch} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS}C++ Notes`)

    await vi.waitFor(() => {
      expect(onWikilinkSearch).toHaveBeenLastCalledWith('C++ Notes')
    })
  })

  it('opens in a single-paragraph editor', async () => {
    await render(<MarkdownEditor singleParagraph onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu).toBeVisible()
  })

  it('does not open on a single "["', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('[[x')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('closes when "]" is typed', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS}a`)
    await expect.element(menu).toBeVisible()
    await userEvent.keyboard(']')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('stays open when a space follows "[["', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS} `)
    await expect.element(menu).toBeVisible()
  })

  it('opens right after typing "@" and lists every note', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard('@')
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
    await expect.element(menu.getByText('Meeting notes')).toBeVisible()
    await expect.element(menu.getByText('Reading list')).toBeVisible()
  })

  it('filters notes while typing after "@"', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('@re')
    await expect.element(menu.getByText('Reading list')).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).not.toBeInTheDocument()
  })

  it('keeps the menu open across spaces for a multi-word query', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('@cat na')
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
  })

  it('inserts the selected note as [[Name]] and removes the @query', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('Hello @re')
    await menu.getByText('Reading list').click()

    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('Hello [[Reading list]]')
    expect(ref.current?.getMarkdown()).not.toContain('@re')
  })

  it('runs onSelect when a note is chosen', async () => {
    const onSelect = vi.fn()
    const richSearch = (): WikilinkItem[] => [{ target: 'Cat naps', onSelect }]
    await render(<MarkdownEditor onWikilinkSearch={richSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('@cat')
    await menu.getByText('Cat naps').click()
    expect(onSelect).toHaveBeenCalled()
  })

  it('does not open when "@" follows a non-space character', async () => {
    // The fallback regex (no lookbehind support) intentionally triggers mid-word.
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('foo@')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('does not open when a space follows "@"', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('text @ text')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('renders no @ menu when onWikilinkSearch is not given', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await userEvent.keyboard('@cat')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('supports async onWikilinkSearch and shows a loading state', async () => {
    // Deferred promise keeps the pending window deterministic.
    let resolve!: (items: WikilinkItem[]) => void
    const asyncSearch = () => {
      return new Promise<WikilinkItem[]>((r) => {
        resolve = r
      })
    }
    await render(<MarkdownEditor onWikilinkSearch={asyncSearch} />)
    await editorRoot.click()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu.getByText('Loading...')).toBeVisible()
    resolve([{ target: 'Cat naps' }])
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
  })

  it('shows label and detail, inserts the target, and runs onSelect', async () => {
    const ref = createRef<EditorHandle>()
    const onSelect = vi.fn()
    const richSearch = (): WikilinkItem[] => [
      { target: '2026-06-15', label: 'June 15', detail: 'daily', onSelect },
    ]
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={richSearch} />)
    await editorRoot.click()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu.getByText('June 15')).toBeVisible()
    await expect.element(menu.getByText('daily')).toBeVisible()
    await expect.element(menu.getByText('daily')).toHaveAttribute('title', 'daily')

    await menu.getByText('June 15').click()
    expect(ref.current?.getMarkdown()).toContain('[[2026-06-15]]')
    expect(onSelect).toHaveBeenCalled()
  })

  it('reaches rows that share a label with the keyboard', async () => {
    const ref = createRef<EditorHandle>()
    const sameLabelSearch = (): WikilinkItem[] => [
      { target: 'notes/plan', label: 'Plan' },
      { target: 'notes/plan-2', label: 'Plan' },
    ]
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={sameLabelSearch} />)
    await editorRoot.click()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu.getByText('Plan').nth(1)).toBeVisible()
    await expect.poll(() => menu.element().querySelectorAll('[data-highlighted]').length).toBe(1)

    await userEvent.keyboard('{ArrowDown}{Enter}')
    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('[[notes/plan-2]]')
  })

  it('keeps long rows within the menu width', async () => {
    const longTitle = 'A very long note title '.repeat(12)
    const richSearch = (): WikilinkItem[] => [
      {
        target: longTitle,
        label: longTitle,
        detail: 'A very long detail '.repeat(8),
      },
    ]

    await render(<MarkdownEditor onWikilinkSearch={richSearch} />)
    await editorRoot.click()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu.getByText(longTitle)).toBeVisible()

    const menuBox = menu.element().getBoundingClientRect()
    const label = menu.getByText(longTitle).element()

    expect(menuBox.width).toBeLessThanOrEqual(384)
    expect(label.scrollWidth).toBeGreaterThan(label.clientWidth)
  })

  it('inserts the selected note as [[Name]] and removes the query', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(`Hello ${TWO_BRACKETS}re`)
    await menu.getByText('Reading list').click()

    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('Hello [[Reading list]]')
    expect(ref.current?.getMarkdown()).not.toContain('[[re')
  })

  it('extends the query over existing text with ArrowRight', async () => {
    const ref = createRef<EditorHandle>()
    const onWikilinkSearch = vi.fn(searchNotes)
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="See Reading list today"
        onWikilinkSearch={onWikilinkSearch}
      />,
    )
    ref.current?.setSelection({ anchor: 5, head: 5 })
    ref.current?.focus()

    await userEvent.keyboard(TWO_BRACKETS)
    await pressArrowRight(ref, 'Reading list'.length)

    await vi.waitFor(() => {
      expect(onWikilinkSearch).toHaveBeenLastCalledWith('Reading list')
    })
    await expect.element(menu.getByText('Reading list')).toBeVisible()

    await menu.getByText('Reading list').click()
    expect(ref.current?.getMarkdown()).toBe('See [[Reading list]] today\n')
  })

  it('can create a wikilink from existing text included with ArrowRight', async () => {
    const ref = createRef<EditorHandle>()
    const onSelect = vi.fn()
    const onWikilinkSearch = vi.fn((query: string): WikilinkItem[] => {
      return query ? [{ target: query, label: `Create "${query}"`, onSelect }] : []
    })
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="See New project later"
        onWikilinkSearch={onWikilinkSearch}
      />,
    )
    ref.current?.setSelection({ anchor: 5, head: 5 })
    ref.current?.focus()

    await userEvent.keyboard(TWO_BRACKETS)
    await pressArrowRight(ref, 'New project'.length)

    const createItem = menu.getByText('Create "New project"')
    await expect.element(createItem).toBeVisible()
    await createItem.click()

    expect(ref.current?.getMarkdown()).toBe('See [[New project]] later\n')
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('does not reopen a dismissed query when ArrowRight crosses existing text', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="See Cat" onWikilinkSearch={searchNotes} />,
    )
    ref.current?.setSelection({ anchor: 5, head: 5 })
    ref.current?.focus()

    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await pressArrowRight(ref, 1)

    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getSelection()).toMatchObject({ anchor: 8, head: 8 })
  })

  it('extends instead of closing when the cursor moves programmatically', async () => {
    const ref = createRef<EditorHandle>()
    const onWikilinkSearch = vi.fn(searchNotes)
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="See Cat"
        onWikilinkSearch={onWikilinkSearch}
      />,
    )
    ref.current?.setSelection({ anchor: 5, head: 5 })
    ref.current?.focus()

    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu).toBeVisible()
    ref.current?.setSelection({ anchor: 10, head: 10 })

    await vi.waitFor(() => {
      expect(onWikilinkSearch).toHaveBeenLastCalledWith('Cat')
    })
    await expect.element(menu).toBeVisible()
  })

  it('renders no wikilink menu when onWikilinkSearch is not given', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await userEvent.keyboard(TWO_BRACKETS)
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('passes onWikilinkSearch through <MarkdownEditor>', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS}cat`)
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
  })
})

describe('"[" over a selection', () => {
  it('wraps the selection and opens the menu with it as the query', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('Cat')
    await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}')
    await userEvent.keyboard('[[')
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
    await expect.element(menu.getByText('Reading list')).not.toBeInTheDocument()
  })

  it('types a literal bracket when nothing is selected', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('Cat [[')
    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('Cat [')
  })
})

describe('Escape', () => {
  it('closes an open menu and keeps the typed text', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard(`${TWO_BRACKETS}Cat`)
    await expect.element(menu).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('[[Cat')
  })

  it('collapses a plain selection when no menu is open', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('Cat')
    await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}')
    await userEvent.keyboard('{Escape}')
    const selection = ref.current?.getSelection()
    expect(selection?.anchor).toBe(selection?.head)
  })
})

describe('Mod-Shift-K shortcut', () => {
  it('opens the menu with every note', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await expect.element(menu).not.toBeInTheDocument()
    await pressInsertShortcut()
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
    await expect.element(menu.getByText('Reading list')).toBeVisible()
  })

  it('seeds the query from the selected text', async () => {
    await render(<MarkdownEditor onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await userEvent.keyboard('Cat')
    await userEvent.keyboard('{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}')
    await pressInsertShortcut()
    await expect.element(menu.getByText('Cat naps')).toBeVisible()
    await expect.element(menu.getByText('Reading list')).not.toBeInTheDocument()
  })

  it('seeds the query from the visible text of a formatted selection', async () => {
    const ref = createRef<EditorHandle>()
    const onWikilinkSearch = vi.fn(searchNotes)
    await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown="**Cat naps**"
        onWikilinkSearch={onWikilinkSearch}
      />,
    )
    ref.current?.setSelection({ anchor: 1, head: 13 })
    ref.current?.focus()

    await pressInsertShortcut()

    await vi.waitFor(() => {
      expect(onWikilinkSearch).toHaveBeenLastCalledWith('Cat naps')
    })
    await menu.getByText('Cat naps').click()
    expect(ref.current?.getMarkdown()).toBe('[[Cat naps]]\n')
  })

  it('inserts the selected note as [[Name]] and removes the query', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onWikilinkSearch={searchNotes} />)
    await editorRoot.click()
    await pressInsertShortcut()
    await menu.getByText('Reading list').click()

    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('[[Reading list]]')
    expect(ref.current?.getMarkdown()).not.toContain('[[\n')
  })

  it('does nothing when onWikilinkSearch is not given', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await pressInsertShortcut()
    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).not.toContain('[[')
  })
})
