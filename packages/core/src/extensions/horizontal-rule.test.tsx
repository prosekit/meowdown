import { createEditor, isNodeSelection } from '@prosekit/core'
import { DOMParser, DOMSerializer } from '@prosekit/pm/model'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { defineEditorExtension } from './extension.ts'

function setupEditor() {
  const editor = createEditor({ extension: defineEditorExtension() })
  return { editor, schema: editor.schema, n: editor.nodes }
}

describe('horizontal rule marker', () => {
  it('keeps a non-canonical marker through a DOM round-trip', () => {
    const { schema, n } = setupEditor()
    const doc = n.doc(n.horizontalRule({ marker: '***' }))

    const dom = DOMSerializer.fromSchema(schema).serializeFragment(doc.content)
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = DOMParser.fromSchema(schema).parse(container)
    expect(parsed.child(0).attrs.marker).toBe('***')
  })

  it('parses a bare foreign hr as a default rule', () => {
    const { schema } = setupEditor()
    const container = document.createElement('div')
    container.innerHTML = '<hr>'

    const parsed = DOMParser.fromSchema(schema).parse(container)
    expect(parsed.child(0).type.name).toBe('horizontalRule')
    expect(parsed.child(0).attrs.marker).toBe(null)
  })
})

describe('horizontal rule input rule in lists', () => {
  it('replaces an otherwise-empty bullet item typed with `- `', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(n.paragraph('<a>'))
    const doc2 = n.doc(n.horizontalRule(), n.paragraph())

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('- ')
    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    expect(docToMarkdown(fixture.doc)).toBe('---\n\n')
  })

  it('replaces an otherwise-empty ordered item typed with `1. `', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(n.paragraph('<a>'))
    const doc2 = n.doc(n.horizontalRule(), n.paragraph())

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('1. ')
    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    expect(docToMarkdown(fixture.doc)).toBe('---\n\n')
  })

  it('replaces an otherwise-empty task item', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(n.list({ kind: 'task', checked: false }, n.paragraph('<a>')))
    const doc2 = n.doc(n.horizontalRule(), n.paragraph())

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    expect(docToMarkdown(fixture.doc)).toBe('---\n\n')
  })

  it('replaces only the item under the caret, splitting the list', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(
      n.list({ kind: 'bullet' }, n.paragraph('a')),
      n.list({ kind: 'bullet' }, n.paragraph('<a>')),
      n.list({ kind: 'bullet' }, n.paragraph('b')),
    )
    const doc2 = n.doc(
      n.list({ kind: 'bullet' }, n.paragraph('a')),
      n.horizontalRule(),
      n.list({ kind: 'bullet' }, n.paragraph('b')),
    )

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    expect(docToMarkdown(fixture.doc)).toBe('- a\n\n---\n\n- b\n')
  })

  it('keeps a bullet whose second paragraph gets the `---`', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(n.list({ kind: 'bullet' }, n.paragraph('first'), n.paragraph('<a>')))
    const doc2 = n.doc(
      n.list({ kind: 'bullet' }, n.paragraph('first'), n.horizontalRule(), n.paragraph()),
    )

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    expect(docToMarkdown(fixture.doc)).toBe('- first\n\n  ---\n\n')
  })

  it('keeps the outer item when a nested empty item gets the `---`', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(
      n.list(
        { kind: 'bullet' },
        n.paragraph('foo'),
        n.list({ kind: 'bullet' }, n.paragraph('<a>')),
      ),
    )
    const doc2 = n.doc(
      n.list({ kind: 'bullet' }, n.paragraph('foo'), n.horizontalRule(), n.paragraph()),
    )

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
    expect(docToMarkdown(fixture.doc)).toBe('- foo\n\n  ---\n\n')
  })

  it('keeps an item whose paragraph still has text after the caret', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const doc1 = n.doc(n.list({ kind: 'bullet' }, n.paragraph('<a>x')))
    const doc2 = n.doc(n.list({ kind: 'bullet' }, n.horizontalRule(), n.paragraph('x')))

    fixture.set(doc1)
    fixture.view.focus()

    await userEvent.keyboard('---')
    expect(fixture.doc.toJSON()).toEqual(doc2.toJSON())
  })
})

describe('a selected horizontal rule', () => {
  function setupRule(): Fixture {
    const fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('a<a>'), n.horizontalRule(), n.paragraph('b')))
    fixture.view.focus()
    return fixture
  }

  it('gives way to typed text', async () => {
    using fixture = setupRule()
    await userEvent.keyboard('{ArrowDown}')
    expect(isNodeSelection(fixture.state.selection)).toBe(true)
    await userEvent.keyboard('qr')
    expect(docToMarkdown(fixture.doc)).toBe('a\n\nqr\n\nb\n')
  })

  it('comes back with one undo after typed text', async () => {
    using fixture = setupRule()
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard('qr')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('a\n\n---\n\nb\n')
  })

  it('is selected with a click', async () => {
    using fixture = setupRule()
    await page.locate('.ProseMirror .prosekit-horizontal-rule').click()
    expect(isNodeSelection(fixture.state.selection)).toBe(true)
  })
})

describe('horizontal rules at the document edges', () => {
  it('stay after Mod-a and Backspace', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.horizontalRule(), n.paragraph('a<a>bc'), n.horizontalRule()))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    await userEvent.keyboard('{Backspace}')
    const expected = n.doc(n.horizontalRule(), n.paragraph(), n.horizontalRule())
    expect(fixture.doc.toJSON()).toEqual(expected.toJSON())
  })
})
