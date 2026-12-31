import '../testing/index.ts'

import { selectedTable } from '@meowdown/core/wordgard'
import { noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { setupCollisionBoundary } from '../testing/collision-boundary.ts'

import type { SlashMenuItem } from './types.ts'
import { insertTrigger } from './wordgard-autocomplete.tsx'
import { MarkdownEditor, type EditorHandle } from './wordgard-editor.tsx'

const editorRoot = page.locate('wg-content')
const menu = page.getByTestId('slash-menu')

const LABELS = [
  'Text',
  'Heading 1',
  'Heading 2',
  'Heading 3',
  'Heading 4',
  'Blockquote',
  'Bullet list',
  'Ordered list',
  'Task list',
  'Checkbox list',
  'Code block',
  'Math',
  'Table',
  'Now',
]

describe('SlashMenu', () => {
  it('opens when typing "/" and lists the block types', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard('/')
    await expect.element(menu).toBeVisible()
    for (const label of LABELS) {
      await expect.element(menu.getByText(label, { exact: true })).toBeVisible()
    }
  })

  it('stays inside the collision boundary', async () => {
    using boundary = setupCollisionBoundary(300)
    await render(
      <div style={{ paddingTop: 200 }}>
        <MarkdownEditor collisionBoundary={boundary.element} />
      </div>,
    )
    await editorRoot.click()
    await userEvent.keyboard('/')
    await expect.element(menu).toBeVisible()
    await vi.waitFor(() => {
      const rect = menu.element().getBoundingClientRect()
      expect(rect.top).toBeGreaterThan(0)
      expect(rect.bottom).toBeLessThanOrEqual(300)
    })
  })

  it('filters the items by the query', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await userEvent.keyboard('/table')
    await expect.element(menu.getByText('Table')).toBeVisible()
    await expect.element(menu.getByText('Heading 1')).not.toBeInTheDocument()
  })

  it('matches "Heading 3" from the /h3 shorthand', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await userEvent.keyboard('/h3')
    await expect.element(menu.getByText('Heading 3', { exact: true })).toBeVisible()
    await expect.element(menu.getByText('Heading 1', { exact: true })).not.toBeInTheDocument()
    await expect.element(menu.getByText('Heading 4', { exact: true })).not.toBeInTheDocument()
  })

  it('matches "Heading 1" from the /h1 shorthand', async () => {
    await render(<MarkdownEditor />)
    await editorRoot.click()
    await userEvent.keyboard('/h1')
    await expect.element(menu.getByText('Heading 1', { exact: true })).toBeVisible()
    await expect.element(menu.getByText('Heading 3', { exact: true })).not.toBeInTheDocument()
  })

  it('applies the heading selected through the /h3 shorthand', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('/h3')
    await menu.getByText('Heading 3', { exact: true }).click()

    await expect.element(editorRoot.locate('h3')).toBeInTheDocument()
    await userEvent.keyboard('Hello')
    expect(ref.current?.getMarkdown()).toBe('### Hello\n')
  })

  it('inserts a table when Enter selects a normal single-slash command', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('/table')
    await expect.element(menu.getByText('Table')).toBeVisible()
    await userEvent.keyboard('{Enter}')

    await expect.element(menu).not.toBeInTheDocument()
    await expect.element(page.locate('wg-content table')).toBeInTheDocument()
    expect(ref.current?.getMarkdown()).not.toContain('/table')
  })

  it('closes immediately on a double slash and preserves following text on Enter', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('Name /')
    await expect.element(menu).toBeVisible()
    await userEvent.keyboard('/')
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard(' Table')
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')

    await expect.element(page.locate('wg-content table')).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toBe('Name // Table\n\n')
  })

  it('does not select a matching host template from double-slash text', async () => {
    const ref = createRef<EditorHandle>()
    const onSelect = vi.fn()
    const onSlashMenuSearch = (): SlashMenuItem[] => [{ label: 'Meeting note', onSelect }]
    await render(<MarkdownEditor handleRef={ref} onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('Name /')
    await expect.element(menu).toBeVisible()
    await userEvent.keyboard('/')
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard(' Meeting note')
    await expect.element(menu).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')

    expect(onSelect).not.toHaveBeenCalled()
    expect(ref.current?.getMarkdown()).toBe('Name // Meeting note\n\n')
  })

  it('applies the selected block type and removes the query text', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('/head')
    await menu.getByText('Heading 1').click()

    await expect.element(editorRoot.locate('h1')).toBeInTheDocument()
    await userEvent.keyboard('Hello')
    expect(ref.current?.getMarkdown()).toBe('# Hello\n')
  })

  it('turns a heading back into a paragraph', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('/head')
    await menu.getByText('Heading 1').click()
    await userEvent.keyboard('Hello /text')
    await expect.element(editorRoot.locate('h1')).toBeInTheDocument()
    await menu.getByText('Text', { exact: true }).click()

    await expect.element(editorRoot.locate('h1')).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toMatchInlineSnapshot(`
      """
      Hello 

      """
    `)
  })

  it('removes the bullet when Text is selected in a list item', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('- Buy milk /text')
    await expect.element(editorRoot.locate('[data-list-kind]')).toBeInTheDocument()
    await menu.getByText('Text', { exact: true }).click()

    await expect.element(editorRoot.locate('[data-list-kind]')).not.toBeInTheDocument()
    expect(ref.current?.getMarkdown()).toMatchInlineSnapshot(`
      """
      Buy milk 

      """
    `)
  })

  it('wraps the current block in a circle checkbox task', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('Buy milk /task')
    await menu.getByText('Task list', { exact: true }).click()

    expect(ref.current?.getMarkdown()).toContain('+ [ ] Buy milk')
  })

  it('wraps the current block in a square checkbox task', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('Buy milk /checkbox')
    await menu.getByText('Checkbox list', { exact: true }).click()

    expect(ref.current?.getMarkdown()).toContain('- [ ] Buy milk')
  })

  it('inserts a math code block', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('/math')
    await menu.getByText('Math', { exact: true }).click()

    expect(ref.current?.getMarkdown()).toBe('```math\n```\n')
  })

  it('inserts the current time in 12-hour format by default', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('/now')
    await menu.getByText('Now', { exact: true }).click()

    expect(ref.current?.getMarkdown()).toMatch(/^\d{1,2}:\d{2}(am|pm)\n$/)
  })

  it('inserts the current time in 24-hour format when timeFormat is "24"', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} timeFormat="24" />)
    await editorRoot.click()
    await userEvent.keyboard('/now')
    await menu.getByText('Now', { exact: true }).click()

    expect(ref.current?.getMarkdown()).toMatch(/^\d{2}:\d{2}\n$/)
  })

  it('attaches a selected file through the slash menu', async () => {
    const ref = createRef<EditorHandle>()
    const onFilePaste = vi.fn((file: File) => `assets/${file.name}`)
    await render(<MarkdownEditor handleRef={ref} onFilePaste={onFilePaste} />)

    const input = page.getByTestId('slash-menu-file-input').element() as HTMLInputElement
    const inputClick = vi.spyOn(input, 'click').mockImplementation(noop)
    await editorRoot.click()
    await userEvent.keyboard('Hello /attach')
    await menu.getByText('Attach file', { exact: true }).click()

    expect(inputClick).toHaveBeenCalledOnce()
    const files = new DataTransfer()
    files.items.add(new File(['%PDF'], 'report.pdf', { type: 'application/pdf' }))
    Object.defineProperty(input, 'files', { value: files.files, configurable: true })
    input.dispatchEvent(new Event('change', { bubbles: true }))

    await vi.waitFor(() => {
      expect(onFilePaste).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ name: 'report.pdf' }),
      )
      expect(ref.current?.getMarkdown()).toBe('Hello [report.pdf](assets/report.pdf)\n')
    })
  })

  it('shows host items after the built-in ones', async () => {
    const onSlashMenuSearch = (): SlashMenuItem[] => [
      { label: 'Meeting note', detail: 'Template', onSelect: noop },
      { label: 'Daily log', onSelect: noop },
    ]
    await render(<MarkdownEditor onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('/')

    await expect.element(menu.getByText('Meeting note')).toBeVisible()
    await expect.element(menu.getByText('Template')).toBeVisible()
    await expect.element(menu.getByText('Daily log')).toBeVisible()

    const text = menu.element().textContent ?? ''
    expect(text.indexOf('Now')).toBeLessThan(text.indexOf('Meeting note'))
  })

  it('supports an async host search handler', async () => {
    const onSlashMenuSearch = async (): Promise<SlashMenuItem[]> => {
      await Promise.resolve()
      return [{ label: 'Async item', onSelect: noop }]
    }
    await render(<MarkdownEditor onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('/')

    await expect.element(menu.getByText('Async item')).toBeVisible()
  })

  it('filters host items by the query like the built-in items', async () => {
    const onSlashMenuSearch = (): SlashMenuItem[] => [
      { label: 'Meeting note', onSelect: noop },
      { label: 'Daily log', onSelect: noop },
    ]
    await render(<MarkdownEditor onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('/meeting')

    await expect.element(menu.getByText('Meeting note')).toBeVisible()
    await expect.element(menu.getByText('Daily log')).not.toBeInTheDocument()
    await expect.element(menu.getByText('Heading 1')).not.toBeInTheDocument()
  })

  it('matches host-item keywords, never displaying them', async () => {
    const onSlashMenuSearch = (): SlashMenuItem[] => [
      { label: 'Meeting note', keywords: ['template'], onSelect: noop },
      { label: 'Daily log', keywords: ['template'], onSelect: noop },
      { label: 'Untagged', onSelect: noop },
    ]
    await render(<MarkdownEditor onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('/template')

    await expect.element(menu.getByText('Meeting note')).toBeVisible()
    await expect.element(menu.getByText('Daily log')).toBeVisible()
    await expect.element(menu.getByText('Untagged')).not.toBeInTheDocument()
    expect(menu.element().textContent).not.toContain('template')
  })

  it('closes the menu and calls onSelect on a host item click', async () => {
    const onSelect = vi.fn()
    const onSlashMenuSearch = (): SlashMenuItem[] => [{ label: 'Meeting note', onSelect }]
    await render(<MarkdownEditor onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('/meet')
    await menu.getByText('Meeting note').click()

    await expect.element(menu).not.toBeInTheDocument()
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('removes the typed query text before a host onSelect runs', async () => {
    const ref = createRef<EditorHandle>()
    const onSlashMenuSearch = (): SlashMenuItem[] => [
      { label: 'Meeting note', onSelect: () => ref.current?.insertMarkdown('**Agenda**') },
    ]
    await render(<MarkdownEditor handleRef={ref} onSlashMenuSearch={onSlashMenuSearch} />)
    await editorRoot.click()
    await userEvent.keyboard('Hello /meet')
    await menu.getByText('Meeting note').click()

    expect(ref.current?.getMarkdown()).toBe('Hello **Agenda**\n')
  })

  it('opens when the insertTrigger command inserts "/"', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    if (ref.current) insertTrigger(ref.current.getEditor(), '/')
    await expect.element(menu).toBeVisible()
    expect(ref.current?.getMarkdown()).toBe('/\n')
  })

  it('prefixes a space when insertTrigger runs right after a word', async () => {
    const ref = createRef<EditorHandle>()
    await render(<MarkdownEditor handleRef={ref} />)
    await editorRoot.click()
    await userEvent.keyboard('Hello')
    if (ref.current) insertTrigger(ref.current.getEditor(), '/')
    await expect.element(menu).toBeVisible()
    expect(ref.current?.getMarkdown()).toBe('Hello /\n')
  })

  it('fits inside a short viewport instead of overflowing it', async () => {
    // Shorter than the popup's natural 25rem, so the positioner's
    // viewport-fitting max-height must constrain it.
    await page.viewport(375, 300)
    try {
      await render(<MarkdownEditor />)
      await editorRoot.click()
      await userEvent.keyboard('/')
      await expect.element(menu).toBeVisible()

      await expect.poll(() => menu.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(0)
      await expect
        .poll(() => menu.element().getBoundingClientRect().bottom)
        .toBeLessThanOrEqual(300)
    } finally {
      await page.viewport(900, 600)
    }
  })

  it('omits block items inside a table cell but keeps inline items', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} initialMarkdown={'| a | b |\n| --- | --- |\n|  |  |'} />,
    )
    const handle = ref.current
    if (!handle) throw new Error('Missing editor')
    handle.setSelection({ anchor: 4 })
    const cell = selectedTable(handle.getEditor().state)?.map.cellAt(0, 1)
    if (cell == null) throw new Error('Missing first body cell')
    handle.setSelection({ anchor: cell + 2 })
    handle.focus()

    await userEvent.keyboard('/')
    await expect.element(menu).toBeVisible()
    await expect.element(menu.getByText('Now')).toBeVisible()
    for (const label of [
      'Text',
      'Heading 1',
      'Blockquote',
      'Bullet list',
      'Code block',
      'Math',
      'Table',
    ]) {
      await expect.element(menu.getByText(label)).not.toBeInTheDocument()
    }
  })
})
