import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { parse, serialize } from 'wordgard/doc'

import { nodes as n, setupFixture } from '../wordgard/blocks-fixture.ts'
import { docToMarkdown } from '../wordgard/converters.ts'
import { documentSchema, HorizontalRule, RuleMarker } from '../wordgard/schema.ts'

describe('horizontal rule marker', () => {
  it('keeps a non-canonical marker through a DOM round-trip', () => {
    const doc = n.doc(n.horizontalRule({ marker: '***' }))

    const dom = serialize(doc).toDOM()
    const container = document.createElement('div')
    container.appendChild(dom)

    const parsed = parse(documentSchema, container)
    expect(parsed.content[0].mark(RuleMarker)).toBe('***')
  })

  it('parses a bare foreign hr as a default rule', () => {
    const container = document.createElement('div')
    container.innerHTML = '<hr>'

    const parsed = parse(documentSchema, container)
    expect(parsed.content[0].type).toBe(HorizontalRule.type)
    expect(parsed.content[0].mark(RuleMarker)).toBeFalsy()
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
    expect(fixture.doc.eq(doc2)).toBe(true)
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
    expect(fixture.doc.eq(doc2)).toBe(true)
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
    expect(fixture.doc.eq(doc2)).toBe(true)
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
    expect(fixture.doc.eq(doc2)).toBe(true)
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
    expect(fixture.doc.eq(doc2)).toBe(true)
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
    expect(fixture.doc.eq(doc2)).toBe(true)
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
    expect(fixture.doc.eq(doc2)).toBe(true)
  })
})
