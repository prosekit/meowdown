import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { setupFixture, type Fixture } from '../testing/index.ts'

import { defineSelectionAffordance } from './selection-affordance.ts'

describe('defineSelectionAffordance', () => {
  const button = page.getByTestId('selection-affordance')

  function setupAffordance(cleanup: DisposableStack, text: string): Fixture {
    const element = document.createElement('button')
    element.dataset.testid = 'selection-affordance'
    element.style.position = 'absolute'
    document.body.append(element)
    cleanup.defer(() => element.remove())

    const fixture = cleanup.use(setupFixture())
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    fixture.editor.use(defineSelectionAffordance(element))
    fixture.view.focus()
    return fixture
  }

  it('shows the element for a text selection and hides it for a caret', async () => {
    using cleanup = new DisposableStack()
    const { editor } = setupAffordance(cleanup, 'one <a>two<b> three')
    await expect.element(button).toHaveAttribute('data-visible', '')
    editor.commands.selectText(2)
    await expect.element(button).not.toHaveAttribute('data-visible')
  })

  it('puts the element below the end of the selection', async () => {
    using cleanup = new DisposableStack()
    const { view, state } = setupAffordance(cleanup, 'one <a>two<b> three')
    await expect.element(button).toHaveAttribute('data-visible', '')
    const end = view.coordsAtPos(state.selection.to)
    const rect = button.element().getBoundingClientRect()
    expect(Math.abs(rect.left - end.left)).toBeLessThan(2)
    expect(rect.top).toBeGreaterThanOrEqual(end.bottom)
  })

  it('hides the element while the editor has no focus', async () => {
    using cleanup = new DisposableStack()
    const { view } = setupAffordance(cleanup, 'one <a>two<b> three')
    await expect.element(button).toHaveAttribute('data-visible', '')
    view.dom.blur()
    await expect.element(button).not.toHaveAttribute('data-visible')
  })
})
