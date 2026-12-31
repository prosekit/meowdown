import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupHeadlessFixture } from '../testing/headless.ts'

import { deleteBlock } from './commands.ts'

describe('insertMarkdown', () => {
  it('inserts a lone-paragraph fragment inline at the cursor', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello <a>world')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello world

      """
    `)

    expect(editor.commands.insertMarkdown('brave **new** ')).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello brave **new** world

      """
    `)
  })

  it('collapses an active selection instead of deleting it', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>Hello<b> world')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello world

      """
    `)

    editor.commands.insertMarkdown('Goodbye ')

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Goodbye Hello world

      """
    `)
  })

  it('inserts a multi-block fragment as blocks with the cursor at its end', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>'), n.paragraph('World')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      World

      """
    `)

    editor.commands.insertMarkdown('# Title\n\n- item')
    editor.commands.insertText({ text: '!' })

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      # Title

      - item!

      World

      """
    `)
  })

  it('undoes an inserted fragment as a single history entry', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    editor.commands.insertMarkdown('# Title\n\n- item')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      # Title

      - item

      """
    `)

    editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('ignores an empty or whitespace-only fragment', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    expect(editor.commands.insertMarkdown('')).toBe(false)
    expect(editor.commands.insertMarkdown('  \n\t ')).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('continues the last inserted block with the text after the caret', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>World')))
    editor.commands.insertMarkdown('# Title\n\n- item')
    editor.commands.insertText({ text: '!' })
    expect(docToMarkdown(fixture.doc)).toBe('Hello\n\n# Title\n\n- item!World\n')
  })
})

describe('insertTrigger', () => {
  it('inserts the trigger text at the cursor', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello <a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello 

      """
    `)

    expect(editor.commands.insertTrigger('/')).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello /

      """
    `)
  })

  it('prefixes a space after a non-space character', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    editor.commands.insertTrigger('[[')

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello [[

      """
    `)
  })

  it('does nothing in a code block', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('const a<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      \`\`\`
      const a
      \`\`\`

      """
    `)

    expect(editor.commands.insertTrigger('/')).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      \`\`\`
      const a
      \`\`\`

      """
    `)
  })

  it('ignores empty trigger text', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    expect(editor.commands.insertTrigger('')).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })
})

describe('turnIntoText', () => {
  it('turns a heading into a paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'He<a>llo')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      # Hello

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('returns false on a plain top-level paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('He<a>llo')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('unwraps a bullet list item', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('a<a>'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      a

      """
    `)
  })

  it('unwraps only the middle item of three', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('a')),
        n.list({ kind: 'bullet' }, n.paragraph('b<a>')),
        n.list({ kind: 'bullet' }, n.paragraph('c')),
      ),
    )
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a
      - b
      - c

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a

      b

      - c

      """
    `)
  })

  it('unwraps a checked task item, dropping the checkbox', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', checked: true }, n.paragraph('a<a>'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [x] a

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      a

      """
    `)
  })

  it('turns a nested item into a continuation paragraph of its parent', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(
        n.list(
          { kind: 'bullet' },
          n.paragraph('a'),
          n.list({ kind: 'bullet' }, n.paragraph('b<a>')),
        ),
      ),
    )
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a
        - b

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a

        b

      """
    `)
  })

  it('lifts a paragraph out of a blockquote', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('q<a>uote'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > quote

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      quote

      """
    `)
  })

  it('splits the quote when lifting its middle paragraph', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(n.blockquote(n.paragraph('one'), n.paragraph('t<a>wo'), n.paragraph('three'))),
    )
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > one
      >
      > two
      >
      > three

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > one

      two

      > three

      """
    `)
  })

  it('peels a heading inside a list item one layer per call', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.heading({ level: 1 }, 'foo<a>'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - # foo

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - foo

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      foo

      """
    `)
  })

  it('peels a list inside a blockquote one layer per call', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.blockquote(n.list({ kind: 'bullet' }, n.paragraph('a<a>')))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > - a

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > a

      """
    `)

    expect(editor.commands.turnIntoText()).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      a

      """
    `)
  })

  it('keeps the caret in the text', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'He<a>llo')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      # Hello

      """
    `)

    editor.commands.turnIntoText()
    editor.commands.insertText({ text: 'X' })

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      HeXllo

      """
    `)
  })
})

describe('deleteBlock', () => {
  it('deletes a block and puts the caret at the start of the next one', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Before'), n.codeBlock('code'), n.paragraph('After')))
    const pos = fixture.doc.child(0).nodeSize

    expect(editor.exec(deleteBlock(pos))).toBe(true)

    expect(docToMarkdown(fixture.doc)).toBe('Before\n\nAfter\n')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      "
      Before
      ┃After
      "
    `)
  })

  it('puts the caret at the end of the previous block after deleting the last block', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Before'), n.codeBlock('code')))
    const pos = fixture.doc.child(0).nodeSize

    expect(editor.exec(deleteBlock(pos))).toBe(true)

    expect(docToMarkdown(fixture.doc)).toBe('Before\n')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"Before┃"`)
  })

  it('leaves an empty paragraph after deleting the only block of the document', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('code')))

    expect(editor.exec(deleteBlock(0))).toBe(true)

    expect(fixture.doc.childCount).toBe(1)
    expect(fixture.doc.child(0).type.name).toBe('paragraph')
    expect(fixture.doc.child(0).content.size).toBe(0)
  })

  it('leaves an empty paragraph inside a container that would be left empty', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.blockquote(n.codeBlock('code')), n.paragraph('After')))

    expect(editor.exec(deleteBlock(1))).toBe(true)

    const blockquote = fixture.doc.child(0)
    expect(blockquote.type.name).toBe('blockquote')
    expect(blockquote.childCount).toBe(1)
    expect(blockquote.child(0).type.name).toBe('paragraph')
    expect(blockquote.child(0).content.size).toBe(0)
  })

  it('does nothing when no block starts at the position', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Text')))
    const doc = fixture.doc

    expect(editor.exec(deleteBlock(doc.content.size))).toBe(false)
    expect(fixture.doc).toBe(doc)
  })
})

describe('selectTextBetween', () => {
  it('moves positions between blocks to the nearest text', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.paragraph('bar')))
    const { doc } = fixture
    expect(editor.commands.selectTextBetween(doc.resolve(0), doc.resolve(doc.content.size))).toBe(
      true,
    )
    expect(fixture.selectionSnapshot).toBe('\n❰foo\nbar❱\n')
  })

  it('keeps the direction of a backward range', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo'), n.paragraph('bar')))
    const { doc } = fixture
    editor.commands.selectTextBetween(doc.resolve(doc.content.size), doc.resolve(0))
    expect(fixture.state.selection.anchor).toBe(9)
    expect(fixture.state.selection.head).toBe(1)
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
})

describe('setNodeAttrs', () => {
  it('updates the closest ancestor and keeps its other attributes', () => {
    const fixture = setupHeadlessFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', marker: '*' }, n.paragraph('a<a>'))))
    expect(editor.commands.setNodeAttrs({ type: 'list', attrs: { checked: true } })).toBe(true)
    expect(fixture.doc.child(0).attrs).toMatchObject({
      kind: 'task',
      marker: '*',
      checked: true,
    })
    expect(editor.commands.setNodeAttrs({ type: 'heading', attrs: { level: 1 } })).toBe(false)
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
