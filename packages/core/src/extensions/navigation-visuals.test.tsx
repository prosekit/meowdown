import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { GardSelection } from 'wordgard/state'

import { setupFixture } from '../testing/index.ts'

import { defineSelectionAffordance } from './selection-affordance.ts'

describe('defineSelectionAffordance', () => {
  it('shows the element for a text selection and hides it for a caret', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const button = document.createElement('button')
    button.style.position = 'absolute'
    document.body.append(button)
    using cleanup = new DisposableStack()
    cleanup.defer(() => button.remove())
    fixture.set(n.doc(n.paragraph('one <a>two<b> three')))
    fixture.editor.use(defineSelectionAffordance(button))
    fixture.view.focus()
    await expect.poll(() => button.dataset.visible).toBe('')
    expect(button.style.translate).not.toBe('')
    fixture.view.dispatch({ selection: GardSelection.cursor(2) })
    await expect.poll(() => button.dataset.visible).toBeUndefined()
  })
})

describe('the caret at a block position', () => {
  it('shows a horizontal caret above a table at the document start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.table(n.tableRow(n.tableHeaderCell('a'))), n.paragraph('after')))
    const { view } = fixture
    view.dispatch({ selection: GardSelection.node(0, fixture.doc.content[0]) })
    view.focus()
    await userEvent.keyboard('{ArrowUp}')
    expect(view.state.selection.isCursor).toBe(true)
    expect(view.state.selection.head).toBe(0)
    await expect.element(page.getByTestId('virtual-caret')).not.toBeVisible()
    await expect.poll(() => document.querySelectorAll('.wg-cursor-h').length).toBe(1)
    const cursor = document.querySelector('.wg-cursor-h')!
    await expect.poll(() => getComputedStyle(cursor).display).toBe('block')
    expect(cursor.getBoundingClientRect().width).toBeGreaterThan(0)
    expect(getComputedStyle(view.contentDOM).caretColor).toBe('rgba(0, 0, 0, 0)')
  })
})

describe('defineThemeReset', () => {
  it('lets the layered stylesheet style the editor', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('text')))
    fixture.view.focus()
    expect(getComputedStyle(fixture.view.dom).borderTopWidth).toBe('0px')
    expect(getComputedStyle(fixture.view.scrollDOM).overflowX).toBe('visible')
    expect(getComputedStyle(fixture.view.dom).outlineStyle).toBe('none')
  })
})
