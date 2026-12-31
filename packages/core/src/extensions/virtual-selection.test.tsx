import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { GardSelection } from 'wordgard/state'

import { setupFixture } from '../testing/index.ts'

import { textToLeaves } from './builders.ts'

const virtualSelection = page.locate('.prosekit-virtual-selection')

describe('defineVirtualSelection', () => {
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

describe('defineSelectionDirection', () => {
  it('keeps a backward selection backward when a change moves it', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('hello')))
    const { view } = fixture
    view.dispatch({ selection: GardSelection.range(5, 3) })
    view.dispatch({ changes: { from: 1, insert: textToLeaves('ab') } })
    expect([view.state.selection.anchor, view.state.selection.head]).toEqual([7, 5])
  })
})
