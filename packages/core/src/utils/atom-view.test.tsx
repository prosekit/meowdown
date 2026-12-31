import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { ATOM_VIEW_CLASS, WIKILINK_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import { textToLeaves } from '../extensions/builders.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { findAtomPreviewElement, getAtomUnitForElement } from './atom-view.ts'

function getPreviews(fixture: Fixture): HTMLElement[] {
  fixture.view.flush()
  return Array.from(fixture.dom.querySelectorAll<HTMLElement>(`.${WIKILINK_VIEW_PREVIEW_CLASS}`))
}

describe('defineAtomView', () => {
  it('keeps every preview element while the user types in the same paragraph', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('a<a> [[One]][[Two]]'), n.paragraph('[[Three]]')))
    fixture.view.focus()
    const before = getPreviews(fixture)
    expect(before).toHaveLength(3)

    await userEvent.keyboard('bc')

    expect(fixture.selectionSnapshot).toBe('\nabc┃ [[One]][[Two]]\n[[Three]]\n')
    const after = getPreviews(fixture)
    expect(after).toHaveLength(3)
    expect(after.every((element, i) => element === before[i])).toBe(true)
  })

  it('renders only the edited unit again', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[[One]] [[Two]]')))
    const [one, two] = getPreviews(fixture)

    fixture.view.dispatch({ changes: { from: 6, insert: textToLeaves('s') } })

    const [nextOne, nextTwo] = getPreviews(fixture)
    expect(nextOne).not.toBe(one)
    expect(nextOne.textContent).toBe('Ones')
    expect(nextTwo).toBe(two)
  })

  it('renders adjacent equal units as separate elements', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[[One]][[One]][[One]]')))
    fixture.view.flush()
    const views = Array.from(fixture.dom.querySelectorAll(`.${ATOM_VIEW_CLASS}`))
    expect(views.map((view) => view.textContent)).toEqual([
      '[One[One]]',
      '[One[One]]',
      '[One[One]]',
    ])
    const units = getPreviews(fixture).map((element) => {
      const unit = getAtomUnitForElement(fixture.view, element, 'mdWikilink')
      return unit && [unit.from, unit.to]
    })
    expect(units).toEqual([
      [1, 8],
      [8, 15],
      [15, 22],
    ])
    expect(findAtomPreviewElement(fixture.view, 10)).toBe(getPreviews(fixture)[1])
  })

  it('removes the preview when the source stops being a unit', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[[One]] [[Two]]')))
    fixture.view.dispatch({ changes: { from: 7, to: 8 } })
    expect(getPreviews(fixture).map((element) => element.textContent)).toEqual(['Two'])
    fixture.editor.commands.undo()
    expect(getPreviews(fixture).map((element) => element.textContent)).toEqual(['One', 'Two'])
  })
})
