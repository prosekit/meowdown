import { returnTrue } from '@ocavue/utils'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { GardState } from 'wordgard/state'

import { createEditor } from '../editor/editor.ts'
import { setupFixture } from '../testing/index.ts'

import type { EditorConfig } from './editor-config-types.ts'
import { getEditorConfig, updateEditorConfig } from './editor-config.ts'
import { defineEditorExtension } from './extension.ts'
import type { FileInfo } from './file-view.ts'
import { getMarkMode } from './mark-mode-config.ts'
import { SCHEMA_ELEMENTS } from './schema.ts'

const pmRoot = page.locate('.ProseMirror')
const claimFiles = returnTrue

describe('editor configuration', () => {
  it('does no work for empty or equal patches', () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide', readOnly: true } })
    const { editor } = fixture
    const state = editor.state
    const config = getEditorConfig(state)
    const dispatch = vi.spyOn(editor.view, 'dispatch')
    updateEditorConfig(editor, {})
    updateEditorConfig(editor, config)
    updateEditorConfig(editor, { ...config, onFileClick: undefined })
    expect(getEditorConfig(editor.state)).toBe(config)
    expect(editor.state).toBe(state)
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('keeps a separate configuration for editors sharing an extension', () => {
    const extension = defineEditorExtension({ markMode: 'hide' })
    const first = createEditor({ extension })
    const second = createEditor({ extension })
    const onFileClick = vi.fn()
    updateEditorConfig(first, { markMode: 'hide', onFileClick })
    expect(getEditorConfig(first.state).onFileClick).toBe(onFileClick)
    expect(getEditorConfig(second.state).onFileClick).toBeUndefined()
  })

  it('reinitializes configuration when setDoc creates a new state', () => {
    const editor = createEditor({ extension: defineEditorExtension({ markMode: 'hide' }) })
    updateEditorConfig(editor, { markMode: 'show', onFileClick: vi.fn() })
    editor.setDoc(editor.nodes.doc(editor.nodes.paragraph('replacement')))
    expect(getEditorConfig(editor.state).markMode).toBe('hide')
    expect(getEditorConfig(editor.state).onFileClick).toBeUndefined()
    expect(getMarkMode(editor.state)).toBe('hide')
  })

  it('applies configuration before mount and keeps it across a view remount', () => {
    using fixture = setupFixture({ mount: false })
    const { editor } = fixture
    updateEditorConfig(editor, { markMode: 'hide', readOnly: true })
    const container = document.createElement('div')
    document.body.appendChild(container)
    try {
      editor.mount(container)
      expect(editor.view.editable).toBe(false)
      expect(getMarkMode(editor.state)).toBe('hide')
      editor.unmount()
      editor.mount(container)
      expect(editor.view.editable).toBe(false)
      expect(getMarkMode(editor.state)).toBe('hide')
    } finally {
      editor.unmount()
      container.remove()
    }
  })

  it('updates and clears file callbacks without redrawing the file pill', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const config: EditorConfig = { resolveFileLink: claimFiles, onFileClick: first }
    using fixture = setupFixture({ extensionOptions: config })
    const { editor, n } = fixture
    fixture.set(
      n.doc(n.paragraph('[report.pdf](assets/report.pdf)'), n.paragraph('Other paragraph')),
    )
    await userEvent.click(pmRoot.getByTestId('file-pill'))
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(pmRoot.getByText('Other paragraph'))
    const pill = pmRoot.getByTestId('file-pill').element()
    updateEditorConfig(editor, { ...config, onFileClick: second })
    editor.view.flush()
    expect(pmRoot.getByTestId('file-pill').element()).toBe(pill)
    await userEvent.click(pmRoot.getByTestId('file-pill'))
    expect(second).toHaveBeenCalledOnce()
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(pmRoot.getByText('Other paragraph'))
    updateEditorConfig(editor, { onFileClick: undefined })
    await userEvent.click(pmRoot.getByTestId('file-pill'))
    expect(second).toHaveBeenCalledOnce()
  })

  it('uses the latest file callback for keyboard activation', async () => {
    const first = vi.fn()
    const second = vi.fn()
    using fixture = setupFixture({
      extensionOptions: { resolveFileLink: claimFiles, onFileClick: first },
    })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('see [report.pdf](assets/report.pdf)<a> here')))
    updateEditorConfig(editor, { resolveFileLink: claimFiles, onFileClick: second })
    editor.view.focus()
    await userEvent.keyboard('{ArrowLeft}{ControlOrMeta>}{Enter}{/ControlOrMeta}')
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith(expect.objectContaining({ href: 'assets/report.pdf' }))
  })

  it('batches display settings into one dispatch and clears explicitly undefined settings', async () => {
    using fixture = setupFixture()
    const { editor } = fixture
    const dispatch = vi.spyOn(editor.view, 'dispatch')
    updateEditorConfig(editor, {
      markMode: 'hide',
      readOnly: true,
      spellCheck: false,
      editorClassName: 'host-editor',
      placeholder: 'Write here',
    })
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(editor.view.editable).toBe(false)
    await expect.element(pmRoot).toHaveAttribute('spellcheck', 'false')
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'hide')
    updateEditorConfig(editor, {
      markMode: undefined,
      readOnly: undefined,
      spellCheck: undefined,
      editorClassName: undefined,
      placeholder: undefined,
    })
    expect(editor.view.editable).toBe(true)
    await expect.element(pmRoot).not.toHaveAttribute('spellcheck')
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'focus')
  })

  it('maps the text input settings to content attributes', async () => {
    using fixture = setupFixture({
      extensionOptions: {
        writingSuggestions: false,
        autoCorrect: false,
        autoCapitalize: 'sentences',
        enterKeyHint: 'done',
        dir: 'rtl',
        lang: 'ar',
        ariaLabel: 'Note',
        editorClassName: 'host-editor',
      },
    })
    void fixture
    await expect.element(pmRoot).toHaveClass('host-editor')
    await expect.element(pmRoot).toHaveAttribute('writingsuggestions', 'false')
    await expect.element(pmRoot).toHaveAttribute('autocorrect', 'off')
    await expect.element(pmRoot).toHaveAttribute('autocapitalize', 'sentences')
    await expect.element(pmRoot).toHaveAttribute('enterkeyhint', 'done')
    await expect.element(pmRoot).toHaveAttribute('dir', 'rtl')
    await expect.element(pmRoot).toHaveAttribute('lang', 'ar')
    await expect.element(pmRoot).toHaveAttribute('aria-label', 'Note')
  })

  it('shows the placeholder only while the whole document is empty', async () => {
    using fixture = setupFixture({ extensionOptions: { placeholder: 'Write here' } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    const placeholder = page.locate('.ProseMirror .prosekit-placeholder')
    await expect.element(placeholder).toHaveAttribute('data-placeholder', 'Write here')
    updateEditorConfig(editor, { placeholder: () => 'Start again' })
    await expect.element(placeholder).toHaveAttribute('data-placeholder', 'Start again')
    editor.view.focus()
    await userEvent.keyboard('x')
    await expect.element(placeholder).not.toBeInTheDocument()
    fixture.set(n.doc(n.paragraph('text'), n.paragraph('<a>')))
    editor.view.flush()
    expect(placeholder.query()).toBeNull()
  })

  it('reads the current mode after callback-only updates', () => {
    using fixture = setupFixture()
    const { editor } = fixture
    updateEditorConfig(editor, { markMode: 'hide' })
    expect(getEditorConfig(editor.state).markMode).toBe('hide')
    updateEditorConfig(editor, { ...getEditorConfig(editor.state), onFileClick: vi.fn() })
    expect(getMarkMode(editor.state)).toBe('hide')
    updateEditorConfig(editor, { markMode: undefined })
    expect(getMarkMode(editor.state)).toBe('focus')
  })

  it('keeps config changes out of undo history', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('hello<a>')))
    editor.view.focus()
    await userEvent.keyboard(' world')
    updateEditorConfig(editor, { markMode: 'hide', resolveFileLink: claimFiles })
    editor.commands.undo()
    expect(editor.state.doc.textContent()).toBe('hello')
    expect(getEditorConfig(editor.state).resolveFileLink).toBe(claimFiles)
    expect(getMarkMode(editor.state)).toBe('hide')
  })

  it('keeps the first image resolver for existing views and reads the latest for new views', async () => {
    const firstUrl =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
    const nextUrl =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'
    const resolveImageUrl = () => firstUrl
    using fixture = setupFixture({ extensionOptions: { resolveImageUrl } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('![cat](photo)<a>')))
    const image = pmRoot.getByAltText('cat')
    await expect.element(image).toHaveAttribute('src', firstUrl)
    const element = image.element()
    updateEditorConfig(editor, { resolveImageUrl, placeholder: 'Write here' })
    expect(image.element()).toBe(element)
    updateEditorConfig(editor, { resolveImageUrl: () => nextUrl })
    await expect.element(image).toHaveAttribute('src', firstUrl)
    editor.view.focus()
    await userEvent.keyboard('{End} ![[dog](next) ')
    await expect.element(pmRoot.getByAltText('dog')).toHaveAttribute('src', nextUrl)
    await expect.element(image).toHaveAttribute('src', firstUrl)
  })

  it('gates optional typing behavior by the latest configuration', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    editor.view.focus()
    updateEditorConfig(editor, { substitution: true })
    await userEvent.keyboard('(c) ')
    expect(editor.state.doc.textContent()).toBe('© ')
    updateEditorConfig(editor, { substitution: undefined })
    await userEvent.keyboard('(c) ')
    expect(editor.state.doc.textContent()).toBe('© (c) ')
  })

  it('keeps the first file resolver for existing pills and reads the latest for new pills', async () => {
    const pending = Promise.withResolvers<FileInfo>()
    using fixture = setupFixture({
      extensionOptions: { resolveFileLink: claimFiles, resolveFileInfo: () => pending.promise },
    })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('[report.pdf](assets/report.pdf)<a>')))
    const resolveFileInfo = vi.fn(() => ({ size: 2048 }))
    updateEditorConfig(editor, { resolveFileLink: claimFiles, resolveFileInfo })
    pending.resolve({ size: 1024 })
    const sizes = pmRoot.getByTestId('file-pill-size')
    await expect.element(sizes.first()).toHaveTextContent('1 KB')
    expect(resolveFileInfo).not.toHaveBeenCalled()
    editor.view.focus()
    await userEvent.keyboard('{End} [[next.pdf](assets/next.pdf) ')
    await expect.element(sizes.last()).toHaveTextContent('2 KB')
    await expect.element(sizes.first()).toHaveTextContent('1 KB')
    expect(resolveFileInfo).toHaveBeenCalledWith('assets/next.pdf')
  })

  // TODO: `updateEditorConfig` dispatches a transaction even without the
  // configuration field. Make this a normal test once it returns early.
  it.fails('ignores updates when the configuration extension is absent', () => {
    const editor = createEditor({ extension: GardState.schemaElement.of(SCHEMA_ELEMENTS) })
    const state = editor.state
    updateEditorConfig(editor, { markMode: 'hide' })
    expect(editor.state).toBe(state)
    expect(getEditorConfig(editor.state).markMode).toBeUndefined()
  })
})
