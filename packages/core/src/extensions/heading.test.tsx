import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { parse, serialize } from 'wordgard/doc'

import { setupFixture } from '../wordgard/blocks-fixture.ts'
import { docToMarkdown } from '../wordgard/converters.ts'
import { documentSchema } from '../wordgard/schema.ts'

const LEVELS = [1, 2, 3, 4, 5, 6] as const

describe('keymap', () => {
  for (const level of LEVELS) {
    it(`Mod-Alt-${level} sets heading ${level}`, async () => {
      using fixture = setupFixture()
      const { n } = fixture
      fixture.set(n.doc(n.paragraph('title<a>')))
      fixture.view.focus()
      await userEvent.keyboard(`{ControlOrMeta>}{Alt>}${level}{/Alt}{/ControlOrMeta}`)
      expect(docToMarkdown(fixture.doc)).toBe(`${'#'.repeat(level)} title\n`)
    })
  }

  it('toggles a heading back off with a second Mod-Alt-1', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'title<a>')))
    fixture.view.focus()
    await userEvent.keyboard(`{ControlOrMeta>}{Alt>}1{/Alt}{/ControlOrMeta}`)
    expect(docToMarkdown(fixture.doc)).toBe('title\n')
  })

  it('does not bind Mod-1', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('title<a>')))
    fixture.view.focus()
    await userEvent.keyboard(`{ControlOrMeta>}1{/ControlOrMeta}`)
    expect(docToMarkdown(fixture.doc)).toBe('title\n')
  })

  it('turns a heading back into a paragraph on Backspace at its start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, '<a>title')))
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('title\n')
  })
})

describe('soft line break', () => {
  it('preserves line breaks in the editor', () => {
    using fixture = setupFixture()
    fixture.set(fixture.n.doc(fixture.n.heading({ level: 1 }, 'a\nb')))
    expect(getComputedStyle(page.locate('wg-content').locate('h1').element()).whiteSpace).toBe(
      'pre-wrap',
    )
  })

  it('keeps a multi-line setext heading through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc = n.doc(n.heading({ level: 1 }, 'Foo bar\nbaz qux'))

    const dom = serialize(doc).toDOM()
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = parse(documentSchema, container)
    expect(parsed.eq(doc)).toBe(true)
    expect(parsed.textContent()).toBe('Foo bar\nbaz qux')
  })
})
