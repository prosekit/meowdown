import { describe, expect, it } from 'vitest'
import { history, undo } from 'wordgard/history'
import { GardState, GardSelection, type Transaction } from 'wordgard/state'

import { markdownToDoc } from './converters.ts'
import { getLinkUnitAt } from './interactions.ts'
import {
  insertLink,
  removeLink,
  updateLink,
  type InsertLinkOptions,
  type LinkAttrs,
} from './links.ts'
import { schema } from './schema.ts'

function setupLinks(markdown: string) {
  const from = markdown.indexOf('<a>')
  const to = markdown.indexOf('<b>')
  const text = markdown.replace('<a>', '').replace('<b>', '')
  let state = GardState.create({
    config: [schema, history()],
    doc: markdownToDoc(text),
    selection: from < 0 ? GardSelection.cursor(1) : GardSelection.range(from + 1, to - 2),
  })
  function apply(spec: Transaction.Spec | false) {
    if (!spec) return false
    state = state.update(spec).state
    return true
  }
  return {
    get state() {
      return state
    },
    select(value: string) {
      apply({ selection: GardSelection.cursor(text.indexOf(value) + 2) })
    },
    insertLink(options: InsertLinkOptions) {
      return apply(insertLink({ state }, options))
    },
    updateLink(attrs: LinkAttrs) {
      return apply(updateLink({ state }, attrs))
    },
    removeLink() {
      return apply(removeLink({ state }, null))
    },
    undo() {
      return apply(undo({ state }, null))
    },
  }
}

describe('insertLink', () => {
  it('wraps the selection as a link', () => {
    const fixture = setupLinks('see <a>docs<b> here')
    expect(fixture.insertLink({ href: 'http://x' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('see [docs](http://x) here')
  })

  it('normalizes a bare host and writes a title', () => {
    const fixture = setupLinks('<a>docs<b>')
    fixture.insertLink({ href: 'example.com', title: 'T' })
    expect(fixture.state.doc.textContent()).toBe('[docs](https://example.com "T")')
  })

  it('refuses on an empty selection', () => {
    const fixture = setupLinks('docs')
    expect(fixture.insertLink({ href: 'http://x' })).toBe(false)
  })

  it('keeps authored Markdown when the label matches the visible text', () => {
    const fixture = setupLinks('see <a>**bold** docs<b> now')
    expect(fixture.insertLink({ text: 'bold docs', href: 'http://x' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('see [**bold** docs](http://x) now')
  })

  it('replaces authored Markdown when the label is edited', () => {
    const fixture = setupLinks('see <a>**bold** docs<b> now')
    expect(fixture.insertLink({ text: 'plain docs', href: 'http://x' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('see [plain docs](http://x) now')
  })
})

describe('updateLink', () => {
  it('rewrites the href in place', () => {
    const fixture = setupLinks('[docs](http://old)')
    fixture.select('docs')
    expect(fixture.updateLink({ href: 'http://new' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('[docs](http://new)')
  })

  it('adds a title without changing the href', () => {
    const fixture = setupLinks('[docs](http://x)')
    fixture.select('docs')
    fixture.updateLink({ title: 'T' })
    expect(fixture.state.doc.textContent()).toBe('[docs](http://x "T")')
  })

  it('updates the label while preserving the CommonMark title', () => {
    const fixture = setupLinks('[Old](http://x "Tooltip")')
    fixture.select('Old')
    expect(fixture.updateLink({ text: 'New' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('[New](http://x "Tooltip")')
  })

  it('escapes special characters in a new label', () => {
    const fixture = setupLinks('[Old](http://x)')
    fixture.select('Old')
    fixture.updateLink({ text: String.raw`a[b]\c *d* <e> &copy;` })
    expect(fixture.state.doc.textContent()).toBe(
      String.raw`[a\[b\]\\c \*d\* \<e> \&copy;](http://x)`,
    )
  })

  it('escapes meowdown delimiters in a new label', () => {
    const fixture = setupLinks('[Old](http://x)')
    fixture.select('Old')
    fixture.updateLink({ text: '==hi== $x$ #tag' })
    expect(fixture.state.doc.textContent()).toBe(String.raw`[\=\=hi\=\= \$x\$ \#tag](http://x)`)
  })

  it('promotes a bare autolink to an inline link', () => {
    const fixture = setupLinks('see https://example.com now')
    fixture.select('example.com')
    expect(fixture.updateLink({ text: 'Example', href: 'http://x' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('see [Example](http://x) now')
  })

  it('promotes an angle autolink to an inline link', () => {
    const fixture = setupLinks('<https://example.com>')
    fixture.select('example.com')
    expect(fixture.updateLink({ text: 'Example' })).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('[Example](https://example.com)')
  })

  it('updates in one undoable transaction', () => {
    const fixture = setupLinks('https://example.com')
    fixture.select('example.com')
    fixture.updateLink({ text: 'Example' })
    expect(fixture.undo()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('https://example.com')
  })

  it('does not rewrite a reference', () => {
    const fixture = setupLinks('[Docs][doc]\n\n[doc]: /old')
    fixture.select('Docs')

    expect(fixture.updateLink({ href: '/new' })).toBe(false)
    expect(fixture.state.doc.textContent()).toContain('[Docs][doc]')
    expect(fixture.state.doc.textContent()).toContain('[doc]: /old')
  })
})

/**
 * Assert no link unit remains anywhere: `textContent` alone cannot prove
 * unlinking, because re-autolinked text keeps identical source characters
 * and only the marks change.
 */
function expectNoLink(state: GardState): void {
  for (let pos = 0; pos <= state.doc.length; pos++) {
    expect(getLinkUnitAt(state, pos)).toBeUndefined()
  }
}

describe('removeLink', () => {
  it('keeps the label and drops the syntax', () => {
    const fixture = setupLinks('a [docs](http://x) b')
    fixture.select('docs')
    expect(fixture.removeLink()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('a docs b')
  })

  it('unlinks a bare URL with a magic comment so it does not autolink again', () => {
    const fixture = setupLinks('see https://example.com now')
    fixture.select('example.com')
    expect(fixture.removeLink()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe(
      'see https://example.com<!-- {"noLink":true} --> now',
    )
    expectNoLink(fixture.state)
  })

  it('unlinks an angle URL while preserving its visible text', () => {
    const fixture = setupLinks('<https://example.com>')
    fixture.select('example.com')
    expect(fixture.removeLink()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('https://example.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('unlinks a URL-labelled inline link', () => {
    const fixture = setupLinks('[google.com](https://google.com)')
    fixture.select('google.com')
    fixture.removeLink()
    expect(fixture.state.doc.textContent()).toBe('google.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('unlinks a mailto URL so the email does not autolink again', () => {
    const fixture = setupLinks('mailto:a@b.com')
    fixture.select('b.com')
    expect(fixture.removeLink()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('mailto:a@b.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('unlinks a userinfo URL so the email part does not autolink again', () => {
    const fixture = setupLinks('https://user@example.com')
    fixture.select('example.com')
    expect(fixture.removeLink()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('https://user@example.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('removes in one undoable transaction', () => {
    const fixture = setupLinks('https://example.com')
    fixture.select('example.com')
    fixture.removeLink()
    expect(fixture.undo()).toBe(true)
    expect(fixture.state.doc.textContent()).toBe('https://example.com')
  })

  it('does not unwrap a reference', () => {
    const fixture = setupLinks('[Docs][doc]\n\n[doc]: /old')
    fixture.select('Docs')

    expect(fixture.removeLink()).toBe(false)
    expect(fixture.state.doc.textContent()).toContain('[Docs][doc]')
  })
})
