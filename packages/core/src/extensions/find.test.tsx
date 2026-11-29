import { getSearchStatus } from '@prosekit/extensions/search'
import { Selection } from '@prosekit/pm/state'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'

import { LINK_URI_MARK_CLASS } from '../class-names.ts'
import { resolveWikilinkAlias, setupFixture, type Fixture } from '../testing/index.ts'

function setupFind(markdown: string): Fixture {
  const fixture = setupFixture({ extensionOptions: { resolveWikilink: resolveWikilinkAlias } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(markdown)))
  return fixture
}

function getSelectedText(fixture: Fixture): string {
  const { from, to } = fixture.state.selection
  return fixture.state.doc.textBetween(from, to)
}

function moveCaretToEnd(fixture: Fixture): void {
  fixture.view.dispatch(fixture.state.tr.setSelection(Selection.atEnd(fixture.doc)))
}

describe('find over hidden source', () => {
  const linkDestination = page.locate(`.ProseMirror .${LINK_URI_MARK_CLASS}`)
  const activeMatch = page.locate('.ProseMirror .ProseMirror-active-search-match')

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

describe('find while the document changes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('pauses the matches on a change and resumes them without a selection change', () => {
    using fixture = setupFind('one two one')
    const { editor } = fixture
    editor.commands.setSearchQuery({ search: 'one', literal: true })
    moveCaretToEnd(fixture)

    editor.commands.insertText({ text: ' one' })
    expect(getSearchStatus(fixture.state)).toEqual({ total: 0, active: 0 })

    vi.runOnlyPendingTimers()
    expect(getSearchStatus(fixture.state)).toEqual({ total: 3, active: 0 })
    expect(fixture.state.selection.empty).toBe(true)
  })

  it('walks the matches at once after a change', () => {
    using fixture = setupFind('one two one')
    const { editor } = fixture
    editor.commands.setSearchQuery({ search: 'one', literal: true })
    moveCaretToEnd(fixture)
    editor.commands.insertText({ text: ' one' })

    editor.commands.resumeFind()
    editor.commands.findPrev()

    expect(getSearchStatus(fixture.state)).toEqual({ total: 3, active: 3 })
  })
})
