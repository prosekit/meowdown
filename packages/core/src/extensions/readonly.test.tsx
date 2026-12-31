import { writeClipboard } from '@meowdown/vitest/clipboard'
import { dropFiles } from '@meowdown/vitest/file-events'
import { Selection } from '@prosekit/pm/state'
import { describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import type { EditorExtensionOptions } from './extension.ts'

function setupReadOnly(markdown: string, options?: EditorExtensionOptions): Fixture {
  const fixture = setupFixture({ extensionOptions: { ...options, readOnly: true } })
  fixture.set(markdownToDoc(markdown, { nodes: fixture.editor.nodes }))
  fixture.view.dispatch(fixture.state.tr.setSelection(Selection.atEnd(fixture.doc)))
  fixture.view.focus()
  return fixture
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

  it('ignores a paste of plain text', async () => {
    using fixture = setupReadOnly('one')
    await writeClipboard({ 'text/plain': 'two' })
    fixture.view.focus()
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
})
