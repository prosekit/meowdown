import { expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { undo, redo } from 'wordgard/history'

import { setupFixture } from '../wordgard/blocks-fixture.ts'
import { toggleHeading } from '../wordgard/blocks.ts'
import { Paragraph } from '../wordgard/schema.ts'

it('keeps typed block prefixes as paragraph content and supports undo', async () => {
  using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
  const { n, editor } = fixture
  fixture.set(n.doc(n.paragraph('<a>')))
  fixture.view.focus()
  await userEvent.keyboard('# literal')
  expect(fixture.doc.content[0].type).toBe(Paragraph.type)
  expect(fixture.doc.textContent()).toBe('# literal')
  Command.dispatch(editor.getEditor(), undo)
  expect(fixture.doc.textContent()).toBe('')
  Command.dispatch(editor.getEditor(), redo)
  expect(fixture.doc.textContent()).toBe('# literal')
})

it('updates external reference definitions without changing paragraph content', async () => {
  using fixture = setupFixture({
    extensionOptions: {
      singleParagraph: true,
      referenceDefinitions: new Map([
        ['REF', { key: 'REF', href: 'https://example.com/old', title: '' }],
      ]),
    },
  })
  const { n, editor } = fixture
  fixture.set(n.doc(n.paragraph('[label][ref]<a>')))
  const link = page.locate('wg-content').getByRole('link')
  await expect.element(link).toHaveAttribute('href', 'https://example.com/old')
  editor.patchConfig({
    referenceDefinitions: new Map([
      ['REF', { key: 'REF', href: 'https://example.com/new', title: '' }],
    ]),
  })
  await expect.element(link).toHaveAttribute('href', 'https://example.com/new')
  expect(fixture.doc.textContent()).toBe('[label][ref]')
})

it.each(['[ ] ', '[x] ', ' + ', ' - ', '1. ', '> ', '``` '])(
  'keeps the literal prefix %s',
  async (prefix) => {
    using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
    fixture.set(fixture.n.doc(fixture.n.paragraph('<a>')))
    fixture.view.focus()
    await userEvent.type(fixture.view.contentDOM, prefix.replaceAll('[', '[['))
    expect(fixture.doc.content.length).toBe(1)
    expect(fixture.doc.content[0].type).toBe(Paragraph.type)
    expect(fixture.doc.textContent()).toBe(prefix)
  },
)

it('still substitutes typed sequences', async () => {
  using fixture = setupFixture({ extensionOptions: { singleParagraph: true, substitution: true } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph('<a>')))
  fixture.view.focus()
  await userEvent.keyboard('a -> b ')
  expect(fixture.doc.textContent()).toBe('a → b ')
})

it('flattens an inserted block into paragraph text', () => {
  using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
  const { n, editor } = fixture
  fixture.set(n.doc(n.paragraph('one<a>')))
  Command.dispatch(editor.getEditor(), toggleHeading, 1)
  expect(fixture.doc.content.length).toBe(1)
  expect(fixture.doc.content[0].type).toBe(Paragraph.type)
})
