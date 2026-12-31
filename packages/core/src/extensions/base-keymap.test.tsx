import { isAllSelection, isNodeSelection } from '@prosekit/core'
import { NodeSelection, TextSelection } from '@prosekit/pm/state'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture } from '../testing/index.ts'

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
    expect(fixture.doc.toJSON()).toEqual(expected.toJSON())
  })

  it('keeps an empty heading', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.heading({ level: 2 }, '<a>')))
    fixture.view.focus()
    await userEvent.keyboard('{Enter}x')
    const expected = n.doc(n.heading({ level: 2 }), n.paragraph('x'))
    expect(fixture.doc.toJSON()).toEqual(expected.toJSON())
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
    expect(fixture.doc.toJSON()).toEqual(expected.toJSON())
  })

  it('opens a paragraph after a selected horizontal rule', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    const rule = n.horizontalRule()
    fixture.set(n.doc(n.paragraph('a'), rule, n.paragraph('b')))
    fixture.view.dispatch(fixture.state.tr.setSelection(NodeSelection.create(fixture.doc, 3)))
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
    expect(isNodeSelection(fixture.state.selection)).toBe(true)
    await userEvent.keyboard('{Backspace}')
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\nbar\n')
  })

  it('puts the caret before the hidden markers of an emptied styled word', async () => {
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
    expect(isNodeSelection(fixture.state.selection)).toBe(true)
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
    expect(isAllSelection(fixture.state.selection)).toBe(true)
    expect([fixture.state.selection.from, fixture.state.selection.to]).toEqual([0, 10])
    await userEvent.keyboard('{Backspace}x')
    expect(docToMarkdown(fixture.doc)).toBe('x\n')
  })
})

describe('typing over a selection that crosses blocks', () => {
  async function typeOverFirstLine(markdown: string): Promise<string> {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    fixture.set(markdownToDoc(markdown, { nodes: fixture.n }))
    fixture.view.dispatch(fixture.state.tr.setSelection(TextSelection.atStart(fixture.doc)))
    fixture.view.focus()
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}')
    await userEvent.keyboard('X')
    return docToMarkdown(fixture.doc)
  }

  it('keeps the block type of a bullet list', async () => {
    expect(await typeOverFirstLine('- a\n- b\n- c\n')).toBe('- Xb\n- c\n')
  })

  it('keeps the block type of an ordered list', async () => {
    expect(await typeOverFirstLine('1. a\n2. b\n')).toBe('1. Xb\n')
  })

  it('keeps the block type of a task list', async () => {
    expect(await typeOverFirstLine('- [ ] a\n- [x] b\n')).toBe('- [ ] Xb\n')
  })

  it('keeps the block type of a heading', async () => {
    expect(await typeOverFirstLine('# h\n\nb\n')).toBe('# Xb\n')
  })

  it('keeps the block type of a blockquote', async () => {
    expect(await typeOverFirstLine('> a\n>\n> b\n')).toBe('> Xb\n')
  })

  it('keeps the block type of a blockquote before a paragraph', async () => {
    expect(await typeOverFirstLine('> a\n\nb\n')).toBe('> X\n')
  })

  it('keeps the block type of a paragraph before a heading', async () => {
    expect(await typeOverFirstLine('a\n\n# b\n')).toBe('Xb\n')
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
