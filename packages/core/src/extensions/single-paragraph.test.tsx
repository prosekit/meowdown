import { expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { setupFixture } from '../testing/index.ts'

import { getEditorConfig, updateEditorConfig } from './editor-config.ts'
import { isNodeOfType } from './node-names.ts'

it('keeps typed block prefixes as paragraph content and supports undo', async () => {
  using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
  const { n, editor } = fixture
  fixture.set(n.doc(n.paragraph('<a>')))
  fixture.view.focus()
  await userEvent.keyboard('# literal')
  expect(isNodeOfType(fixture.doc.content[0], 'paragraph')).toBe(true)
  expect(fixture.doc.textContent()).toBe('# literal')
  editor.commands.undo()
  expect(fixture.doc.textContent()).toBe('')
  editor.commands.redo()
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
  expect(getEditorConfig(editor.state).referenceDefinitions?.get('REF')?.href).toBe(
    'https://example.com/old',
  )
  const link = page.locate('.ProseMirror').getByRole('link')
  await expect.element(link).toHaveAttribute('href', 'https://example.com/old')
  updateEditorConfig(editor, {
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
    expect(isNodeOfType(fixture.doc.content[0], 'paragraph')).toBe(true)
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
  editor.commands.setHeading({ level: 1 })
  expect(fixture.doc.content.length).toBe(1)
  expect(isNodeOfType(fixture.doc.content[0], 'paragraph')).toBe(true)
})

it('flattens several inserted blocks and undoes them in one step', () => {
  using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
  const { n, editor } = fixture
  fixture.set(n.doc(n.paragraph('one<a>')))
  const end = fixture.doc.contentLength
  editor.dispatch({ changes: { from: end, insert: [n.paragraph('two'), n.paragraph('three')] } })
  expect(fixture.doc.content).toHaveLength(1)
  expect(fixture.doc.textContent()).toBe('one\ntwo\nthree')
  editor.commands.undo()
  expect(fixture.doc.textContent()).toBe('one')
})
