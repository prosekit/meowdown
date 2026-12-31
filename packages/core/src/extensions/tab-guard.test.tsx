import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

const firstEditor = page.locate('#first-editor .ProseMirror')
const secondEditor = page.locate('#second-editor .ProseMirror')

describe('defineTabGuard', () => {
  it('keeps focus in the editor when Tab cannot indent a paragraph', async () => {
    using first = setupFixture({ containerId: 'first-editor' })
    using second = setupFixture({ containerId: 'second-editor' })
    first.set(first.n.doc(first.n.paragraph('text<a>')))
    second.set(second.n.doc(second.n.paragraph('other')))
    first.view.focus()

    await userEvent.keyboard('{Tab}')
    await expect.element(firstEditor).toHaveFocus()
    expect(first.selectionSnapshot).toBe('text┃')
  })

  it('keeps focus in the editor when Tab cannot indent a first list item', async () => {
    using first = setupFixture({ containerId: 'first-editor' })
    using second = setupFixture({ containerId: 'second-editor' })
    first.set(first.n.doc(first.n.list({ kind: 'bullet' }, first.n.paragraph('item<a>'))))
    second.set(second.n.doc(second.n.paragraph('other')))
    first.view.focus()

    await userEvent.keyboard('{Tab}')
    await expect.element(firstEditor).toHaveFocus()
    expect(first.selectionSnapshot).toBe('item┃')
  })

  it('keeps focus in the editor when Shift-Tab cannot dedent a paragraph', async () => {
    using first = setupFixture({ containerId: 'first-editor' })
    using second = setupFixture({ containerId: 'second-editor' })
    first.set(first.n.doc(first.n.paragraph('other')))
    second.set(second.n.doc(second.n.paragraph('text<a>')))
    second.view.focus()

    await userEvent.keyboard('{Shift>}{Tab}{/Shift}')
    await expect.element(secondEditor).toHaveFocus()
    expect(second.selectionSnapshot).toBe('text┃')
  })
})
