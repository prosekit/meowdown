import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import { getNodeAttrs, nodeToJSON } from './doc-json.ts'

describe('insertText', () => {
  it('replaces the selection and moves the caret after the text', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>foo<b> bar')))
    editor.commands.insertText({ text: 'x\ny' })
    expect(fixture.doc.eq(n.doc(n.paragraph('x\ny bar')))).toBe(true)
    editor.commands.insertText({ text: '!' })
    expect(fixture.doc.eq(n.doc(n.paragraph('x\ny! bar')))).toBe(true)
  })

  it('replaces an explicit range and keeps the caret', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo bar<a>')))
    editor.commands.insertText({ text: 'quux', from: 1, to: 4 })
    expect(fixture.selectionSnapshot).toBe('quux bar┃')
  })
})

describe('setBlockType', () => {
  it('changes every selected textblock', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('a<a>'), n.blockquote(n.paragraph('b<b>')), n.paragraph('c')))
    expect(editor.commands.setHeading({ level: 2 })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('## a\n\n> ## b\n\nc\n')
    expect(editor.commands.setParagraph()).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('a\n\n> b\n\nc\n')
  })

  it('applies when every selected block already has the level', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 2 }, 'a<a>'), n.heading({ level: 2 }, 'b<b>')))
    expect(editor.commands.setHeading.canExec({ level: 2 })).toBe(true)
    expect(editor.commands.setHeading({ level: 2 })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('## a\n\n## b\n')
  })

  it('does not apply in a table cell', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.table(n.tableRow(n.tableHeaderCell('a<a>')))))
    expect(editor.commands.setHeading({ level: 1 })).toBe(false)
  })
})

describe('setNodeAttrs', () => {
  it('updates the closest ancestor and keeps its other attributes', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', marker: '*' }, n.paragraph('a<a>'))))
    expect(editor.commands.setNodeAttrs({ type: 'list', attrs: { checked: true } })).toBe(true)
    expect(getNodeAttrs(fixture.doc.content[0])).toMatchObject({
      kind: 'task',
      marker: '*',
      checked: true,
    })
    expect(editor.commands.setNodeAttrs({ type: 'heading', attrs: { level: 1 } })).toBe(false)
  })
})

describe('insertNode', () => {
  it('inserts a block next to the nearest edge of the textblock', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.paragraph('bar')))
    expect(editor.commands.insertHeading({ level: 1 })).toBe(true)
    const expected = n.doc(n.paragraph('foo'), n.heading({ level: 1 }), n.paragraph('bar'))
    expect(nodeToJSON(fixture.doc)).toEqual(nodeToJSON(expected))
  })
})

describe('insertHorizontalRule', () => {
  it('splits the paragraph at the caret', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>bar')))
    expect(editor.commands.insertHorizontalRule()).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n---\n\nbar\n')
  })

  it('replaces an empty paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.paragraph('<a>'), n.paragraph('bar')))
    expect(editor.commands.insertHorizontalRule()).toBe(true)
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n---\n\nxbar\n')
  })

  it('changes nothing in a table cell', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.table(n.tableRow(n.tableHeaderCell('a<a>')))))
    editor.commands.insertHorizontalRule()
    expect(docToMarkdown(fixture.doc)).toBe('| a |\n| --- |\n')
  })
})

describe('insertDefaultBlock', () => {
  it('opens an empty paragraph after the current block', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'a<a>'), n.paragraph('b')))
    expect(editor.commands.insertDefaultBlock()).toBe(true)
    editor.commands.insertText({ text: 'x' })
    expect(docToMarkdown(fixture.doc)).toBe('# a\n\nx\n\nb\n')
  })
})

describe('insertMarkdown', () => {
  it('continues the last inserted block with the text after the caret', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>World')))
    editor.commands.insertMarkdown('# Title\n\n- item')
    editor.commands.insertText({ text: '!' })
    expect(docToMarkdown(fixture.doc)).toBe('Hello\n\n# Title\n\n- item!World\n')
  })

  it('continues the last cell of an inserted table with the text after the caret', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>World')))
    editor.commands.insertMarkdown('| a |\n| --- |')
    editor.commands.insertText({ text: '!' })
    expect(docToMarkdown(fixture.doc)).toBe('Hello\n\n| a!World |\n| --- |\n')
  })
})

describe('selectTextBetween', () => {
  it('moves positions between blocks to the nearest text', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.paragraph('bar')))
    const { doc } = fixture
    editor.commands.selectTextBetween(doc.resolve(0), doc.resolve(10))
    expect([fixture.state.selection.anchor, fixture.state.selection.head]).toEqual([1, 9])
  })
})
