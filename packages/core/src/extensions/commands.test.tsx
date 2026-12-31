import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { undo } from 'wordgard/history'

import { setupFixture } from '../wordgard/blocks-fixture.ts'
import {
  insertMarkdown,
  turnIntoText,
  deleteBlock,
  selectTextBetween,
} from '../wordgard/commands.ts'
import { docToMarkdown } from '../wordgard/converters.ts'
import { insertTrigger } from '../wordgard/links-trigger.ts'

describe('insertMarkdown', () => {
  it('inserts a lone-paragraph fragment inline at the cursor', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello <a>world')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello world

      """
    `)

    expect(Command.dispatch(editor, insertMarkdown, 'brave **new** ')).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello brave **new** world

      """
    `)
  })

  it('collapses an active selection instead of deleting it', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>Hello<b> world')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello world

      """
    `)

    Command.dispatch(editor, insertMarkdown, 'Goodbye ')

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Goodbye Hello world

      """
    `)
  })

  it('inserts a multi-block fragment as blocks with the cursor at its end', async () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>'), n.paragraph('World')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      World

      """
    `)

    Command.dispatch(editor, insertMarkdown, '# Title\n\n- item')
    editor.focus()
    await userEvent.keyboard('!')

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
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    Command.dispatch(editor, insertMarkdown, '# Title\n\n- item')
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      # Title

      - item

      """
    `)

    Command.dispatch(editor, undo)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('ignores an empty or whitespace-only fragment', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    expect(Command.dispatch(editor, insertMarkdown, '')).toBe(false)
    expect(Command.dispatch(editor, insertMarkdown, '  \n\t ')).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })
})

describe('insertTrigger', () => {
  it('inserts the trigger text at the cursor', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello <a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello 

      """
    `)

    expect(insertTrigger(editor, '/')).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello /

      """
    `)
  })

  it('prefixes a space after a non-space character', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    insertTrigger(editor, '[[')

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello [[

      """
    `)
  })

  it('does nothing in a code block', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('const a<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      \`\`\`
      const a
      \`\`\`

      """
    `)

    expect(insertTrigger(editor, '/')).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      \`\`\`
      const a
      \`\`\`

      """
    `)
  })

  it('ignores empty trigger text', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Hello<a>')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    expect(insertTrigger(editor, '')).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })
})

describe('turnIntoText', () => {
  it('turns a heading into a paragraph', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'He<a>llo')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      # Hello

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('returns false on a plain top-level paragraph', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('He<a>llo')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(false)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      Hello

      """
    `)
  })

  it('unwraps a bullet list item', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('a<a>'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      a

      """
    `)
  })

  it('unwraps only the middle item of three', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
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

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a

      b

      - c

      """
    `)
  })

  it('unwraps a checked task item, dropping the checkbox', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'task', checked: true }, n.paragraph('a<a>'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - [x] a

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      a

      """
    `)
  })

  it('turns a nested item into a continuation paragraph of its parent', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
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

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - a

        b

      """
    `)
  })

  it('lifts a paragraph out of a blockquote', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.blockquote(n.paragraph('q<a>uote'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > quote

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      quote

      """
    `)
  })

  it('splits the quote when lifting its middle paragraph', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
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

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > one

      two

      > three

      """
    `)
  })

  it('peels a heading inside a list item one layer per call', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.heading({ level: 1 }, 'foo<a>'))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - # foo

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      - foo

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      foo

      """
    `)
  })

  it('peels a list inside a blockquote one layer per call', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.blockquote(n.list({ kind: 'bullet' }, n.paragraph('a<a>')))))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > - a

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      > a

      """
    `)

    expect(Command.dispatch(editor, turnIntoText)).toBe(true)
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      a

      """
    `)
  })

  it('keeps the caret in the text', async () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.heading({ level: 1 }, 'He<a>llo')))
    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      # Hello

      """
    `)

    Command.dispatch(editor, turnIntoText)
    editor.focus()
    await userEvent.keyboard('X')

    expect(docToMarkdown(fixture.doc)).toMatchInlineSnapshot(`
      """
      HeXllo

      """
    `)
  })
})

describe('deleteBlock', () => {
  it('deletes a block and puts the caret at the start of the next one', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Before'), n.codeBlock('code'), n.paragraph('After')))
    const pos = fixture.doc.content[0].length

    expect(Command.dispatch(editor, deleteBlock, pos)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toBe('Before\n\nAfter\n')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`
      """
      Before
      ┃After
      """
    `)
  })

  it('puts the caret at the end of the previous block after deleting the last block', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Before'), n.codeBlock('code')))
    const pos = fixture.doc.content[0].length

    expect(Command.dispatch(editor, deleteBlock, pos)).toBe(true)

    expect(docToMarkdown(fixture.doc)).toBe('Before\n')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"Before┃"`)
  })

  it('leaves an empty paragraph after deleting the only block of the document', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('code')))

    expect(Command.dispatch(editor, deleteBlock, 0)).toBe(true)

    expect(fixture.doc.eq(n.doc(n.paragraph()))).toBe(true)
  })

  it('leaves an empty paragraph inside a container that would be left empty', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.blockquote(n.codeBlock('code')), n.paragraph('After')))

    expect(Command.dispatch(editor, deleteBlock, 1)).toBe(true)

    expect(fixture.doc.eq(n.doc(n.blockquote(n.paragraph()), n.paragraph('After')))).toBe(true)
  })

  it('does nothing when no block starts at the position', () => {
    using fixture = setupFixture()
    const { view: editor, n } = fixture
    fixture.set(n.doc(n.paragraph('Text')))
    const doc = fixture.doc

    expect(Command.dispatch(editor, deleteBlock, doc.length)).toBe(false)
    expect(fixture.doc).toBe(doc)
  })
})

it('inserts literal Markdown in single paragraph mode', () => {
  using fixture = setupFixture({ extensionOptions: { singleParagraph: true } })
  expect(fixture.editor.insertMarkdown('# Title\n\n- item')).toBe(true)
  expect(fixture.editor.getMarkdown()).toBe('# Title\n- item')
})

it('keeps frontmatter when deleting the only visible block', () => {
  using fixture = setupFixture({
    extensionOptions: { frontmatter: true, initialMarkdown: '---\ntitle: test\n---\n\nBody' },
  })
  expect(Command.dispatch(fixture.view, deleteBlock, 1)).toBe(true)
  expect(fixture.doc.content).toHaveLength(2)
  expect(fixture.editor.insertMarkdown('Text')).toBe(true)
  expect(fixture.editor.getMarkdown()).toBe('---\ntitle: test\n---\n\nText\n')
})

it('selects text between the outer document edges in reverse', () => {
  using fixture = setupFixture()
  const { n, view } = fixture
  fixture.set(n.doc(n.paragraph('one<a>'), n.paragraph('two')))
  expect(Command.dispatch(view, selectTextBetween, { anchor: fixture.doc.length, head: 0 })).toBe(
    true,
  )
  expect(view.state.selection.anchor).toBe(fixture.doc.length - 1)
  expect(view.state.selection.head).toBe(1)
})
