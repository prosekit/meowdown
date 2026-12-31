import { isChromium, isFirefox } from '@meowdown/vitest/helpers'
import { sleep } from '@ocavue/utils'
import { createEditor, isAllSelection, isApple, isNodeSelection } from '@prosekit/core'
import { NodeSelection, TextSelection } from '@prosekit/pm/state'
import { describe, expect, it } from 'vitest'
import { cdp, page, userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'

import { defineEditorExtension } from './extension.ts'

describe('defineEditorExtension', () => {
  it('builds a document covering every node type', () => {
    const extension = defineEditorExtension()
    const editor = createEditor({ extension })
    const n = editor.nodes

    const doc = n.doc(
      n.heading({ level: 1 }, 'Title'),
      n.paragraph('A paragraph.'),
      n.blockquote(n.paragraph('A quote.')),
      n.list({ kind: 'bullet' }, n.paragraph('A bullet item.')),
      n.list({ kind: 'ordered', order: 1 }, n.paragraph('An ordered item.')),
      n.list({ kind: 'task', checked: false }, n.paragraph('A task item.')),
      n.codeBlock({ language: 'ts' }, 'const x = 1'),
      n.table(
        n.tableRow(n.tableHeaderCell(n.paragraph('H1')), n.tableHeaderCell(n.paragraph('H2'))),
        n.tableRow(n.tableCell(n.paragraph('A1')), n.tableCell(n.paragraph('B1'))),
      ),
      n.horizontalRule(),
      n.htmlComment({ content: '<!-- a comment -->' }),
    )

    expect(doc.toJSON()).toMatchInlineSnapshot(`
      {
        "attrs": {
          "frontmatter": null,
          "frontmatterTight": false,
        },
        "content": [
          {
            "attrs": {
              "closingHashes": null,
              "level": 1,
              "setextUnderline": null,
            },
            "content": [
              {
                "text": "Title",
                "type": "text",
              },
            ],
            "type": "heading",
          },
          {
            "content": [
              {
                "text": "A paragraph.",
                "type": "text",
              },
            ],
            "type": "paragraph",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "text": "A quote.",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "blockquote",
          },
          {
            "attrs": {
              "checked": false,
              "collapsed": false,
              "kind": "bullet",
              "marker": null,
              "markerGap": 1,
              "order": null,
              "taskMarker": null,
            },
            "content": [
              {
                "content": [
                  {
                    "text": "A bullet item.",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "list",
          },
          {
            "attrs": {
              "checked": false,
              "collapsed": false,
              "kind": "ordered",
              "marker": null,
              "markerGap": 1,
              "order": 1,
              "taskMarker": null,
            },
            "content": [
              {
                "content": [
                  {
                    "text": "An ordered item.",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "list",
          },
          {
            "attrs": {
              "checked": false,
              "collapsed": false,
              "kind": "task",
              "marker": null,
              "markerGap": 1,
              "order": null,
              "taskMarker": null,
            },
            "content": [
              {
                "content": [
                  {
                    "text": "A task item.",
                    "type": "text",
                  },
                ],
                "type": "paragraph",
              },
            ],
            "type": "list",
          },
          {
            "attrs": {
              "fenceLength": null,
              "fenceStyle": null,
              "language": "ts",
            },
            "content": [
              {
                "text": "const x = 1",
                "type": "text",
              },
            ],
            "type": "codeBlock",
          },
          {
            "content": [
              {
                "content": [
                  {
                    "attrs": {
                      "align": null,
                      "colspan": 1,
                      "colwidth": null,
                      "rowspan": 1,
                    },
                    "content": [
                      {
                        "content": [
                          {
                            "text": "H1",
                            "type": "text",
                          },
                        ],
                        "type": "paragraph",
                      },
                    ],
                    "type": "tableHeaderCell",
                  },
                  {
                    "attrs": {
                      "align": null,
                      "colspan": 1,
                      "colwidth": null,
                      "rowspan": 1,
                    },
                    "content": [
                      {
                        "content": [
                          {
                            "text": "H2",
                            "type": "text",
                          },
                        ],
                        "type": "paragraph",
                      },
                    ],
                    "type": "tableHeaderCell",
                  },
                ],
                "type": "tableRow",
              },
              {
                "content": [
                  {
                    "attrs": {
                      "align": null,
                      "colspan": 1,
                      "colwidth": null,
                      "rowspan": 1,
                    },
                    "content": [
                      {
                        "content": [
                          {
                            "text": "A1",
                            "type": "text",
                          },
                        ],
                        "type": "paragraph",
                      },
                    ],
                    "type": "tableCell",
                  },
                  {
                    "attrs": {
                      "align": null,
                      "colspan": 1,
                      "colwidth": null,
                      "rowspan": 1,
                    },
                    "content": [
                      {
                        "content": [
                          {
                            "text": "B1",
                            "type": "text",
                          },
                        ],
                        "type": "paragraph",
                      },
                    ],
                    "type": "tableCell",
                  },
                ],
                "type": "tableRow",
              },
            ],
            "type": "table",
          },
          {
            "attrs": {
              "marker": null,
            },
            "type": "horizontalRule",
          },
          {
            "attrs": {
              "content": "<!-- a comment -->",
            },
            "type": "htmlComment",
          },
        ],
        "type": "doc",
      }
    `)
  })
})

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

  it('keeps the block type of a task list', async () => {
    expect(await typeOverFirstLine('- [ ] a\n- [x] b\n')).toBe('- [ ] Xb\n')
  })

  it('keeps the block type of a heading', async () => {
    expect(await typeOverFirstLine('# h\n\nb\n')).toBe('# Xb\n')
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

describe('gap cursor', () => {
  const gapCursor = page.locate('.ProseMirror .ProseMirror-gapcursor')

  it('puts a gap cursor above a table at the document start', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(
      n.doc(n.table(n.tableRow(n.tableHeaderCell(n.paragraph('a')))), n.paragraph('after')),
    )
    view.dispatch(fixture.state.tr.setSelection(NodeSelection.create(fixture.doc, 0)))
    view.focus()
    await userEvent.keyboard('{ArrowUp}')
    await expect.element(gapCursor).toBeInTheDocument()
    expect(fixture.state.selection.head).toBe(0)
    await expect.element(page.getByTestId('virtual-caret')).not.toBeVisible()
  })

  it('opens a paragraph at the gap when the user types', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(
      n.doc(n.table(n.tableRow(n.tableHeaderCell(n.paragraph('a')))), n.paragraph('after')),
    )
    view.dispatch(fixture.state.tr.setSelection(NodeSelection.create(fixture.doc, 0)))
    view.focus()
    await userEvent.keyboard('{ArrowUp}')
    await userEvent.keyboard('x')
    expect(fixture.doc.child(0).toString()).toBe('paragraph("x")')
  })
})

function setupAtEnd(text: string) {
  const fixture = setupFixture()
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(`${text}<a>`)))
  fixture.view.focus()
  return fixture
}

