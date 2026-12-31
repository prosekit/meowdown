import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'

import { LINK_URI_MARK_CLASS } from '../class-names.ts'
import { docToMarkdown } from '../converters/doc-to-md.ts'
import { resolveWikilinkAlias, setupFixture, type Fixture } from '../testing/index.ts'

import {
  defineSearchStatusHandler,
  getSearchStatus,
  type SearchQueryOptions,
  type SearchStatus,
} from './find.ts'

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
  const linkDestination = page.locate(`.ProseMirror .${LINK_URI_MARK_CLASS}`)
  const activeMatch = page.locate('.ProseMirror .ProseMirror-active-search-match')

  it('counts a match inside a hidden link destination and reveals it', () => {
    using fixture = setupFind('a [label](https://example.com)')
    expect(getComputedStyle(linkDestination.element()).fontSize).toBe('0px')

    fixture.editor.commands.setSearchQuery({ search: 'example.com', literal: true })
    fixture.view.flush()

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

describe('find and replace commands', () => {
  function setupMatches(): Fixture {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('one <a>two one'), n.paragraph('One')))
    return fixture
  }

  it('starts at the caret and wraps in both directions', () => {
    using fixture = setupMatches()
    const { commands } = fixture.editor

    commands.setSearchQuery({ search: 'one', literal: true })
    expect(getSearchStatus(fixture.state)).toEqual({ total: 3, active: 2 })
    commands.findNext()
    expect(getSearchStatus(fixture.state).active).toBe(3)
    expect(commands.findNextNoWrap()).toBe(false)
    commands.findNext()
    expect(getSearchStatus(fixture.state).active).toBe(1)
    expect(commands.findPrevNoWrap()).toBe(false)
    commands.findPrev()
    expect(getSearchStatus(fixture.state).active).toBe(3)
  })

  it('clears the matches with an empty query and collapses after a query without matches', () => {
    using fixture = setupMatches()
    const { commands } = fixture.editor

    commands.setSearchQuery({ search: 'two' })
    commands.setSearchQuery({ search: '' })
    expect(getSearchStatus(fixture.state)).toEqual({ total: 0, active: 0 })
    expect(getSelectedText(fixture)).toBe('two')

    commands.setSearchQuery({ search: 'two' })
    commands.setSearchQuery({ search: 'twos' })
    expect(fixture.state.selection.empty).toBe(true)
  })

  it('honors case, whole words, and an invalid regular expression', () => {
    using fixture = setupFind('Cat cat concat')
    const count = (options: Omit<SearchQueryOptions, 'search'>, search = 'cat') => {
      fixture.editor.commands.setSearchQuery({ ...options, search })
      return getSearchStatus(fixture.state).total
    }

    expect(count({})).toBe(3)
    expect(count({ caseSensitive: true })).toBe(2)
    expect(count({ wholeWord: true })).toBe(2)
    expect(count({ regexp: true }, 'c.t\\b')).toBe(3)
    expect(count({ regexp: true }, '(')).toBe(0)
  })

  it('replaces the active match and moves to the next one', () => {
    using fixture = setupMatches()
    const { commands } = fixture.editor

    commands.setSearchQuery({ search: 'one', replace: 'three' })
    commands.replaceNext()
    expect(docToMarkdown(fixture.doc)).toBe('one two three\n\nOne\n')
    expect(getSelectedText(fixture)).toBe('One')
    commands.replaceNext()
    expect(docToMarkdown(fixture.doc)).toBe('one two three\n\nthree\n')
    expect(getSearchStatus(fixture.state)).toEqual({ total: 1, active: 1 })
  })

  it('replaces every match with its groups in one undo step', () => {
    using fixture = setupFind('a1 b2')
    const { commands } = fixture.editor

    commands.setSearchQuery({ search: '([a-z])(\\d)', replace: '$2$1', regexp: true })
    commands.replaceAll()
    expect(fixture.doc.textContent()).toBe('1a 2b')
    commands.undo()
    expect(fixture.doc.textContent()).toBe('a1 b2')
  })

  it('reports status changes only', () => {
    using fixture = setupMatches()
    const statuses: SearchStatus[] = []
    fixture.editor.use(defineSearchStatusHandler((status) => void statuses.push(status)))

    fixture.editor.commands.setSearchQuery({ search: 'one' })
    fixture.editor.commands.setSearchQuery({ search: 'one' })
    fixture.editor.commands.findNext()

    expect(statuses).toEqual([
      { total: 3, active: 2 },
      { total: 3, active: 3 },
    ])
  })
})
