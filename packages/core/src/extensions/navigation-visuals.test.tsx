import { NodeSelection } from '@prosekit/pm/state'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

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

describe('gap cursor', () => {
  const gapCursor = page.locate('.ProseMirror .ProseMirror-gapcursor')

  it('puts a gap cursor above a table at the document start', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(
      n.doc(n.table(n.tableRow(n.tableHeaderCell(n.paragraph('a')))), n.paragraph('after')),
    )
    view.dispatch(fixture.state.tr.setSelection(NodeSelection.create(fixture.doc, 0)))
    view.focus()
    await userEvent.keyboard('{ArrowUp}')
    await expect.element(gapCursor).toBeInTheDocument()
    expect(fixture.state.selection.head).toBe(0)
    await expect.element(page.getByTestId('virtual-caret')).not.toBeVisible()
  })

  it('opens a paragraph at the gap when the user types', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(
      n.doc(n.table(n.tableRow(n.tableHeaderCell(n.paragraph('a')))), n.paragraph('after')),
    )
    view.dispatch(fixture.state.tr.setSelection(NodeSelection.create(fixture.doc, 0)))
    view.focus()
    await userEvent.keyboard('{ArrowUp}')
    await userEvent.keyboard('x')
    expect(fixture.doc.child(0).toString()).toBe('paragraph("x")')
  })
})
