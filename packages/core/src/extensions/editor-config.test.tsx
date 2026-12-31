import { returnTrue } from '@ocavue/utils'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { configuredEditor } from '../wordgard/config-fixture.ts'
import type { FileInfo } from '../wordgard/media.ts'
const root = page.locate('wg-content')
const claimFiles = returnTrue
describe('editor configuration', () => {
  it('does no work for empty or equal patches', () => {
    using fixture = configuredEditor({ markMode: 'hide', readOnly: true })
    const { editor, handle } = fixture
    const state = editor.state
    const config = handle.getOptions()
    const dispatch = vi.spyOn(editor, 'dispatch')
    handle.patchConfig({})
    handle.patchConfig(config)
    handle.patchConfig({ ...config, onFileClick: undefined })
    expect(handle.getOptions()).toBe(config)
    expect(editor.state).toBe(state)
    expect(dispatch).not.toHaveBeenCalled()
  })
  it('initializes a separate controller for editors sharing options', () => {
    const options = { markMode: 'hide' } as const
    using first = configuredEditor(options)
    using second = configuredEditor(options)
    const onFileClick = vi.fn()
    first.handle.patchConfig({ onFileClick })
    expect(first.handle.getOptions().onFileClick).toBe(onFileClick)
    expect(second.handle.getOptions().onFileClick).toBeUndefined()
  })
  it('resets configuration to the initial settings on request', () => {
    using fixture = configuredEditor({ markMode: 'hide' })
    fixture.handle.patchConfig({ markMode: 'show', onFileClick: vi.fn() })
    fixture.handle.setMarkdown('replacement')
    fixture.handle.resetConfig()
    expect(fixture.handle.getOptions().markMode).toBe('hide')
    expect(fixture.handle.getOptions().onFileClick).toBeUndefined()
  })
  it('applies configuration before mount and keeps it across a view remount', async () => {
    using fixture = configuredEditor({}, false)
    fixture.handle.patchConfig({ markMode: 'hide', readOnly: true })
    for (let i = 0; i < 2; i++) {
      document.body.append(fixture.parent)
      await expect.element(root).toHaveAttribute('data-mark-mode', 'hide')
      await expect.element(root).toHaveAttribute('contenteditable', 'false')
      fixture.parent.remove()
    }
  })
  it('updates and clears file callbacks without dispatching or refreshing the view', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const config = { resolveFileLink: claimFiles, onFileClick: first }
    using fixture = configuredEditor({
      ...config,
      initialMarkdown: '[report.pdf](assets/report.pdf)\n\nOther paragraph',
    })
    const { editor, handle } = fixture
    await userEvent.click(root.getByTestId('file-pill'))
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(root.getByText('Other paragraph'))
    const state = editor.state
    const dispatch = vi.spyOn(editor, 'dispatch')
    handle.patchConfig({ ...config, onFileClick: second })
    expect(editor.state).toBe(state)
    expect(dispatch).not.toHaveBeenCalled()
    await userEvent.click(root.getByTestId('file-pill'))
    expect(second).toHaveBeenCalledOnce()
    expect(first).toHaveBeenCalledOnce()
    await userEvent.click(root.getByText('Other paragraph'))
    handle.patchConfig({ onFileClick: undefined })
    await userEvent.click(root.getByTestId('file-pill'))
    expect(second).toHaveBeenCalledOnce()
  })

  it('uses the latest file callback for keyboard activation', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const link = 'see [report.pdf](assets/report.pdf)'
    using fixture = configuredEditor({
      resolveFileLink: claimFiles,
      onFileClick: first,
      initialMarkdown: link + ' here',
      initialSelection: { anchor: link.length + 1 },
    })
    const { editor, handle } = fixture
    handle.patchConfig({ resolveFileLink: claimFiles, onFileClick: second })
    editor.focus()
    await userEvent.keyboard('{ArrowLeft}{ControlOrMeta>}{Enter}{/ControlOrMeta}')
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith(expect.objectContaining({ href: 'assets/report.pdf' }))
  })

  it('batches display settings into one dispatch and clears explicitly undefined settings', async () => {
    using fixture = configuredEditor()
    const { editor, handle } = fixture
    const dispatch = vi.spyOn(editor, 'dispatch')
    handle.patchConfig({
      markMode: 'hide',
      readOnly: true,
      spellCheck: false,
      editorClassName: 'host-editor',
      placeholder: 'Write here',
    })
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(!editor.state.readOnly).toBe(false)
    await expect.element(root).toHaveAttribute('spellcheck', 'false')
    await expect.element(root).toHaveAttribute('data-mark-mode', 'hide')
    handle.patchConfig({
      markMode: undefined,
      readOnly: undefined,
      spellCheck: undefined,
      editorClassName: undefined,
      placeholder: undefined,
    })
    expect(!editor.state.readOnly).toBe(true)
    await expect.element(root).not.toHaveAttribute('spellcheck')
    await expect.element(root).toHaveAttribute('data-mark-mode', 'focus')
  })

  it('reads the current mode after callback-only updates', () => {
    using fixture = configuredEditor()
    const { editor, handle } = fixture
    handle.patchConfig({ markMode: 'hide' })
    expect(handle.getOptions().markMode).toBe('hide')
    const state = editor.state
    handle.patchConfig({ ...handle.getOptions(), onFileClick: vi.fn() })
    expect(editor.state).toBe(state)
    expect(handle.getOptions().markMode ?? 'focus').toBe('hide')
    handle.patchConfig({ markMode: undefined })
    expect(handle.getOptions().markMode ?? 'focus').toBe('focus')
  })

  it('keeps config changes out of undo history', async () => {
    using fixture = configuredEditor()
    const { editor, handle } = fixture
    handle.setState('hello', 'end')
    editor.focus()
    await userEvent.keyboard(' world')
    handle.patchConfig({ markMode: 'hide', resolveFileLink: claimFiles })
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    expect(editor.state.doc.textContent()).toBe('hello')
    expect(handle.getOptions().resolveFileLink).toBe(claimFiles)
    expect(handle.getOptions().markMode ?? 'focus').toBe('hide')
  })

  it('keeps callback configuration independent of transactions', () => {
    using fixture = configuredEditor({ markMode: 'hide' })
    const { editor, handle } = fixture
    const dispatch = vi.spyOn(editor, 'dispatch').mockImplementation(() => {
      throw new Error('blocked')
    })
    const onFileClick = vi.fn()
    handle.patchConfig({ onFileClick })
    expect(handle.getOptions().onFileClick).toBe(onFileClick)
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('keeps the first image resolver for existing views and reads the latest for new views', async () => {
    const firstUrl =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
    const nextUrl =
      'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'
    const resolveImageUrl = () => firstUrl
    using fixture = configuredEditor({
      resolveImageUrl,
      initialMarkdown: '![cat](photo)',
      initialSelection: 'end',
    })
    const { editor, handle } = fixture
    const image = root.getByAltText('cat')
    await expect.element(image).toHaveAttribute('src', firstUrl)
    const element = image.element()
    handle.patchConfig({ resolveImageUrl, placeholder: 'Write here' })
    expect(image.element()).toBe(element)
    const state = editor.state
    handle.patchConfig({ resolveImageUrl: () => nextUrl })
    expect(editor.state).toBe(state)
    await expect.element(image).toHaveAttribute('src', firstUrl)
    editor.focus()
    await userEvent.keyboard('{End} ![[dog](next) ')
    await expect.element(root.getByAltText('dog')).toHaveAttribute('src', nextUrl)
    await expect.element(image).toHaveAttribute('src', firstUrl)
  })

  it('gates optional typing behavior without a configuration transaction', async () => {
    using fixture = configuredEditor()
    const { editor, handle } = fixture
    editor.focus()
    const state = editor.state
    handle.patchConfig({ substitution: true })
    expect(editor.state).toBe(state)
    await userEvent.keyboard('(c) ')
    expect(editor.state.doc.textContent()).toBe('© ')
    handle.patchConfig({ substitution: undefined })
    await userEvent.keyboard('(c) ')
    expect(editor.state.doc.textContent()).toBe('© (c) ')
  })

  it('keeps the first file resolver for existing pills and reads the latest for new pills', async () => {
    const pending = Promise.withResolvers<FileInfo>()
    using fixture = configuredEditor({
      resolveFileLink: claimFiles,
      resolveFileInfo: () => pending.promise,
      initialMarkdown: '[report.pdf](assets/report.pdf)',
      initialSelection: 'end',
    })
    const { editor, handle } = fixture
    const resolveFileInfo = vi.fn(() => ({ size: 2048 }))
    const state = editor.state
    handle.patchConfig({ resolveFileLink: claimFiles, resolveFileInfo })
    expect(editor.state).toBe(state)
    pending.resolve({ size: 1024 })
    const sizes = root.getByTestId('file-pill-size')
    await expect.element(sizes.first()).toHaveTextContent('1 KB')
    expect(resolveFileInfo).not.toHaveBeenCalled()
    editor.focus()
    await userEvent.keyboard('{End} [[next.pdf](assets/next.pdf) ')
    await expect.element(sizes.last()).toHaveTextContent('2 KB')
    await expect.element(sizes.first()).toHaveTextContent('1 KB')
    expect(resolveFileInfo).toHaveBeenCalledWith('assets/next.pdf')
  })

  it('keeps host settings independent of optional extensions', () => {
    using fixture = configuredEditor()
    const remove = fixture.handle.install([])
    remove()
    fixture.handle.patchConfig({ markMode: 'hide' })
    expect(fixture.handle.getOptions().markMode).toBe('hide')
  })
})

