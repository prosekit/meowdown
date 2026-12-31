import '../testing/index.ts'

import { noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'

import { MarkdownEditor } from './wordgard-editor.tsx'
import type { EditorHandle } from './wordgard-editor.tsx'

const editorRoot = page.locate('wg-content')

describe('MarkdownEditor', () => {
  it('mounts a Wordgard editor with the default content', async () => {
    const screen = await render(<MarkdownEditor initialMarkdown="Hello World!" />)
    await expect.element(screen.getByText('Hello World!')).toBeInTheDocument()
  })

  it('applies the mark mode', async () => {
    const screen = await render(<MarkdownEditor mode="hide" initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'hide')
  })

  it('switches the mark mode when the prop changes', async () => {
    const screen = await render(<MarkdownEditor mode="hide" initialMarkdown="Hello" />)
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'hide')
    await screen.rerender(<MarkdownEditor mode="show" initialMarkdown="Hello" />)
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('keeps the mark mode across undo', async () => {
    const screen = await render(<MarkdownEditor mode="hide" initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    await editorRoot.click()
    await userEvent.keyboard('abc')
    await screen.rerender(<MarkdownEditor mode="show" initialMarkdown="Hello" />)
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'show')

    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('notifies onDocChange and serializes markdown via the handle', async () => {
    const onDocChange = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="# Title" onDocChange={onDocChange} />,
    )
    await expect.element(screen.getByText('Title')).toBeInTheDocument()

    await editorRoot.click()
    await userEvent.keyboard('abc')

    await vi.waitFor(() => {
      expect(onDocChange).toHaveBeenCalled()
    })
    const markdown = ref.current?.getMarkdown() ?? ''
    expect(markdown).toContain('abc')
    expect(markdown.startsWith('# ')).toBe(true)
  })

  it('reports a throwing onDocChange and keeps the editor editable', async () => {
    const error = new Error('onDocChange failed')
    const onDocChange = vi.fn(() => {
      throw error
    })
    const reportErrorSpy = vi.spyOn(globalThis, 'reportError').mockImplementation(noop)
    try {
      const ref = createRef<EditorHandle>()
      const screen = await render(
        <MarkdownEditor handleRef={ref} initialMarkdown="Hello" onDocChange={onDocChange} />,
      )
      await expect.element(screen.getByText('Hello')).toBeInTheDocument()

      await editorRoot.click()
      await userEvent.keyboard('abc')

      await vi.waitFor(() => {
        expect(reportErrorSpy).toHaveBeenCalledWith(error)
      })
      await expect.element(editorRoot).toHaveTextContent('Helloabc')
      expect(ref.current?.getMarkdown()).toContain('abc')
    } finally {
      reportErrorSpy.mockRestore()
    }
  })

  it('round-trips a node selection through getState and setState', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setState(undefined, { type: 'node', anchor: 0, head: 0 })
    expect(ref.current?.getEditor().state.selection.empty).toBe(false)
    const state = ref.current?.getState()
    expect(state?.[1].type).toBe('node')

    ref.current?.setState(state?.[0], state?.[1])
    expect(ref.current?.getState()[1].type).toBe('node')
  })

  it('falls back to a text selection for an invalid selection hint', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setState(undefined, { type: 'bogus', anchor: 1, head: 3 })
    expect(ref.current?.getState()[1]).toMatchObject({ type: 'text', anchor: 1, head: 3 })
  })

  it('keeps undo history across setMarkdown', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<MarkdownEditor handleRef={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setMarkdown('World')
    await expect.element(screen.getByText('World')).toBeInTheDocument()

    await editorRoot.click()
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
  })

  it('keeps a leading empty block when the host echoes unchanged Markdown', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <MarkdownEditor handleRef={ref} mode="hide" initialMarkdown={'**Links**\n\n- aiforui.dev'} />,
    )

    const handle = ref.current
    const editor = handle?.getEditor()
    if (!handle || !editor) throw new Error('editor not mounted')
    handle.setSelection('start')
    handle.focus()
    await userEvent.keyboard('{Enter}')
    expect(editor.state.doc.content[0].type.name).toBe('Paragraph')
    expect(editor.state.doc.content[0].length).toBe(2)
    expect(editor.state.doc.content[1].isPlot && editor.state.doc.content[1].textContent()).toBe(
      '**Links**',
    )
    expect(editor.state.doc.resolve(editor.state.selection.from).textblockParent?.node).toBe(
      editor.state.doc.content[1],
    )
    expect(editor.state.selection.from).toBe(3)

    // A controlled host commonly persists getMarkdown() and echoes it through
    // setMarkdown(). Edge-only blank blocks have no Markdown representation,
    // so replacing the whole document here would drop the block and map its
    // caret to the end of the note.
    const markdown = handle.getMarkdown().trimEnd()
    handle.setMarkdown(markdown)

    expect(editor.state.doc.content[0].type.name).toBe('Paragraph')
    expect(editor.state.doc.content[0].length).toBe(2)
    expect(editor.state.doc.content[1].isPlot && editor.state.doc.content[1].textContent()).toBe(
      '**Links**',
    )
    expect(editor.state.doc.resolve(editor.state.selection.from).textblockParent?.node).toBe(
      editor.state.doc.content[1],
    )
    expect(editor.state.selection.from).toBe(3)
  })

  it('fires onDocChange for insertMarkdown, unlike setMarkdown', async () => {
    const onDocChange = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor handleRef={ref} initialMarkdown="Hello" onDocChange={onDocChange} />,
    )
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setMarkdown('World')
    ref.current?.setSelection('end')
    ref.current?.insertMarkdown('!')

    await vi.waitFor(() => {
      expect(onDocChange).toHaveBeenCalledTimes(1)
    })
    expect(ref.current?.getMarkdown()).toBe('World!\n')
  })
})

describe('reactive editor configuration', () => {
  it('updates the callback without replacing editor state', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'about #cats\n\nOther paragraph'}
        onTagClick={first}
      />,
    )
    await userEvent.click(editorRoot.getByText('#cats'))
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(editorRoot.getByText('Other paragraph'))
    const editor = ref.current?.getEditor()
    expect(editor).toBeDefined()
    const state = editor?.state
    await screen.rerender(
      <MarkdownEditor
        handleRef={ref}
        initialMarkdown={'about #cats\n\nOther paragraph'}
        onTagClick={second}
      />,
    )
    expect(editor?.state).toBe(state)
    await userEvent.click(editorRoot.getByText('#cats'))
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
  })
})
