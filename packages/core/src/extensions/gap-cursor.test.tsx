import { NodeSelection } from '@prosekit/pm/state'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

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
