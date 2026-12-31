import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

function setupParagraph() {
  const fixture = setupHeadlessFixture()
  const { n } = fixture
  fixture.set(n.doc(n.paragraph('foo<a>bar')))
  return fixture
}

describe('setCodeBlock', () => {
  it('turns the paragraph into a code block and keeps the caret', () => {
    const fixture = setupParagraph()
    const { editor } = fixture
    expect(editor.commands.setCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('```js\nfoobar\n```\n')
    expect(fixture.selectionSnapshot).toBe('foo┃bar')
  })
})

describe('insertCodeBlock', () => {
  it('adds an empty code block next to the paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>'), n.paragraph('bar')))
    expect(editor.commands.insertCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('foo\n\n```js\n```\n\nbar\n')
  })
})

describe('toggleCodeBlock', () => {
  it('turns a paragraph into a code block and back', () => {
    const fixture = setupParagraph()
    const { editor } = fixture
    expect(editor.commands.toggleCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('```js\nfoobar\n```\n')
    expect(editor.commands.toggleCodeBlock({ language: 'js' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('foobar\n')
    expect(fixture.selectionSnapshot).toBe('foo┃bar')
  })
})

describe('setCodeBlockAttrs', () => {
  it('changes the language and keeps the fence style', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js', fenceStyle: 'tilde' }, 'foo<a>')))
    expect(editor.commands.setCodeBlockAttrs({ language: 'ts' })).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('~~~ts\nfoo\n~~~\n')
  })

  it('does not apply outside a code block', () => {
    const fixture = setupParagraph()
    const { editor } = fixture
    expect(editor.commands.setCodeBlockAttrs({ language: 'ts' })).toBe(false)
  })
})
