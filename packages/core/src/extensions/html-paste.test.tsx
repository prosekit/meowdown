import { NO_BREAK_SPACE } from 'unicode-by-name'
import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupFixture } from '../testing/index.ts'

import { getNodeAttrs } from './doc-json.ts'

describe('paste rich-text HTML', () => {
  it('keeps bold and italic', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<p>hi <strong>bold</strong> and <em>italic</em></p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('hi **bold** and *italic*')
  })

  it('keeps a bullet list with formatted items', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<ul><li>one</li><li><strong>two</strong></li></ul>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('- one\n- **two**')
  })

  it('keeps a link', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<p>see <a href="https://x.com">link</a></p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('see [link](https://x.com)')
  })

  it('replaces the selection when pasting onto it', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>drop me<b>')))
    fixture.view.paste('<p><strong>kept</strong></p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('**kept**')
  })

  it('pastes plain text inside a code block without converting', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock('<a>')))
    fixture.view.paste('<p><strong>bold</strong></p>')
    // The handler bails; the default path inserts the HTML's text, no `**`.
    expect(editor.state.doc.textContent()).not.toContain('**')
  })

  it('leaves meowdown-native clipboard HTML to the default path', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste(
      '<p data-md="x **b** y" data-meowdown="" data-pm-slice="1 1 []">x <strong>b</strong> y</p>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('x **b** y')
  })

  it('leaves clipboard HTML from an older meowdown to the default path', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    // Pre-`data-meowdown` clipboard HTML: the editor DOM with `md-mark` spans.
    fixture.view.paste(
      '<div data-pm-slice="1 1 []"><p><span class="md-mark">**</span>b<span class="md-mark">**</span></p></div>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('**b**')
  })

  it('converts HTML from a foreign ProseMirror editor', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    // A foreign PM editor writes `data-pm-slice` without any meowdown signature;
    // its semantic tags must convert to markdown instead of losing the format.
    fixture.view.paste('<div data-pm-slice="1 1 []"><p>x <strong>b</strong> y</p></div>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('x **b** y')
  })

  it('converts a foreign task list into a meowdown task list', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste(
      '<ul data-type="taskList">' +
        '<li data-checked="false" data-type="taskItem"><label><input type="checkbox"></label><div><p>one</p></div></li>' +
        '<li data-checked="true" data-type="taskItem"><label><input type="checkbox" checked></label><div><p>two</p></div></li>' +
        '</ul>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('- [ ] one\n- [x] two')
    expect(getNodeAttrs(editor.state.doc.content[0]).kind).toBe('task')
  })

  it('keeps markdown punctuation in pasted prose unescaped', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<p><em>x</em> then [foo] and ~5 items</p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('*x* then [foo] and ~5 items')
  })

  it('does not lose a pasted line that starts with tildes', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    // The tilde run must stay escaped: bare `~~~` at the start of a line
    // would open a code fence that swallows the rest of the paste.
    fixture.view.paste('<p><em>x</em></p><p>~~~ keep me</p>')
    expect(docToMarkdown(editor.state.doc)).toContain('keep me')
  })
})

describe('paste styled plain text', () => {
  it('pastes code-editor line divs as markdown source', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    // VS Code wraps each copied source line in a styled div/span; the text is
    // markdown source and must not be escaped by the HTML conversion.
    fixture.view.paste(
      '<meta charset="utf-8"><div style="color:#abb2bf"><span>- [ ] one</span></div><div><span>- [x] two</span></div>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('- [ ] one\n- [x] two')
    expect(getNodeAttrs(editor.state.doc.content[0]).kind).toBe('task')
  })

  it('keeps active markdown syntax literal in plain HTML prose', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<p>**bold** and `code`</p>')
    expect(docToMarkdown(editor.state.doc)).toBe('\\*\\*bold\\*\\* and \\`code\\`\n')
  })

  it('keeps active markdown syntax literal in unstyled line divs', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<div>- literal item</div>')
    expect(docToMarkdown(editor.state.doc)).toBe('\\- literal item\n')
  })

  it('ignores styles outside line divs', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<style>body { color: red }</style><div>- literal item</div>')
    expect(docToMarkdown(editor.state.doc)).toBe('\\- literal item\n')
  })

  it('keeps blank-line structure from line divs', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<div style="color:red">aaa</div><div><br></div><div>bbb</div>')
    expect(docToMarkdown(editor.state.doc)).toBe('aaa\n\nbbb\n')
  })

  it('separates plain HTML paragraphs', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<p>aaa</p><p>bbb</p>')
    expect(docToMarkdown(editor.state.doc)).toBe('aaa\n\nbbb\n')
  })

  it('keeps non-breaking spaces in plain HTML prose', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    fixture.view.paste('<p>10&nbsp;kg</p>')
    expect(docToMarkdown(editor.state.doc)).toBe(`10${NO_BREAK_SPACE}kg\n`)
  })

  it('splits a paragraph when pasting a heading mid-sentence', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('foo<a>bar')))
    fixture.view.paste('<h1>Title</h1>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe('foo\n\n# Title\n\nbar')
  })

  it('pastes copied table cells cell by cell', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell('A'), n.tableHeaderCell('B')),
          n.tableRow(n.tableCell('<a>c1'), n.tableCell('c2')),
        ),
      ),
    )
    fixture.view.paste(
      '<table data-meowdown="" data-pm-slice="1 1 []"><tbody><tr data-meowdown="">' +
        '<td data-meowdown=""><p data-md="x1" data-meowdown="">x1</p></td>' +
        '<td data-meowdown=""><p data-md="x2" data-meowdown="">x2</p></td>' +
        '</tr></tbody></table>',
    )
    expect(docToMarkdown(editor.state.doc).trim()).toBe('| A | B |\n| --- | --- |\n| x1 | x2 |')
  })

  it('keeps a table intact when pasting a heading or multiple paragraphs into a cell', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell('A'), n.tableHeaderCell('B')),
          n.tableRow(n.tableCell('c<a>1'), n.tableCell('c2')),
        ),
      ),
    )
    fixture.view.paste('<h1>Title</h1>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe(
      '| A | B |\n| --- | --- |\n| cTitle1 | c2 |',
    )

    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell('A'), n.tableHeaderCell('B')),
          n.tableRow(n.tableCell('c<a>1'), n.tableCell('c2')),
        ),
      ),
    )
    fixture.view.paste('<p>aa</p><p>bb</p>')
    expect(docToMarkdown(editor.state.doc).trim()).toBe(
      '| A | B |\n| --- | --- |\n| caa bb1 | c2 |',
    )
    expect(editor.state.doc.textContent({ blockSeparator: '|' })).toContain('caa\nbb1')
  })
})
