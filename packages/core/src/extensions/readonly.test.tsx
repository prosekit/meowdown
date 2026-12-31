import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture } from '../testing/index.ts'

import { updateEditorConfig } from './editor-config.ts'

const pmRoot = page.locate('.ProseMirror')

describe('defineReadonly', () => {
  it('sets contenteditable="false" and blocks typing when readOnly is true', async () => {
    using fixture = setupFixture({ extensionOptions: { readOnly: true } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('hello<a>')))

    await expect.element(pmRoot).toHaveAttribute('contenteditable', 'false')

    fixture.view.focus()
    await userEvent.keyboard(' world')

    expect(docToMarkdown(fixture.doc)).toBe('hello\n')
  })

  it('toggles contenteditable when readOnly changes via updateEditorConfig', async () => {
    using fixture = setupFixture({ extensionOptions: { readOnly: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('hello<a>')))

    await expect.element(pmRoot).toHaveAttribute('contenteditable', 'false')

    updateEditorConfig(editor, { readOnly: false })
    await expect.element(pmRoot).toHaveAttribute('contenteditable', 'true')

    fixture.view.focus()
    await userEvent.keyboard(' world')
    expect(docToMarkdown(fixture.doc)).toBe('hello world\n')

    updateEditorConfig(editor, { readOnly: true })
    await expect.element(pmRoot).toHaveAttribute('contenteditable', 'false')

    await userEvent.keyboard('!')
    expect(docToMarkdown(fixture.doc)).toBe('hello world\n')
  })
})
