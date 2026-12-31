import { describe, expect, it } from 'vitest'
import { Command } from 'wordgard/command'
import { undo } from 'wordgard/history'
import type { GardState } from 'wordgard/state'

import { findText, setupFixture } from '../wordgard/caret-fixture.ts'
import { getLinkUnitAt } from '../wordgard/interactions.ts'
import { insertLink, updateLink, removeLink } from '../wordgard/links.ts'

describe('insertLink', () => {
  it('wraps the selection as a link', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('see <a>docs<b> here')))
    expect(Command.dispatch(view, insertLink, { href: 'http://x' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('see [docs](http://x) here')
  })

  it('normalizes a bare host and writes a title', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>docs<b>')))
    Command.dispatch(view, insertLink, { href: 'example.com', title: 'T' })
    expect(fixture.doc.textContent()).toBe('[docs](https://example.com "T")')
  })

  it('refuses on an empty selection', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('docs')))
    expect(Command.dispatch(view, insertLink, { href: 'http://x' })).toBe(false)
  })

  it('keeps authored Markdown when the label matches the visible text', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('see <a>**bold** docs<b> now')))
    expect(Command.dispatch(view, insertLink, { text: 'bold docs', href: 'http://x' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('see [**bold** docs](http://x) now')
  })

  it('replaces authored Markdown when the label is edited', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('see <a>**bold** docs<b> now')))
    expect(Command.dispatch(view, insertLink, { text: 'plain docs', href: 'http://x' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('see [plain docs](http://x) now')
  })
})

describe('updateLink', () => {
  it('rewrites the href in place', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[docs](http://old)')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'docs') + 1 } })
    expect(Command.dispatch(view, updateLink, { href: 'http://new' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('[docs](http://new)')
  })

  it('adds a title without changing the href', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[docs](http://x)')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'docs') + 1 } })
    Command.dispatch(view, updateLink, { title: 'T' })
    expect(fixture.doc.textContent()).toBe('[docs](http://x "T")')
  })

  it('updates the label while preserving the CommonMark title', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[Old](http://x "Tooltip")')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'Old') + 1 } })
    expect(Command.dispatch(view, updateLink, { text: 'New' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('[New](http://x "Tooltip")')
  })

  it('escapes special characters in a new label', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[Old](http://x)')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'Old') + 1 } })
    Command.dispatch(view, updateLink, { text: String.raw`a[b]\c *d* <e> &copy;` })
    expect(fixture.doc.textContent()).toBe(String.raw`[a\[b\]\\c \*d\* \<e> \&copy;](http://x)`)
  })

  it('escapes meowdown delimiters in a new label', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[Old](http://x)')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'Old') + 1 } })
    Command.dispatch(view, updateLink, { text: '==hi== $x$ #tag' })
    expect(fixture.doc.textContent()).toBe(String.raw`[\=\=hi\=\= \$x\$ \#tag](http://x)`)
  })

  it('promotes a bare autolink to an inline link', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('see https://example.com now')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    expect(Command.dispatch(view, updateLink, { text: 'Example', href: 'http://x' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('see [Example](http://x) now')
  })

  it('promotes an angle autolink to an inline link', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<https://example.com>')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    expect(Command.dispatch(view, updateLink, { text: 'Example' })).toBe(true)
    expect(fixture.doc.textContent()).toBe('[Example](https://example.com)')
  })

  it('updates in one undoable transaction', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('https://example.com')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    Command.dispatch(view, updateLink, { text: 'Example' })
    expect(Command.dispatch(view, undo)).toBe(true)
    expect(fixture.doc.textContent()).toBe('https://example.com')
  })

  it('does not rewrite a reference', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[Docs][doc]'), n.paragraph('[doc]: /old')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'Docs') + 1 } })

    expect(Command.dispatch(view, updateLink, { href: '/new' })).toBe(false)
    expect(fixture.doc.textContent()).toContain('[Docs][doc]')
    expect(fixture.doc.textContent()).toContain('[doc]: /old')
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
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('a [docs](http://x) b')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'docs') + 1 } })
    expect(Command.dispatch(view, removeLink)).toBe(true)
    expect(fixture.doc.textContent()).toBe('a docs b')
  })

  it('unlinks a bare URL with a magic comment so it does not autolink again', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('see https://example.com now')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    expect(Command.dispatch(view, removeLink)).toBe(true)
    expect(fixture.doc.textContent()).toBe('see https://example.com<!-- {"noLink":true} --> now')
    expectNoLink(fixture.state)
  })

  it('unlinks an angle URL while preserving its visible text', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('<https://example.com>')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    expect(Command.dispatch(view, removeLink)).toBe(true)
    expect(fixture.doc.textContent()).toBe('https://example.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('unlinks a URL-labelled inline link', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[google.com](https://google.com)')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'google.com') + 1 } })
    Command.dispatch(view, removeLink)
    expect(fixture.doc.textContent()).toBe('google.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('unlinks a mailto URL so the email does not autolink again', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('mailto:a@b.com')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'b.com') + 1 } })
    expect(Command.dispatch(view, removeLink)).toBe(true)
    expect(fixture.doc.textContent()).toBe('mailto:a@b.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('unlinks a userinfo URL so the email part does not autolink again', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('https://user@example.com')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    expect(Command.dispatch(view, removeLink)).toBe(true)
    expect(fixture.doc.textContent()).toBe('https://user@example.com<!-- {"noLink":true} -->')
    expectNoLink(fixture.state)
  })

  it('removes in one undoable transaction', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('https://example.com')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'example.com') + 1 } })
    Command.dispatch(view, removeLink)
    expect(Command.dispatch(view, undo)).toBe(true)
    expect(fixture.doc.textContent()).toBe('https://example.com')
  })

  it('does not unwrap a reference', () => {
    using fixture = setupFixture()
    const { view, n } = fixture
    fixture.set(n.doc(n.paragraph('[Docs][doc]'), n.paragraph('[doc]: /old')))
    view.dispatch({ selection: { anchor: findText(fixture.doc, 'Docs') + 1 } })

    expect(Command.dispatch(view, removeLink)).toBe(false)
    expect(fixture.doc.textContent()).toContain('[Docs][doc]')
  })
})
