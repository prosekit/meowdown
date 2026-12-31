import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import type { Plot } from 'wordgard/doc'

import { DEFAULT_LIST_PARAM, MeowdownList, type MeowdownListParam } from '../schema/index.ts'
import { setupFixture } from '../testing/index.ts'

const pmRoot = page.locate('.meowdown-content')

describe('toggleListCollapsed', () => {
  it('folds and unfolds a bullet that has children', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet' },
          n.paragraph('<a>parent'),
          n.list({ kind: 'bullet' }, n.paragraph('child')),
        ),
      ),
    )

    expect(editor.commands.toggleListCollapsed.canExec()).toBe(true)
    editor.commands.toggleListCollapsed()
    expect(((fixture.doc.content[0] as Plot).tag.param as MeowdownListParam).collapsed).toBe(true)
    editor.commands.toggleListCollapsed()
    expect(((fixture.doc.content[0] as Plot).tag.param as MeowdownListParam).collapsed).toBe(false)
  })

  it('cannot fold a leaf bullet', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('<a>leaf'))))
    expect(editor.commands.toggleListCollapsed.canExec()).toBe(false)
  })

  it('does not fold a task', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'task' }, n.paragraph('<a>a'), n.list({ kind: 'bullet' }, n.paragraph('b'))),
      ),
    )
    expect(editor.commands.toggleListCollapsed.canExec()).toBe(false)
  })
})

describe('bullet fold rendering', () => {
  it('hides descendants when collapsed and shows them when expanded', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet', collapsed: true },
          n.paragraph('parent'),
          n.list({ kind: 'bullet' }, n.paragraph('child')),
        ),
      ),
    )
    await expect.element(pmRoot.getByText('parent')).toBeVisible()
    await expect.element(pmRoot.getByText('child')).not.toBeVisible()

    // Expand the top-level bullet (its node starts at position 0).
    fixture.wg.dispatch({
      changes: {
        from: 0,
        to: 1,
        insert: [MeowdownList.of({ ...DEFAULT_LIST_PARAM, collapsed: false })],
      },
    })
    await expect.element(pmRoot.getByText('child')).toBeVisible()
  })

  it('folds when the bullet marker is clicked', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet', collapsed: false },
          n.paragraph('parent'),
          n.list({ kind: 'bullet' }, n.paragraph('child')),
        ),
      ),
    )
    await expect.element(pmRoot.getByText('child')).toBeVisible()

    await userEvent.click(pmRoot.locate('.list-marker-click-target').first())
    expect(((fixture.doc.content[0] as Plot).tag.param as MeowdownListParam).collapsed).toBe(true)
    await expect.element(pmRoot.getByText('child')).not.toBeVisible()
  })
})

describe('deleting a selection that contains a folded bullet', () => {
  it('expands hidden content before deleting', async () => {
    using fixture = setupFixture()
    const { n } = fixture

    const doc1 = n.doc(
      n.paragraph('alpha'),
      n.list(
        { kind: 'bullet', collapsed: true },
        n.paragraph('folded parent'),
        n.list({ kind: 'bullet' }, n.paragraph('hidden <a>child<b>')),
      ),
      n.paragraph('beta'),
    )

    const doc2 = n.doc(
      n.paragraph('alpha'),
      n.list(
        { kind: 'bullet', collapsed: false },
        n.paragraph('folded parent'),
        n.list({ kind: 'bullet' }, n.paragraph('hidden child')),
      ),
      n.paragraph('beta'),
    )

    const doc3 = n.doc(
      n.paragraph('alpha'),
      n.list(
        { kind: 'bullet', collapsed: false },
        n.paragraph('folded parent'),
        n.list({ kind: 'bullet' }, n.paragraph('hidden ')),
      ),
      n.paragraph('beta'),
    )

    fixture.set(doc1)
    fixture.wg.focus()

    await userEvent.keyboard('{Backspace}')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    await userEvent.keyboard('{Backspace}')
    expect(fixture.doc.toJSON()).toEqual(doc3.toJSON())
  })

  it('deletes everything on the first Backspace in an AllSelection', async () => {
    using fixture = setupFixture()
    const { editor, n } = fixture

    const doc1 = n.doc(
      n.paragraph('alpha'),
      n.list(
        { kind: 'bullet', collapsed: true },
        n.paragraph('folded parent'),
        n.list({ kind: 'bullet' }, n.paragraph('hidden child')),
      ),
      n.paragraph('beta'),
    )

    const doc2 = n.doc(n.paragraph())

    fixture.set(doc1)
    fixture.wg.focus()
    editor.commands.selectAll()

    await userEvent.keyboard('{Backspace}')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
  })
})
