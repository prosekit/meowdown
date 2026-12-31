import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture, type Fixture } from '../testing/index.ts'

import { findAtomPreviewElement, getAtomViewSourcePos } from './atom-view.ts'

const wikilinks = page.locate('.ProseMirror').getByTestId('wikilink')

function setupUnits(...paragraphs: string[]): Fixture {
  const fixture = setupFixture()
  const { n } = fixture
  fixture.set(n.doc(paragraphs.map((text) => n.paragraph(text))))
  fixture.view.focus()
  return fixture
}

describe('atom mark views', () => {
  it('keeps every preview element while the user types in the same paragraph', async () => {
    using fixture = setupUnits('a<a> [[One]][[Two]]', '[[Three]]')
    const before = wikilinks.elements()
    expect(before).toHaveLength(3)
    await userEvent.keyboard('bc')
    expect(fixture.selectionSnapshot).toBe('\nabc┃ [[One]][[Two]]\n[[Three]]\n')
    expect(wikilinks.elements()).toEqual(before)
  })

  it('renders only the edited unit again', async () => {
    using fixture = setupUnits('[[One]] [[Two]]')
    const [one, two] = wikilinks.elements()
    fixture.view.dispatch(fixture.state.tr.insertText('s', 6))
    await expect.element(wikilinks.first()).toHaveTextContent('Ones')
    const [nextOne, nextTwo] = wikilinks.elements()
    expect(nextOne).not.toBe(one)
    expect(nextTwo).toBe(two)
  })

  it('renders adjacent equal units as separate elements', () => {
    using fixture = setupUnits('[[One]][[One]][[One]]')
    const elements = wikilinks.elements()
    expect(elements.map((element) => element.textContent)).toEqual(['One', 'One', 'One'])
    expect(elements.map((element) => getAtomViewSourcePos(fixture.view, element))).toEqual([
      1, 8, 15,
    ])
    const middle = findAtomPreviewElement(fixture.view, 10)
    expect(middle?.contains(elements[1])).toBe(true)
  })

  it('removes the preview when the source stops being a unit', async () => {
    using fixture = setupUnits('[[One]] [[Two]]')
    fixture.view.dispatch(fixture.state.tr.delete(7, 8))
    await expect.element(wikilinks).toHaveTextContent('Two')
    fixture.editor.commands.undo()
    expect(wikilinks.elements().map((element) => element.textContent)).toEqual(['One', 'Two'])
  })
})
