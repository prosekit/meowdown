import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { parse, serialize, type Plot } from 'wordgard/doc'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupFixture } from '../testing/index.ts'

import { getNodeAttrs } from './doc-json.ts'
import { Heading } from './schema.ts'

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

  it('turns a heading into a paragraph on Mod-Alt-0', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 2 }, 'title<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}{Alt>}0{/Alt}{/ControlOrMeta}')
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

describe('input rule', () => {
  for (const level of LEVELS) {
    it(`turns ${'#'.repeat(level)} and a space into heading ${level}`, async () => {
      using fixture = setupFixture()
      const { n } = fixture
      fixture.set(n.doc(n.paragraph('<a>title')))
      fixture.view.focus()
      await userEvent.keyboard(`${'#'.repeat(level)} My `)
      expect(docToMarkdown(fixture.doc)).toBe(`${'#'.repeat(level)} My title\n`)
    })
  }

  it('leaves seven hashes as typed text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>title')))
    fixture.view.focus()
    await userEvent.keyboard('####### ')
    expect(docToMarkdown(fixture.doc)).toBe('####### title\n')
  })

  it('leaves the typed text in a single paragraph', async () => {
    using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.keyboard('# x')
    expect(fixture.doc.eq(n.doc(n.paragraph('# x')))).toBe(true)
  })
})

describe('soft line break', () => {
  it('preserves whitespace', () => {
    expect(Heading.preserveWhitespace).toBe(true)
  })

  it('keeps a multi-line setext heading through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { schema, n, state } = fixture
    const doc = n.doc(n.heading({ level: 1 }, 'Foo bar\nbaz qux'))

    const container = document.createElement('div')
    container.append(serialize(doc).toDOM())

    const parsed = parse(schema, container, { ruleSet: state.parseRules })
    expect((parsed.content[0] as Plot).textContent()).toBe('Foo bar\nbaz qux')
  })

  it('keeps the setext underline and the closing hashes through a DOM round-trip', () => {
    using fixture = setupFixture()
    const { schema, n, state } = fixture
    const doc = n.doc(
      n.heading({ level: 1, setextUnderline: 5 }, 'Foo'),
      n.heading({ level: 3, closingHashes: 2 }, 'Bar'),
    )

    const container = document.createElement('div')
    container.append(serialize(doc).toDOM())

    const parsed = parse(schema, container, { ruleSet: state.parseRules })
    expect(parsed.content.map(getNodeAttrs)).toEqual([
      { level: 1, setextUnderline: 5, closingHashes: null },
      { level: 3, setextUnderline: null, closingHashes: 2 },
    ])
  })
})
