import '../testing/locator.ts'

import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { Command } from 'wordgard/command'

import { mountEditor, getSearchStatus, setSearchQuery } from '../wordgard.ts'

function setupFind(initialMarkdown: string) {
  const handle = mountEditor(document.body, {
    initialMarkdown,
    resolveWikilink: ({ target }) => {
      const [name, display] = target.split('|')
      return { target: name, display }
    },
  })
  return { editor: handle.getEditor(), [Symbol.dispose]: handle.destroy }
}

describe('find over hidden source', () => {
  it('counts a match inside a hidden link destination and reveals it', async () => {
    using fixture = setupFind('a [label](https://example.com)')
    const { editor } = fixture
    const destination = page
      .locate('wg-content [data-md-syntax]')
      .elements()
      .find((el) => el.textContent?.includes('example.com'))
    expect(destination).toBeDefined()
    expect(destination!.getClientRects().length).toBe(0)
    Command.dispatch(editor, setSearchQuery, { search: 'example.com', literal: true })
    expect(getSearchStatus(editor.state)).toEqual({ total: 1, active: 1 })
    const active = page.locate('wg-content [data-search-match="active"]')
    await expect.element(active).toBeVisible()
    await expect.element(active).toHaveTextContent('example.com')
  })
  it('matches a wiki link by the alias its preview shows', async () => {
    using fixture = setupFind('see [[target|Shown label]] here')
    const { editor } = fixture
    await expect.element(page.getByTestId('wikilink')).toHaveTextContent('Shown label')
    Command.dispatch(editor, setSearchQuery, { search: 'shown label', literal: true })
    expect(getSearchStatus(editor.state)).toEqual({ total: 1, active: 1 })
    const { from, to } = editor.state.selection
    expect(editor.state.doc.textContent({ from, to })).toBe('Shown label')
  })
})
