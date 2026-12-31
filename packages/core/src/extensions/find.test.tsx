import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { LINK_URI_MARK_CLASS } from '../class-names.ts'
import { resolveWikilinkAlias, setupFixture, type Fixture } from '../testing/index.ts'

import { getSearchStatus } from './find.ts'

function setupFind(markdown: string): Fixture {
  const fixture = setupFixture({ extensionOptions: { resolveWikilink: resolveWikilinkAlias } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(markdown)))
  return fixture
}

function getSelectedText(fixture: Fixture): string {
  const { from, to } = fixture.state.selection
  return fixture.state.doc.textContent({ from, to })
}

describe('find over hidden source', () => {
  const linkDestination = page.locate(`.meowdown-content .${LINK_URI_MARK_CLASS}`)
  const activeMatch = page.locate('.meowdown-content .meowdown-content-active-search-match')

  it('counts a match inside a hidden link destination and reveals it', () => {
    using fixture = setupFind('a [label](https://example.com)')
    expect(getComputedStyle(linkDestination.element()).fontSize).toBe('0px')

    fixture.editor.commands.setSearchQuery({ search: 'example.com', literal: true })

    expect(getSearchStatus(fixture.state)).toEqual({ total: 1, active: 1 })
    expect(getComputedStyle(activeMatch.element()).fontSize).not.toBe('0px')
  })

  it('matches a wiki link by the alias its preview shows', () => {
    using fixture = setupFind('see [[target|Shown label]] here')

    fixture.editor.commands.setSearchQuery({ search: 'shown label', literal: true })

    expect(getSearchStatus(fixture.state)).toEqual({ total: 1, active: 1 })
    expect(getSelectedText(fixture)).toBe('Shown label')
  })
})
