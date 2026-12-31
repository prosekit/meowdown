import { writeClipboard } from '@meowdown/vitest/clipboard'
import { dropFiles } from '@meowdown/vitest/file-events'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { updateEditorConfig } from './editor-config.ts'
import type { EditorExtensionOptions } from './extension.ts'

function setupReadOnly(markdown: string, options?: EditorExtensionOptions): Fixture {
  const fixture = setupFixture({ extensionOptions: { ...options, readOnly: true } })
  fixture.set(markdownToDoc(markdown))
  fixture.view.dispatch({ selection: GardSelection.atEnd(fixture.state) })
  fixture.view.focus()
  return fixture
}

async function createPNG(): Promise<Blob> {
  const canvas = new OffscreenCanvas(1, 1)
  canvas.getContext('2d')
  return await canvas.convertToBlob({ type: 'image/png' })
}

describe('read-only editor', () => {
  it('ignores Shift-Enter', async () => {
    using fixture = setupReadOnly('one')
    await userEvent.keyboard('{Shift>}{Enter}{/Shift}')
    expect(docToMarkdown(fixture.doc)).toBe('one\n')
  })

  it('ignores typed text and substitutions', async () => {
    using fixture = setupReadOnly('a -', { substitution: true })
    await userEvent.keyboard('>')
    expect(docToMarkdown(fixture.doc)).toBe('a -\n')
  })

  it('ignores the list keys', async () => {
    using fixture = setupReadOnly('- one\n- two')
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard('{Tab}')
    await userEvent.keyboard('{Backspace}')
    await userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
    expect(docToMarkdown(fixture.doc)).toBe('- one\n- two\n')
  })

  it('ignores a paste of plain text', async () => {
    using fixture = setupReadOnly('one')
    await writeClipboard({ 'text/plain': 'two' })
    await userEvent.paste()
    expect(docToMarkdown(fixture.doc)).toBe('one\n')
  })

  it('neither saves nor inserts a dropped file', () => {
    const onFilePaste = vi.fn(() => 'saved://a.pdf')
    using fixture = setupReadOnly('one', { onFilePaste })
    dropFiles(fixture.view, [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })], 1)
    expect(onFilePaste).not.toHaveBeenCalled()
    expect(docToMarkdown(fixture.doc)).toBe('one\n')
  })

  it('neither saves nor inserts a pasted file', async () => {
    const onFilePaste = vi.fn(() => 'saved://a.png')
    using fixture = setupReadOnly('one', { onFilePaste })
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await createPNG() })])
    fixture.view.focus()
    await userEvent.paste()
    expect(onFilePaste).not.toHaveBeenCalled()
    expect(docToMarkdown(fixture.doc)).toBe('one\n')

    updateEditorConfig(fixture.editor, { readOnly: false })
    fixture.editor.focus()
    expect(fixture.editor.focused).toBe(true)
    await userEvent.paste()
    await vi.waitFor(() => expect(onFilePaste).toHaveBeenCalledTimes(1))
  })
})
