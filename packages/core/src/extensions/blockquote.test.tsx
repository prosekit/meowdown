import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture } from '../testing/index.ts'

describe('input rule', () => {
  it('wraps the paragraph when `> ` is typed', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>quote')))
    fixture.view.focus()
    await userEvent.keyboard('> My ')
    expect(docToMarkdown(fixture.doc)).toBe('> My quote\n')
  })

  it('joins the blockquote before it', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('one')), n.paragraph('<a>two')))
    fixture.view.focus()
    await userEvent.keyboard('> x')
    expect(docToMarkdown(fixture.doc)).toBe('> one\n>\n> xtwo\n')
  })

  it('leaves the typed text in a single paragraph', async () => {
    using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('> x')
    expect(fixture.doc.eq(n.doc(n.paragraph('> x')))).toBe(true)
  })
})

describe('keymap', () => {
  it('toggles a blockquote with Mod-Shift-b', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('quote<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{Shift>}[KeyB]{/Shift}{/ControlOrMeta}')
    expect(docToMarkdown(fixture.doc)).toBe('> quote\n')
    await userEvent.keyboard('{ControlOrMeta>}{Shift>}[KeyB]{/Shift}{/ControlOrMeta}')
    expect(docToMarkdown(fixture.doc)).toBe('quote\n')
  })

  it('lifts the first paragraph on Backspace at its start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('<a>one'), n.paragraph('two'))))
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('one\n\n> two\n')
  })

  it('joins a later paragraph on Backspace at its start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('one'), n.paragraph('<a>two'))))
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('> onetwo\n')
  })
})