describe('undo grouping', () => {
  it('starts a new event for text typed after a pause', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('d')
    await sleep(300)
    await userEvent.keyboard('e')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcd\n')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abc\n')
  })

  it('starts a new event for text typed at another position', async () => {
    using fixture = setupAtEnd('abc')
    await userEvent.keyboard('d')
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await userEvent.keyboard('x')
    fixture.editor.commands.undo()
    expect(docToMarkdown(fixture.doc)).toBe('abcd\n')
  })
})

function setupText(...paragraphs: string[]): Fixture {
  const fixture = setupFixture()
  const { n } = fixture
  fixture.set(n.doc(paragraphs.map((text) => n.paragraph(text))))
  fixture.view.focus()
  return fixture
}

describe.runIf(isApple)('Emacs keys', () => {
  it('Ctrl-a and Ctrl-e go to the edges of the paragraph', async () => {
    using fixture = setupText('one', 'tw<a>o')
    await userEvent.keyboard('{Control>}a{/Control}')
    expect(fixture.selectionSnapshot).toBe('\none\n┃two\n')
    await userEvent.keyboard('{Control>}e{/Control}')
    expect(fixture.selectionSnapshot).toBe('\none\ntwo┃\n')
  })

  // TODO: Firefox does not map Ctrl-h to a backward delete.
  it.skipIf(isFirefox())('Ctrl-h deletes backward and joins paragraphs', async () => {
    using fixture = setupText('one', 't<a>wo')
    await userEvent.keyboard('{Control>}h{/Control}')
    expect(fixture.selectionSnapshot).toBe('\none\n┃wo\n')
    await userEvent.keyboard('{Control>}h{/Control}')
    expect(fixture.selectionSnapshot).toBe('one┃wo')
  })

  // TODO: Firefox does not map Ctrl-d to a forward delete.
  it.skipIf(isFirefox())('Ctrl-d deletes forward and joins paragraphs', async () => {
    using fixture = setupText('on<a>e', 'two')
    await userEvent.keyboard('{Control>}d{/Control}')
    expect(fixture.selectionSnapshot).toBe('\non┃\ntwo\n')
    await userEvent.keyboard('{Control>}d{/Control}')
    expect(fixture.selectionSnapshot).toBe('on┃two')
  })
})

// A software keyboard edits with no usable `keydown`: only `beforeinput` names
// the edit.
describe.runIf(isChromium())('native editing commands without a key', () => {
  async function runEditingCommand(command: string): Promise<void> {
    await cdp().send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'Unidentified',
      windowsVirtualKeyCode: 229,
      commands: [command],
    })
    await cdp().send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Unidentified',
      windowsVirtualKeyCode: 229,
    })
  }

  it('deleteBackward deletes one character', async () => {
    using fixture = setupText('one<a>')
    await runEditingCommand('deleteBackward')
    await expect.poll(() => fixture.selectionSnapshot).toBe('on┃')
  })

  it('deleteBackward at a paragraph start joins the paragraphs', async () => {
    using fixture = setupText('one', '<a>two')
    await runEditingCommand('deleteBackward')
    await expect.poll(() => fixture.selectionSnapshot).toBe('one┃two')
  })

  it('insertNewline splits the paragraph', async () => {
    using fixture = setupText('one<a>two')
    await runEditingCommand('insertNewline')
    await expect.poll(() => docToMarkdown(fixture.doc)).toBe('one\n\ntwo\n')
  })
})

const virtualSelection = page.locate('.ProseMirror .prosekit-virtual-selection')

describe('virtual selection', () => {
  it('shows the selected text while the focus is outside the editor', async () => {
    const input = document.createElement('input')
    document.body.append(input)
    using cleanup = new DisposableStack()
    cleanup.defer(() => input.remove())

    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('one <a>two<b> three')))
    fixture.view.focus()
    await expect.element(virtualSelection).not.toBeInTheDocument()

    await userEvent.click(page.elementLocator(input))
    await expect.element(virtualSelection).toHaveTextContent('two')

    fixture.view.focus()
    await expect.element(virtualSelection).not.toBeInTheDocument()
    expect(fixture.selectionSnapshot).toBe('one ❰two❱ three')
  })
})
