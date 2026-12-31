import '../testing/index.ts'

import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import type { TagItem } from './types.ts'
import { MarkdownEditor, type EditorHandle } from './wordgard-editor.tsx'

const editorRoot = page.locate('wg-content')
const menu = page.getByTestId('tag-menu')

const TAGS: TagItem[] = [
  { tag: 'art' },
  { tag: 'book' },
  { tag: 'food' },
  { tag: 'movie' },
  { tag: 'music' },
]

function searchTags(query: string): TagItem[] {
  return TAGS.filter((item) => item.tag.includes(query))
}

describe('TagMenu', () => {
  it('keeps typing after the space inserted by tag completion', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onTagSearch={searchTags} />)
    ref.current?.focus()
    await userEvent.keyboard('#mu')
    await expect.element(menu.getByText('#music')).toBeVisible()
    await userEvent.keyboard('{Enter}')
    expect(ref.current?.getMarkdown()).toBe('#music \n')
    await userEvent.keyboard('go')
    expect(ref.current?.getMarkdown()).toBe('#music go\n')
  })

  it('opens when typing "#" followed by text and lists the matching tags', async () => {
    await render(<MarkdownEditor onTagSearch={searchTags} />)
    await editorRoot.click()
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard('#m')
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('#movie')).toBeVisible()
    await expect.element(menu.getByText('#music')).toBeVisible()
    await expect.element(menu.getByText('#book')).not.toBeInTheDocument()
  })

  it('opens in a single-paragraph editor', async () => {
    await render(<MarkdownEditor singleParagraph onTagSearch={searchTags} />)
    await editorRoot.click()
    await userEvent.keyboard('#m')
    await expect.element(menu).toBeVisible()
  })

  it('does not open while typing a heading', async () => {
    await render(<MarkdownEditor onTagSearch={searchTags} />)
    await editorRoot.click()
    await userEvent.keyboard('# Title')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('supports async onTagSearch and shows a loading state', async () => {
    // Deferred promise keeps the pending window deterministic (a setTimeout
    // delay could resolve before the loading assertion runs).
    let resolve!: (items: TagItem[]) => void
    const asyncSearch = () => {
      return new Promise<TagItem[]>((r) => {
        resolve = r
      })
    }
    await render(<MarkdownEditor onTagSearch={asyncSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('#bo')
    await expect.element(menu.getByText('Loading...')).toBeVisible()
    resolve([{ tag: 'book' }])
    await expect.element(menu.getByText('#book')).toBeVisible()
  })

  it('shows label and detail, inserts the tag, and runs onSelect', async () => {
    const ref = createRef<EditorHandle>()
    const onSelect = vi.fn()
    const richSearch = (): TagItem[] => [
      { tag: 'movie', label: '🎬 movie', detail: '3 notes', onSelect },
    ]
    await render(<MarkdownEditor handleRef={ref} onTagSearch={richSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('#mo')
    await expect.element(menu.getByText('🎬 movie')).toBeVisible()
    await expect.element(menu.getByText('3 notes')).toBeVisible()

    await menu.getByText('🎬 movie').click()
    expect(ref.current?.getMarkdown()).toContain('#movie')
    expect(onSelect).toHaveBeenCalled()
  })

  it('inserts the selected tag as text and removes the query', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} onTagSearch={searchTags} />)
    await editorRoot.click()
    await userEvent.keyboard('Hello #mo')
    await menu.getByText('#movie').click()

    await expect.element(menu).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toContain('Hello #movie')
    expect(ref.current?.getMarkdown()).not.toContain('#mo ')
  })

  it('renders no tag menu when onTagSearch is not given', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await userEvent.keyboard('#m')
    await expect.element(menu).not.toBeInTheDocument()
  })

  it('passes onTagSearch through <MarkdownEditor>', async () => {
    await render(<MarkdownEditor onTagSearch={searchTags} />)
    await editorRoot.click()
    await userEvent.keyboard('#a')
    await expect.element(menu.getByText('#art')).toBeVisible()
  })
})
