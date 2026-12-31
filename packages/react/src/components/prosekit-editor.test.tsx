import '../testing/index.ts'

import { getEditorConfig } from '@meowdown/core'
import { noop } from '@ocavue/utils'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-react'
import { page, userEvent } from 'vitest/browser'
import type { Node } from 'wordgard/doc'

import { ProseKitEditor } from './prosekit-editor.tsx'
import type { EditorHandle } from './types.ts'

const pmRoot = page.locate('.ProseMirror')

function getBlockText(node: Node): string {
  return node.isPlot ? node.textContent() : ''
}

describe('ProseKitEditor', () => {
  it('mounts a ProseMirror editor with the default content', async () => {
    const screen = await render(<ProseKitEditor initialMarkdown="Hello World!" />)
    await expect.element(screen.getByText('Hello World!')).toBeInTheDocument()
  })

  it('applies the mark mode', async () => {
    const screen = await render(<ProseKitEditor markMode="hide" initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'hide')
  })

  it('switches the mark mode when the prop changes', async () => {
    const screen = await render(<ProseKitEditor markMode="hide" initialMarkdown="Hello" />)
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'hide')
    await screen.rerender(<ProseKitEditor markMode="show" initialMarkdown="Hello" />)
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('keeps the mark mode across undo', async () => {
    const screen = await render(<ProseKitEditor markMode="hide" initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    await pmRoot.click()
    await userEvent.keyboard('abc')
    await screen.rerender(<ProseKitEditor markMode="show" initialMarkdown="Hello" />)
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'show')

    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('notifies onDocChange and serializes markdown via the handle', async () => {
    const onDocChange = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <ProseKitEditor ref={ref} initialMarkdown="# Title" onDocChange={onDocChange} />,
    )
    await expect.element(screen.getByText('Title')).toBeInTheDocument()

    await pmRoot.click()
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
        <ProseKitEditor ref={ref} initialMarkdown="Hello" onDocChange={onDocChange} />,
      )
      await expect.element(screen.getByText('Hello')).toBeInTheDocument()

      await pmRoot.click()
      await userEvent.keyboard('abc')

      await vi.waitFor(() => {
        expect(reportErrorSpy).toHaveBeenCalledWith(error)
      })
      await expect.element(pmRoot).toHaveTextContent('Helloabc')
      expect(ref.current?.getMarkdown()).toContain('abc')
    } finally {
      reportErrorSpy.mockRestore()
    }
  })

  it('round-trips a node selection through getState and setState', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<ProseKitEditor ref={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setState(undefined, { type: 'node', anchor: 0, head: 0 })
    await expect.element(page.locate('.wg-selected-node')).toBeInTheDocument()
    const state = ref.current?.getState()
    expect(state?.[1].type).toBe('node')

    ref.current?.setState(state?.[0], state?.[1])
    expect(ref.current?.getState()[1].type).toBe('node')
  })

  it('falls back to a text selection for an invalid selection hint', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<ProseKitEditor ref={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setState(undefined, { type: 'bogus', anchor: 1, head: 3 })
    expect(ref.current?.getState()[1]).toMatchObject({ type: 'text', anchor: 1, head: 3 })
  })

  it('keeps undo history across setMarkdown', async () => {
    const ref = createRef<EditorHandle>()
    const screen = await render(<ProseKitEditor ref={ref} initialMarkdown="Hello" />)
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()

    ref.current?.setMarkdown('World')
    await expect.element(screen.getByText('World')).toBeInTheDocument()

    await pmRoot.click()
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    await expect.element(screen.getByText('Hello')).toBeInTheDocument()
  })

  it('keeps a leading empty block when the host echoes unchanged Markdown', async () => {
    const ref = createRef<EditorHandle>()
    await render(
      <ProseKitEditor ref={ref} markMode="hide" initialMarkdown={'**Links**\n\n- aiforui.dev'} />,
    )

    const handle = ref.current
    const editor = handle?.getEditor()
    if (!handle || !editor) throw new Error('editor not mounted')
    handle.setSelection('start')
    handle.focus()
    await userEvent.keyboard('{Enter}')
    expect(editor.state.doc.content[0].type.name).toBe('paragraph')
    expect(editor.state.doc.content[0].length).toBe(2)
    expect(getBlockText(editor.state.doc.content[1])).toBe('**Links**')
    expect(editor.state.sel.from.parent.node).toBe(editor.state.doc.content[1])
    expect(editor.state.selection.from).toBe(3)

    // A controlled host commonly persists getMarkdown() and echoes it through
    // setMarkdown(). Edge-only blank blocks have no Markdown representation,
    // so replacing the whole document here would drop the block and map its
    // caret to the end of the note.
    const markdown = handle.getMarkdown().trimEnd()
    handle.setMarkdown(markdown)

    expect(editor.state.doc.content[0].type.name).toBe('paragraph')
    expect(editor.state.doc.content[0].length).toBe(2)
    expect(getBlockText(editor.state.doc.content[1])).toBe('**Links**')
    expect(editor.state.sel.from.parent.node).toBe(editor.state.doc.content[1])
    expect(editor.state.selection.from).toBe(3)
  })

  it('fires onDocChange for insertMarkdown, unlike setMarkdown', async () => {
    const onDocChange = vi.fn()
    const ref = createRef<EditorHandle>()
    const screen = await render(
      <ProseKitEditor ref={ref} initialMarkdown="Hello" onDocChange={onDocChange} />,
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
      <ProseKitEditor
        ref={ref}
        initialMarkdown={'about #cats\n\nOther paragraph'}
        onTagClick={first}
      />,
    )
    await userEvent.click(pmRoot.getByText('#cats'))
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(pmRoot.getByText('Other paragraph'))
    const editor = ref.current?.getEditor()
    expect(editor).toBeDefined()
    const { doc, selection } = editor!.state
    await screen.rerender(
      <ProseKitEditor
        ref={ref}
        initialMarkdown={'about #cats\n\nOther paragraph'}
        onTagClick={second}
      />,
    )
    await vi.waitFor(() => {
      expect(editor && getEditorConfig(editor.state).onTagClick).toBe(second)
    })
    // The configuration is a part of the editor state, so compare the
    // document and the selection.
    expect(editor?.state.doc).toBe(doc)
    expect(editor?.state.selection.eq(selection)).toBe(true)
    await userEvent.click(pmRoot.getByText('#cats'))
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
  })
})

describe('the first caret position', () => {
  it('is in the first cell when the document starts with a table', async () => {
    const ref = createRef<EditorHandle>()
    const markdown = '| a | b |\n| --- | --- |\n| c | d |\n\nx\n'
    await render(<ProseKitEditor ref={ref} markMode="hide" initialMarkdown={markdown} />)
    ref.current?.focus()
    await userEvent.keyboard('q')
    await expect
      .poll(() => ref.current?.getMarkdown())
      .toBe('| qa | b |\n| --- | --- |\n| c | d |\n\nx\n')
  })
})
