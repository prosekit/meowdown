import { NO_BREAK_SPACE } from 'unicode-by-name'
import { describe, expect, it } from 'vitest'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { defineClipboard } from '../wordgard/clipboard.ts'
import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'
import { ListItem, schema } from '../wordgard/schema.ts'
import { tableEditing } from '../wordgard/table.ts'

const table = '| A | B |\n| --- | --- |\n| c1 | c2 |'
function setupPaste(markdown = '', anchor = 1, head = anchor) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, tableEditing, defineClipboard()],
    doc: markdownToDoc(markdown),
    selection: GardSelection.range(anchor, head),
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

describe('paste rich-text HTML', () => {
  it('keeps bold and italic', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p>hi <strong>bold</strong> and <em>italic</em></p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('hi **bold** and *italic*')
  })

  it('keeps a bullet list with formatted items', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<ul><li>one</li><li><strong>two</strong></li></ul>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('- one\n- **two**')
  })

  it('keeps a link', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p>see <a href="https://x.com">link</a></p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('see [link](https://x.com)')
  })

  it('replaces the selection when pasting onto it', () => {
    using fixture = setupPaste('drop me', 1, 8)
    const { editor } = fixture
    editor.paste('<p><strong>kept</strong></p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('**kept**')
  })

  it('pastes plain text inside a code block without converting', () => {
    using fixture = setupPaste('```\n\n```')
    const { editor } = fixture
    editor.paste('<p><strong>bold</strong></p>')
    // The handler bails; the default path inserts the HTML's text, no `**`.
    expect(editor.state.doc.textContent()).not.toContain('**')
  })

  it('leaves meowdown-native clipboard HTML to the default path', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste(
      '<p data-md="x **b** y" data-meowdown="" data-pm-slice="1 1 []">x <strong>b</strong> y</p>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('x **b** y')
  })

  it('restores the original wikilink source from paragraph metadata', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p data-md="see [[note|Label]]" data-meowdown="">see Label</p>')
    expect(docToMarkdown(editor.state.doc)).toBe('see [[note|Label]]\n')
  })

  it('leaves clipboard HTML from an older meowdown to the default path', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    // Pre-`data-meowdown` clipboard HTML: the editor DOM with `md-mark` spans.
    editor.paste(
      '<div data-pm-slice="1 1 []"><p><span class="md-mark">**</span>b<span class="md-mark">**</span></p></div>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('**b**')
  })

  it('converts HTML from a foreign ProseMirror editor', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    // A foreign PM editor writes `data-pm-slice` without any meowdown signature;
    // its semantic tags must convert to markdown instead of losing the format.
    editor.paste('<div data-pm-slice="1 1 []"><p>x <strong>b</strong> y</p></div>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('x **b** y')
  })

  it('converts a foreign task list into a meowdown task list', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste(
      '<ul data-type="taskList">' +
        '<li data-checked="false" data-type="taskItem"><label><input type="checkbox"></label><div><p>one</p></div></li>' +
        '<li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked></label><div><p>two</p></div></li>' +
        '</ul>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('- [ ] one\n- [x] two')
    const first = editor.state.doc.firstChild
    expect(first?.isPlot && first.tag.is(ListItem) && first.tag.param.kind).toBe('task')
  })

  it('keeps markdown punctuation in pasted prose unescaped', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p><em>x</em> then [foo] and ~5 items</p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('*x* then [foo] and ~5 items')
  })

  it('does not lose a pasted line that starts with tildes', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    // The tilde run must stay escaped: bare `~~~` at the start of a line
    // would open a code fence that swallows the rest of the paste.
    editor.paste('<p><em>x</em></p><p>~~~ keep me</p>')
    expect(docToMarkdown(editor.state.doc)).toContain('keep me')
  })
})

describe('paste styled plain text', () => {
  it('pastes code-editor line divs as markdown source', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    // VS Code wraps each copied source line in a styled div/span; the text is
    // markdown source and must not be escaped by the HTML conversion.
    editor.paste(
      '<meta charset="utf-8"><div style="color:#abb2bf"><span>- [ ] one</span></div><div><span>- [x] two</span></div>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('- [ ] one\n- [x] two')
    const first = editor.state.doc.firstChild
    expect(first?.isPlot && first.tag.is(ListItem) && first.tag.param.kind).toBe('task')
  })

  it('keeps active markdown syntax literal in plain HTML prose', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p>**bold** and `code`</p>')
    expect(docToMarkdown(editor.state.doc)).toBe('\\*\\*bold\\*\\* and \\`code\\`\n')
  })

  it('keeps active markdown syntax literal in unstyled line divs', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<div>- literal item</div>')
    expect(docToMarkdown(editor.state.doc)).toBe('\\- literal item\n')
  })

  it('ignores styles outside line divs', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<style>body { color: red }</style><div>- literal item</div>')
    expect(docToMarkdown(editor.state.doc)).toBe('\\- literal item\n')
  })

  it('keeps blank-line structure from line divs', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<div style="color:red">aaa</div><div><br></div><div>bbb</div>')
    expect(docToMarkdown(editor.state.doc)).toBe('aaa\n\nbbb\n')
  })

  it('separates plain HTML paragraphs', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p>aaa</p><p>bbb</p>')
    expect(docToMarkdown(editor.state.doc)).toBe('aaa\n\nbbb\n')
  })

  it('keeps non-breaking spaces in plain HTML prose', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('<p>10&nbsp;kg</p>')
    expect(docToMarkdown(editor.state.doc)).toBe(`10${NO_BREAK_SPACE}kg\n`)
  })

  it('splits a paragraph when pasting a heading mid-sentence', () => {
    using fixture = setupPaste('foobar', 4)
    const { editor } = fixture
    editor.paste('<h1>Title</h1>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('foo\n\n# Title\n\nbar')
  })

  it('pastes copied table cells cell by cell', () => {
    using fixture = setupPaste(table, 16)
    const { editor } = fixture
    editor.paste(
      '<table data-meowdown="" data-pm-slice="1 1 []"><tbody><tr data-meowdown="">' +
        '<td data-meowdown=""><p data-md="x1" data-meowdown="">x1</p></td>' +
        '<td data-meowdown=""><p data-md="x2" data-meowdown="">x2</p></td>' +
        '</tr></tbody></table>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('| A | B |\n| --- | --- |\n| x1 | x2 |')
  })

  it('keeps a table intact when pasting a heading or multiple paragraphs into a cell', () => {
    using fixture = setupPaste(table, 17)
    const { editor } = fixture
    editor.paste('<h1>Title</h1>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe(
      '| A | B |\n| --- | --- |\n| cTitle1 | c2 |',
    )

    using next = setupPaste(table, 17)
    next.editor.paste('<p>aa</p><p>bb</p>')
    expect(docToMarkdown(next.editor.state.doc).trim()).toBe(
      '| A | B |\n| --- | --- |\n| caa bb1 | c2 |',
    )
    expect(next.editor.state.doc.textContent()).toContain('caa\nbb1')
  })
})
