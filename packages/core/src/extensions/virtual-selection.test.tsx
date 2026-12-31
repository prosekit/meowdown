import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

const virtualSelection = page.locate('.ProseMirror .prosekit-virtual-selection')

describe('virtual selection', () => {
  it('shows the selected text while the focus is outside the editor', async () => {
    const input = document.createElement('input')
    document.body.append(input)
    using cleanup = new DisposableStack()
    cleanup.defer(() => input.remove())

    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('one <a>two<b> three')))
    fixture.view.focus()
    await expect.element(virtualSelection).not.toBeInTheDocument()

    await userEvent.click(page.elementLocator(input))
    await expect.element(virtualSelection).toHaveTextContent('two')

    fixture.view.focus()
    await expect.element(virtualSelection).not.toBeInTheDocument()
    expect(fixture.selectionSnapshot).toBe('one ❰two❱ three')
  })
})
