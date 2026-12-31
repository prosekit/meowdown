import { writeClipboard } from '@meowdown/vitest/clipboard'
import { dropFiles, pasteFiles } from '@meowdown/vitest/file-events'
import { isSafari } from '@meowdown/vitest/helpers'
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

/**
 * Put an image on the clipboard and return a function that pastes it. WebKit
 * can reject a clipboard write without a user gesture, so there the paste event
 * is synthetic.
 */
async function copyPNG(fixture: Fixture): Promise<() => Promise<void>> {
  const blob = await createPNG()
  if (isSafari()) {
    const file = new File([blob], 'image.png', { type: 'image/png' })
    return () => Promise.resolve(pasteFiles(fixture.view, [file]))
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  return () => userEvent.paste()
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
    await userEvent.keyboard('{ControlOrMeta>}{Enter}{/ControlOrMeta}')
    expect(docToMarkdown(fixture.doc)).toBe('- one\n- two\n')
  })

  // TODO: outside editable content, Backspace goes back in the history in
  // Playwright's WebKit, which closes the page of the test runner.
  it.skipIf(isSafari())('ignores Backspace in a list', async () => {
    using fixture = setupReadOnly('- one\n- two')
    await userEvent.keyboard('{Backspace}')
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
    const paste = await copyPNG(fixture)
    fixture.view.focus()
    await paste()
    expect(onFilePaste).not.toHaveBeenCalled()
    expect(docToMarkdown(fixture.doc)).toBe('one\n')

    updateEditorConfig(fixture.editor, { readOnly: false })
    fixture.editor.focus()
    expect(fixture.editor.focused).toBe(true)
    await paste()
    await vi.waitFor(() => expect(onFilePaste).toHaveBeenCalledTimes(1))
  })
})
