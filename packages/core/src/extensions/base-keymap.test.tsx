import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { GardSelection } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { markdownToDoc } from '../converters/md-to-doc.ts'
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

  it('leaves the caret before the hidden markers of an emptied styled word', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('a **bold** c<a>')))
    fixture.view.focus()
    await page.locate('.ProseMirror strong').dblClick()
    await userEvent.keyboard('{Backspace}X')
    expect(docToMarkdown(fixture.doc)).toBe('a X**** c\n')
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

describe('typing over a selection that crosses blocks', () => {
  it.each([
    ['- a\n- b\n- c\n', '- Xb\n- c\n'],
    ['1. a\n2. b\n', '1. Xb\n'],
    ['- [ ] a\n- [x] b\n', '- [ ] Xb\n'],
    ['# h\n\nb\n', '# Xb\n'],
    ['> a\n>\n> b\n', '> Xb\n'],
    ['> a\n\nb\n', '> X\n'],
    ['a\n\n# b\n', 'Xb\n'],
  ])('keeps the first block of %j', async (markdown, expected) => {
    using fixture = setupFixture()
    fixture.set(markdownToDoc(markdown))
    fixture.editor.dispatch({ selection: GardSelection.near(fixture.state, 0) })
    fixture.view.focus()
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    await userEvent.keyboard('X')
    expect(docToMarkdown(fixture.doc)).toBe(expected)
  })

  it('keeps typing after the first character', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'aa<a>aa'), n.paragraph('bb<b>bb')))
    fixture.view.focus()
    await userEvent.keyboard('xyz')
    expect(fixture.selectionSnapshot).toBe('aaxyz┃bb')
    expect(docToMarkdown(fixture.doc)).toBe('# aaxyzbb\n')
  })
})

describe('a selected horizontal rule', () => {
  it('comes back with one undo after typed text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('a<a>'), n.horizontalRule(), n.paragraph('b')))
    fixture.view.focus()
    await userEvent.keyboard('{ArrowDown}qr')
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    expect(docToMarkdown(fixture.doc)).toBe('a\n\n---\n\nb\n')
  })

  it('gives way to typed text', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('a<a>'), n.horizontalRule(), n.paragraph('b')))
    fixture.view.focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(fixture.state.selection).toBeInstanceOf(GardSelection.Node)
    await userEvent.keyboard('qr')
    expect(docToMarkdown(fixture.doc)).toBe('a\n\nqr\n\nb\n')
  })

  it('is selected with a click', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>a'), n.horizontalRule(), n.paragraph('b')))
    await page.locate('.ProseMirror .prosekit-horizontal-rule').click()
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
