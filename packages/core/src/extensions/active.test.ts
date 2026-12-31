import { describe, expect, it } from 'vitest'

import { setupHeadlessFixture } from '../testing/headless.ts'

import { isMarkActive, isNodeActive } from './active.ts'

describe('isNodeActive', () => {
  it('checks every node around the selection start', () => {
    const fixture = setupHeadlessFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.heading({ level: 2 }, 'foo<a>'))))
    expect(isNodeActive(fixture.state, 'heading')).toBe(true)
    expect(isNodeActive(fixture.state, 'heading', { level: 2 })).toBe(true)
    expect(isNodeActive(fixture.state, 'heading', { level: 1 })).toBe(false)
    expect(isNodeActive(fixture.state, 'blockquote')).toBe(true)
    expect(isNodeActive(fixture.state, 'paragraph')).toBe(false)
  })
})

describe('isMarkActive', () => {
  const check = (text: string) => {
    const fixture = setupHeadlessFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph(text)))
    return isMarkActive(fixture.state, 'mdStrong')
  }

  it('checks the text around a caret', () => {
    expect(check('foo **b<a>ar**')).toBe(true)
    expect(check('f<a>oo **bar**')).toBe(false)
  })

  it('needs the mark on all the selected text', () => {
    expect(check('foo **<a>bar<b>**')).toBe(true)
    expect(check('foo <a>**bar**<b>')).toBe(true)
    expect(check('fo<a>o **bar<b>**')).toBe(false)
  })

  it('compares the attributes', () => {
    const fixture = setupHeadlessFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('[fo<a>o](https://example.com)')))
    const isActive = (href: string) => isMarkActive(fixture.state, 'mdLinkText', { href })
    expect(isActive('https://example.com')).toBe(true)
    expect(isActive('https://example.org')).toBe(false)
  })

  it('is false in a code block', () => {
    const fixture = setupHeadlessFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>**foo**<b>')))
    expect(isMarkActive(fixture.state, 'mdStrong')).toBe(false)
  })
})
