import { returnTrue } from '@ocavue/utils'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { GardState } from 'wordgard/state'

import { createEditor } from '../editor.ts'
import { MEOWDOWN_SCHEMA_ELEMENTS } from '../schema/index.ts'
import { createNodeBuilders } from '../testing/headless.ts'
import { setupFixture } from '../testing/index.ts'

import { getEditorConfig } from './editor-config-getter.ts'
import type { EditorConfig } from './editor-config-types.ts'
import { updateEditorConfig } from './editor-config.ts'
import { defineEditorExtension } from './extension.ts'
import type { FileInfo } from './file-view.ts'
import { getMarkMode } from './mark-mode-config.ts'

const pmRoot = page.locate('.meowdown-content')
const claimFiles = returnTrue

describe('editor configuration', () => {
  it('does no work for empty or equal patches', () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide', readOnly: true } })
    const { editor, wg } = fixture
    const state = editor.state
    const config = getEditorConfig(state)
    const dispatch = vi.spyOn(wg, 'dispatch')
    updateEditorConfig(editor, {})
    updateEditorConfig(editor, config)
    updateEditorConfig(editor, { ...config, onFileClick: undefined })
    expect(getEditorConfig(editor.state)).toBe(config)
    expect(editor.state).toBe(state)
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('initializes a separate controller for editors sharing an extension', () => {
    const extension = defineEditorExtension({ markMode: 'hide' })
    const first = createEditor({ extension })
    const second = createEditor({ extension })
    const onFileClick = vi.fn()
    updateEditorConfig(first, { markMode: 'hide', onFileClick })
    expect(getEditorConfig(first.state).onFileClick).toBe(onFileClick)
    expect(getEditorConfig(second.state).onFileClick).toBeUndefined()
  })

  it('applies configuration before mount and keeps it across a view remount', () => {
    using fixture = setupFixture({ mount: false })
    const { editor } = fixture
    updateEditorConfig(editor, { markMode: 'hide', readOnly: true })
    const container = document.createElement('div')
    document.body.appendChild(container)
    try {
      editor.mount(container)
      expect(editor.state.readOnly).toBe(true)
      expect(getMarkMode(editor.state)).toBe('hide')
      editor.unmount()
      editor.mount(container)
      expect(editor.state.readOnly).toBe(true)
      expect(getMarkMode(editor.state)).toBe('hide')
    } finally {
      editor.unmount()
      container.remove()
    }
  })

  it('updates and clears file callbacks without dispatching or refreshing the view', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const config: EditorConfig = { resolveFileLink: claimFiles, onFileClick: first }
    using fixture = setupFixture({ extensionOptions: config })
    const { editor, n, wg } = fixture
    fixture.set(
      n.doc(n.paragraph('[report.pdf](assets/report.pdf)'), n.paragraph('Other paragraph')),
    )
    await userEvent.click(pmRoot.getByTestId('file-pill'))
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(pmRoot.getByText('Other paragraph'))
    const state = editor.state
    const dispatch = vi.spyOn(wg, 'dispatch')
    updateEditorConfig(editor, { ...config, onFileClick: second })
    expect(editor.state).toBe(state)
    expect(dispatch).not.toHaveBeenCalled()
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
    const { editor, n, wg } = fixture
    fixture.set(n.doc(n.paragraph('see [report.pdf](assets/report.pdf)<a> here')))
    updateEditorConfig(editor, { resolveFileLink: claimFiles, onFileClick: second })
    wg.focus()
    await userEvent.keyboard('{ArrowLeft}{ControlOrMeta>}{Enter}{/ControlOrMeta}')
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith(expect.objectContaining({ href: 'assets/report.pdf' }))
  })

  it('batches display settings into one dispatch and clears explicitly undefined settings', async () => {
    using fixture = setupFixture()
    const { editor, wg } = fixture
    const dispatch = vi.spyOn(wg, 'dispatch')
    updateEditorConfig(editor, {
      markMode: 'hide',
      readOnly: true,
      spellCheck: false,
      editorClassName: 'host-editor',
      placeholder: 'Write here',
    })
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(editor.state.readOnly).toBe(true)
    await expect.element(pmRoot).toHaveAttribute('spellcheck', 'false')
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'hide')
    updateEditorConfig(editor, {
      markMode: undefined,
      readOnly: undefined,
      spellCheck: undefined,
      editorClassName: undefined,
      placeholder: undefined,
    })
    expect(editor.state.readOnly).toBe(false)
    await expect.element(pmRoot).not.toHaveAttribute('spellcheck')
    await expect.element(pmRoot).toHaveAttribute('data-mark-mode', 'focus')
  })

  it('reads the current mode after callback-only updates', () => {
    using fixture = setupFixture()
    const { editor } = fixture
    updateEditorConfig(editor, { markMode: 'hide' })
    expect(getEditorConfig(editor.state).markMode).toBe('hide')
    const state = editor.state
    updateEditorConfig(editor, { ...getEditorConfig(state), onFileClick: vi.fn() })
    expect(editor.state).toBe(state)
    expect(getMarkMode(editor.state)).toBe('hide')
    updateEditorConfig(editor, { markMode: undefined })
    expect(getMarkMode(editor.state)).toBe('focus')
  })

  it('keeps config changes out of undo history', async () => {
    using fixture = setupFixture()
    const { editor, n, wg } = fixture
    fixture.set(n.doc(n.paragraph('hello<a>')))
    wg.focus()
    await userEvent.keyboard(' world')
    updateEditorConfig(editor, { markMode: 'hide', resolveFileLink: claimFiles })
    editor.commands.undo()
    expect(editor.state.doc.textContent()).toBe('hello')
    expect(getEditorConfig(editor.state).resolveFileLink).toBe(claimFiles)
    expect(getMarkMode(editor.state)).toBe('hide')
  })

  it('stores configuration independently of transaction filtering', () => {
    using fixture = setupFixture()
    const { editor } = fixture
    editor.use(GardState.readOnly.of(true))
    const state = editor.state
    updateEditorConfig(editor, { markMode: 'hide', onFileClick: vi.fn() })
    expect(editor.state).toBe(state)
    expect(getEditorConfig(editor.state).markMode).toBe('hide')
    expect(getMarkMode(editor.state)).toBe('hide')
  })

  it('keeps the first image resolver for existing views and reads the latest for new views', async () => {
    const firstUrl =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
    const nextUrl =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'
    const resolveImageUrl = () => firstUrl
    using fixture = setupFixture({ extensionOptions: { resolveImageUrl } })
    const { editor, n, wg } = fixture
    fixture.set(n.doc(n.paragraph('![cat](photo)<a>')))
    const image = pmRoot.getByAltText('cat')
    await expect.element(image).toHaveAttribute('src', firstUrl)
    const element = image.element()
    updateEditorConfig(editor, { resolveImageUrl, placeholder: 'Write here' })
    expect(image.element()).toBe(element)
    const state = editor.state
    updateEditorConfig(editor, { resolveImageUrl: () => nextUrl })
    expect(editor.state).toBe(state)
    await expect.element(image).toHaveAttribute('src', firstUrl)
    wg.focus()
    await userEvent.keyboard('{End} ![[dog](next) ')
    await expect.element(pmRoot.getByAltText('dog')).toHaveAttribute('src', nextUrl)
    await expect.element(image).toHaveAttribute('src', firstUrl)
  })

  it('gates optional typing behavior without a configuration transaction', async () => {
    using fixture = setupFixture()
    const { editor, n, wg } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    wg.focus()
    const state = editor.state
    updateEditorConfig(editor, { substitution: true })
    expect(editor.state).toBe(state)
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
    const { editor, n, wg } = fixture
    fixture.set(n.doc(n.paragraph('[report.pdf](assets/report.pdf)<a>')))
    const resolveFileInfo = vi.fn(() => ({ size: 2048 }))
    const state = editor.state
    updateEditorConfig(editor, { resolveFileLink: claimFiles, resolveFileInfo })
    expect(editor.state).toBe(state)
    pending.resolve({ size: 1024 })
    const sizes = pmRoot.getByTestId('file-pill-size')
    await expect.element(sizes.first()).toHaveTextContent('1 KB')
    expect(resolveFileInfo).not.toHaveBeenCalled()
    wg.focus()
    await userEvent.keyboard('{End} [[next.pdf](assets/next.pdf) ')
    await expect.element(sizes.last()).toHaveTextContent('2 KB')
    await expect.element(sizes.first()).toHaveTextContent('1 KB')
    expect(resolveFileInfo).toHaveBeenCalledWith('assets/next.pdf')
  })

  it('ignores updates when the configuration extension is absent', () => {
    const editor = createEditor({
      extension: GardState.schemaElement.of(MEOWDOWN_SCHEMA_ELEMENTS),
    })
    const n = createNodeBuilders(editor.schema)
    editor.setContent(n.doc(n.paragraph('plain')))
    const state = editor.state
    updateEditorConfig(editor, { markMode: 'hide' })
    expect(editor.state).toBe(state)
    expect(getEditorConfig(editor.state).markMode).toBeUndefined()
  })
})