it('updates the placeholder and callbacks in a mounted editor', async () => {
  using fixture = configuredEditor({ placeholder: 'Initial' })
  const onDocChange = vi.fn()
  const onSearchChange = vi.fn()
  fixture.handle.patchConfig({
    placeholder: (state) => String(state.doc.length),
    onDocChange,
    onSearchChange,
  })
  await expect.element(page.locate('wg-placeholder')).toHaveTextContent('2')
  fixture.editor.focus()
  await userEvent.keyboard('hello')
  expect(onDocChange).toHaveBeenCalled()
  fixture.handle.patchConfig({ searchQuery: 'hello' })
  expect(onSearchChange).toHaveBeenLastCalledWith({ active: 1, total: 1 })
})

it('restores a table cell selection from saved state', () => {
  using fixture = configuredEditor({ initialMarkdown: '| A | B |\n|---|---|\n| C | D |' })
  const { handle } = fixture
  handle.setSelection({ type: 'cell', anchor: 2, head: 2 })
  const saved = handle.getState()
  expect(saved[1].type).toBe('cell')
  handle.setSelection('start')
  handle.setState(...saved)
  expect(handle.getState()).toEqual(saved)
})

it('enables the wikilink keyboard shortcut on a mounted editor', async () => {
  using fixture = configuredEditor({ initialMarkdown: 'word' })
  fixture.handle.patchConfig({ wikilinkEnabled: true })
  fixture.editor.focus()
  fixture.handle.setSelection({ anchor: 1, head: 5 })
  await userEvent.keyboard('{ControlOrMeta>}{Shift>}k{/Shift}{/ControlOrMeta}')
  expect(fixture.handle.getMarkdown()).toBe('[[word\n')
})

it('shows task and image controls without transitions under reduced motion', async () => {
  using fixture = configuredEditor({
    initialMarkdown: '- [ ] task\n\n![photo](photo.png)',
    resolveImageUrl: () => {
      return 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"></svg>'
    },
  })
  fixture.editor.flush()
  for (const selector of ['.list-marker', '.md-image-resize-handle', '.md-embed-menu-button']) {
    await expect.element(page.locate(selector)).toHaveStyle({ transitionDuration: '0s' })
  }
})
