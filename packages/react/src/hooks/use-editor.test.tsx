import { createEditor, defineEditorExtension, type TypedEditor } from '@meowdown/core'
import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { page } from 'vitest/browser'

import { EditorProvider, useEditor } from './use-editor.tsx'

function Probe() {
  // The editor is the same instance after an update.
  'use no memo'
  const editor = useEditor({ update: true })
  return (
    <output data-testid="value">
      {editor.mounted ? 'mounted' : 'waiting'}: {editor.doc.textContent()}
    </output>
  )
}

const value = page.getByTestId('value')

describe('useEditor', () => {
  it('renders again when the editor is mounted, updated, or unmounted', async () => {
    const editor: TypedEditor = createEditor({ extension: defineEditorExtension() })
    const screen = await render(
      <EditorProvider editor={editor}>
        <Probe />
      </EditorProvider>,
    )
    await expect.element(value).toHaveTextContent('waiting:')

    const place = document.createElement('div')
    screen.container.append(place)
    editor.mount(place)
    await expect.element(value).toHaveTextContent('mounted:')

    editor.commands.insertText({ text: 'foo' })
    await expect.element(value).toHaveTextContent('mounted: foo')

    editor.unmount()
    await expect.element(value).toHaveTextContent('waiting: foo')
  })
})
