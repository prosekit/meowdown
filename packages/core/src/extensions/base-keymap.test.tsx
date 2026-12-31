import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupFixture } from '../testing/index.ts'

import { nodeToJSON } from './doc-json.ts'

describe('Enter', () => {
  it('splits a paragraph', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>bar')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}x')
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\nxbar\n')
  })

  it('opens a paragraph at the end of a heading', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 2 }, 'foo<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}x')
    expect(docToMarkdown(fixture.doc)).toBe('## foo\n\nx\n')
  })

  it('opens a paragraph above a heading at its start', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 2 }, '<a>foo')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}')
    const expected = n.doc(n.paragraph(), n.heading({ level: 2 }, 'foo'))
    expect(nodeToJSON(fixture.doc)).toEqual(nodeToJSON(expected))
  })

  it('keeps an empty heading', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 2 }, '<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}x')
    const expected = n.doc(n.heading({ level: 2 }), n.paragraph('x'))
    expect(nodeToJSON(fixture.doc)).toEqual(nodeToJSON(expected))
  })

  it('leaves a blockquote from its empty last paragraph', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('foo<a>'))))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}{Enter}x')
    expect(docToMarkdown(fixture.doc)).toBe('> foo\n\nx\n')
  })

  it('splits a blockquote from an empty paragraph in its middle', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('a'), n.paragraph('<a>'), n.paragraph('b'))))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}x')
    const expected = n.doc(
      n.blockquote(n.paragraph('a')),
      n.blockquote(n.paragraph('x'), n.paragraph('b')),
    )
    expect(nodeToJSON(fixture.doc)).toEqual(nodeToJSON(expected))
  })

  it('opens a paragraph after a selected horizontal rule', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const rule = n.horizontalRule()
    fixture.set(n.doc(n.paragraph('a'), rule, n.paragraph('b')))
    fixture.editor.dispatch({ selection: GardSelection.node(3, rule) })
    fixture.view.focus()
    await userEvent.keyboard('{Enter}x')
    expect(docToMarkdown(fixture.doc)).toBe('a\n\n---\n\nx\n\nb\n')
  })
})

describe('Backspace', () => {
  it('joins two paragraphs', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.paragraph('<a>bar')))
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}x')
    expect(docToMarkdown(fixture.doc)).toBe('fooxbar\n')
  })

  it('selects a horizontal rule, then deletes it', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.horizontalRule(), n.paragraph('<a>bar')))
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n---\n\nbar\n')
    expect(fixture.state.selection).toBeInstanceOf(GardSelection.Node)
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\nbar\n')
  })

  it('keeps a hidden comment', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(n.paragraph('foo'), n.htmlComment({ content: '<!-- x -->' }), n.paragraph('<a>bar')),
    )
    fixture.view.focus()
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n<!-- x -->\n\nbar\n')
  })
})

describe('Delete', () => {
  it('joins two paragraphs', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.paragraph('bar')))
    fixture.view.focus()
    await userEvent.keyboard('{Delete}x')
    expect(docToMarkdown(fixture.doc)).toBe('fooxbar\n')
  })

  it('selects a horizontal rule after the caret', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.horizontalRule(), n.paragraph('bar')))
    fixture.view.focus()
    await userEvent.keyboard('{Delete}')
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n---\n\nbar\n')
    expect(fixture.state.selection).toBeInstanceOf(GardSelection.Node)
  })
})

describe('Mod-a', () => {
  it('selects the block first, then the document', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('fo<a>o'), n.paragraph('bar')))
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    expect([fixture.state.selection.from, fixture.state.selection.to]).toEqual([1, 4])
    await userEvent.keyboard('{ControlOrMeta>}a{/ControlOrMeta}')
    expect([fixture.state.selection.from, fixture.state.selection.to]).toEqual([0, 10])
    await userEvent.keyboard('{Backspace}x')
    expect(docToMarkdown(fixture.doc)).toBe('x\n')
  })
})
