import { describe, expect, it } from 'vitest'

import { findText } from '../testing/find-text.ts'
import { setupFixture } from '../testing/index.ts'

import { getLinkUnitAt } from './get-link-unit-at.ts'

describe('getLinkUnitAt', () => {
  it('resolves href, label, and dest for a plain link', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see [docs](http://example.com) here')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'docs') + 1)!
    expect(link.href).toBe('http://example.com')
    expect(link.title).toBe('')
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe(
      '[docs](http://example.com)',
    )
    expect(fixture.doc.textContent({ from: link.label!.from, to: link.label!.to })).toBe('docs')
    expect(fixture.doc.textContent({ from: link.dest!.from, to: link.dest!.to })).toBe(
      'http://example.com',
    )
    expect(link.text).toEqual(link.label)
  })

  it('parses and unquotes a title', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[docs](http://x "the title")')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'docs') + 1)!
    expect(link.href).toBe('http://x')
    expect(link.title).toBe('the title')
    expect(fixture.doc.textContent({ from: link.dest!.from, to: link.dest!.to })).toBe(
      'http://x "the title"',
    )
  })

  it('resolves href when the position is on the url run, not the label', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[docs](http://example.com)')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'example.com') + 1)!
    expect(link.href).toBe('http://example.com')
    expect(fixture.doc.textContent({ from: link.label!.from, to: link.label!.to })).toBe('docs')
  })

  it('returns the right href when two links touch', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[a](http://a.test)[b](http://b.test)')))
    expect(getLinkUnitAt(fixture.state, findText(fixture.doc, 'a') + 1)!.href).toBe('http://a.test')
    expect(getLinkUnitAt(fixture.state, findText(fixture.doc, 'b') + 1)!.href).toBe('http://b.test')
  })

  it('treats an autolink as href-only (no label or dest)', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('visit https://example.com now')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'example.com') + 1)!
    expect(link.href).toBe('https://example.com')
    expect(link.label).toBeUndefined()
    expect(link.dest).toBeUndefined()
    expect(link.text).toEqual(link.unit)
  })

  it('exposes the visible interior of an angle autolink as text', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see <https://example.com> here')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'example.com') + 1)!
    expect(link.href).toBe('https://example.com')
    expect(link.label).toBeUndefined()
    expect(link.dest).toBeUndefined()
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe(
      '<https://example.com>',
    )
    expect(fixture.doc.textContent({ from: link.text.from, to: link.text.to })).toBe(
      'https://example.com',
    )
  })

  it('reads the angle autolink href when the position sits on a bracket', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('see <https://example.com> here')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, '<'))!
    expect(link.href).toBe('https://example.com')
    expect(fixture.doc.textContent({ from: link.text.from, to: link.text.to })).toBe(
      'https://example.com',
    )
  })

  it('returns the unit after the boundary where two link units touch', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[a](http://a.test)<https://b.test>')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, '<'))!
    expect(link.href).toBe('https://b.test')
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe(
      '<https://b.test>',
    )
  })

  it('handles an empty dest', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[docs]()')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'docs') + 1)!
    expect(link.href).toBe('')
    expect(link.dest!.from).toBe(link.dest!.to)
    expect(fixture.doc.textContent({ from: link.label!.from, to: link.label!.to })).toBe('docs')
  })

  it('returns undefined in plain text', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('plain text')))
    expect(getLinkUnitAt(fixture.state, findText(fixture.doc, 'plain') + 1)).toBeUndefined()
  })

  it('returns undefined inside a non-link unit', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('**bold**')))
    expect(getLinkUnitAt(fixture.state, findText(fixture.doc, 'bold') + 1)).toBeUndefined()
  })

  it('resolves the link unit when the link nests inside an emphasis', () => {
    using fixture = setupFixture()
    const { n } = fixture
    // The italic pack covers the whole `*...*` and sits before the link pack
    // in the mark set; the lookup must pick the pack by key, not by set order.
    fixture.set(n.doc(n.paragraph('*[a](http://x.test)*')))
    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'a'))!
    expect(link.href).toBe('http://x.test')
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe(
      '[a](http://x.test)',
    )
    expect(fixture.doc.textContent({ from: link.label!.from, to: link.label!.to })).toBe('a')
    expect(fixture.doc.textContent({ from: link.dest!.from, to: link.dest!.to })).toBe(
      'http://x.test',
    )
  })

  it('returns a reference href without editable inline ranges', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.paragraph('Read [the plan][doc].'), n.paragraph('[doc]: docs/plan.md "Plan"')),
    )

    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'the plan') + 1)
    if (link == null) throw new Error('Reference link not found')

    expect(link.href).toBe('docs/plan.md')
    expect(link.title).toBe('Plan')
    expect(link.label).toBeUndefined()
    expect(link.dest).toBeUndefined()
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe(
      '[the plan][doc]',
    )
    expect(fixture.doc.textContent({ from: link.text.from, to: link.text.to })).toBe('the plan')
  })

  it('returns the visible range for a collapsed reference', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[doc][]'), n.paragraph('[doc]: /docs')))

    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'doc') + 1)
    if (link == null) throw new Error('Collapsed reference link not found')
    expect(link.href).toBe('/docs')
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe('[doc][]')
    expect(fixture.doc.textContent({ from: link.text.from, to: link.text.to })).toBe('doc')
  })

  it('returns the visible range for a shortcut reference', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[doc]'), n.paragraph('[doc]: /docs')))

    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'doc') + 1)
    if (link == null) throw new Error('Shortcut reference link not found')
    expect(link.href).toBe('/docs')
    expect(fixture.doc.textContent({ from: link.unit.from, to: link.unit.to })).toBe('[doc]')
    expect(fixture.doc.textContent({ from: link.text.from, to: link.text.to })).toBe('doc')
  })

  it('returns a resolved reference with an empty destination', () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[empty]'), n.paragraph('[empty]: <>')))

    const link = getLinkUnitAt(fixture.state, findText(fixture.doc, 'empty') + 1)
    if (link == null) throw new Error('Empty reference link not found')
    expect(link.href).toBe('')
    expect(link.label).toBeUndefined()
    expect(link.dest).toBeUndefined()
  })
})
