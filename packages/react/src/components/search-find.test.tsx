import '../testing/index.ts'

import type { SearchStatus } from '@meowdown/core'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import { MarkdownEditor } from './editor.tsx'
import type { EditorHandle } from './types.ts'

const pmRoot = page.locate('.meowdown-content')
const activeMatch = pmRoot.locate('.meowdown-search-match-active')

describe('MarkdownEditor search and find', () => {
  it('highlights matches, reports search status, and navigates with findNext and findPrevious', async () => {
    const handleRef = createRef<EditorHandle>()
    const onSearchChange = vi.fn<(status: SearchStatus) => void>()

    const screen = await render(
      <MarkdownEditor
        handleRef={handleRef}
        initialMarkdown="alpha beta alpha gamma alpha"
        searchQuery=""
        onSearchChange={onSearchChange}
      />,
    )

    await screen.rerender(
      <MarkdownEditor
        handleRef={handleRef}
        initialMarkdown="alpha beta alpha gamma alpha"
        searchQuery="alpha"
        onSearchChange={onSearchChange}
      />,
    )

    await expect.element(activeMatch).toBeVisible()
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ total: 3, active: 1 })
    })
    expect(handleRef.current?.getSelectedText()).toBe('alpha')

    handleRef.current?.findNext()
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ total: 3, active: 2 })
    })

    handleRef.current?.findNext()
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ total: 3, active: 3 })
    })

    // Wraps from last match back to the first.
    handleRef.current?.findNext()
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ total: 3, active: 1 })
    })

    // Wraps backwards from first match to the last.
    handleRef.current?.findPrevious()
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ total: 3, active: 3 })
    })

    await screen.rerender(
      <MarkdownEditor
        handleRef={handleRef}
        initialMarkdown="alpha beta alpha gamma alpha"
        searchQuery=""
        onSearchChange={onSearchChange}
      />,
    )

    await expect.element(activeMatch).not.toBeInTheDocument()
    await vi.waitFor(() => {
      expect(onSearchChange).toHaveBeenLastCalledWith({ total: 0, active: 0 })
    })
  })
})
