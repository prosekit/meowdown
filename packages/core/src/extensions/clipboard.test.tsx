import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { returnTrue } from '@ocavue/utils'
import { pasteHTML, pasteText } from '@prosekit/core/test'
import type { EditorNode } from '@prosekit/pm/model'
import { TextSelection } from '@prosekit/pm/state'
import { formatHTML } from 'diffable-html-snapshot'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { resolveWikilinkAlias, setupFixture, type Fixture } from '../testing/index.ts'

import { headingClipboardDOM, paragraphClipboardDOM } from './clipboard.ts'
import type { MarkMode } from './mark-mode.ts'
import { isNodeOfType } from './node-names.ts'

/**
 * The clipboard HTML of the whole document as a closed slice: the shape a
 * block copy (e.g. a block handle drag) produces, where `transformCopied`
 * (`unwrapListSlice`) does not fire.
 */
function captureClipboardHTML(fixture: Fixture, markdown: string): string {
  const { editor, view } = fixture
  fixture.set(markdownToDoc(markdown, { nodes: editor.nodes }))
  const doc = view.state.doc
  return view.serializeForClipboard(doc.slice(0, doc.content.size)).dom.innerHTML
}

/**
 * The clipboard HTML of a select-all text selection, `transformCopied` included.
 */
function captureSelectionHTML(fixture: Fixture, markdown: string): string {
  const { editor, view } = fixture
  fixture.set(markdownToDoc(markdown, { nodes: editor.nodes }))
  const doc = view.state.doc
  const selection = TextSelection.between(doc.resolve(0), doc.resolve(doc.content.size))
  view.dispatch(view.state.tr.setSelection(selection))
  return view.serializeForClipboard(view.state.selection.content()).dom.innerHTML
}

function pasteIntoEmptyDoc(html: string): string {
  using target = setupFixture()
  const { n, view } = target
  target.set(n.doc(n.paragraph()))
  pasteHTML(view, html)
  return docToMarkdown(view.state.doc)
}

function roundTrip(markdown: string): string {
  using source = setupFixture()
  return pasteIntoEmptyDoc(captureClipboardHTML(source, markdown))
}

describe('clipboard HTML', () => {
  it('serializes a document to semantic HTML', () => {
    using fixture = setupFixture()
    const html = captureClipboardHTML(fixture, '## Title\n\nplain **bold** text')
    expect(formatHTML(html)).toMatchInlineSnapshot(`
      "
      <h2
        data-md="Title"
        data-meowdown
        data-pm-slice="0 0 []"
      >
        Title
      </h2>
      <p
        data-md="plain **bold** text"
        data-meowdown
      >
        plain
        <strong>
          bold
        </strong>
        text
      </p>
      "
    `)
  })

  it('serializes an image with its title and size', () => {
    using fixture = setupFixture()
    const html = captureClipboardHTML(
      fixture,
      '![cat](cat.png "Title")<!-- {"width":120,"height":80} -->',
    )
    expect(formatHTML(html)).toMatchInlineSnapshot(`
      "
      <p
        data-md="![cat](cat.png &quot;Title&quot;)&lt;!-- {&quot;width&quot;:120,&quot;height&quot;:80} --&gt;"
        data-meowdown
        data-pm-slice="0 0 []"
      >
        <img
          alt="cat"
          height="80"
          src="cat.png"
          title="Title"
          width="120"
        >
      </p>
      "
    `)
  })

  it('serializes a file pill as a link', () => {
    using fixture = setupFixture({ extensionOptions: { resolveFileLink: returnTrue } })
    const html = captureClipboardHTML(fixture, 'see [report.pdf](assets/report.pdf)')
    expect(formatHTML(html)).toMatchInlineSnapshot(`
      "
      <p
        data-md="see [report.pdf](assets/report.pdf)"
        data-meowdown
        data-pm-slice="0 0 []"
      >
        see
        <a href="assets/report.pdf">
          report.pdf
        </a>
      </p>
      "
    `)
  })

  it('stamps data-meowdown on every top-level element', () => {
    using fixture = setupFixture()
    const html = captureClipboardHTML(fixture, '- one\n- two\n\n```js\ncode\n```')
    expect(formatHTML(html)).toMatchInlineSnapshot(`
      "
      <ul
        data-meowdown
        data-pm-slice="0 0 []"
      >
        <li
          class="prosemirror-flat-list"
          data-list-kind="bullet"
        >
          <p
            data-md="one"
            data-meowdown
          >
            one
          </p>
        </li>
        <li
          class="prosemirror-flat-list"
          data-list-kind="bullet"
        >
          <p
            data-md="two"
            data-meowdown
          >
            two
          </p>
        </li>
      </ul>
      <pre
        data-code-block
        data-language="js"
        data-meowdown
      >
        <code class="language-js">
          code
        </code>
      </pre>
      "
    `)
  })
})

describe('clipboard round trip', () => {
  it('round-trips a heading with inline marks', () => {
    expect(roundTrip('### a **b** `c`')).toMatchInlineSnapshot(`
      """
      ### a **b** \`c\`

      """
    `)
  })

  it('round-trips a setext heading', () => {
    expect(roundTrip('title\n=====')).toMatchInlineSnapshot(`
      """
      title
      =====

      """
    `)
  })

  it('round-trips a heading with closing hashes', () => {
    expect(roundTrip('## title ##')).toMatchInlineSnapshot(`
      """
      ## title ##

      """
    `)
  })

  it('round-trips a nested list', () => {
    expect(roundTrip('- parent\n  - child')).toMatchInlineSnapshot(`
      """
      - parent
        - child

      """
    `)
  })

  it('round-trips a round task', () => {
    expect(roundTrip('+ [ ] Task')).toMatchInlineSnapshot(`
      """
      + [ ] Task

      """
    `)
  })

  it('round-trips a blockquote with two paragraphs', () => {
    expect(roundTrip('> one\n>\n> two')).toMatchInlineSnapshot(`
      """
      > one
      >
      > two

      """
    `)
  })

  it('round-trips a fenced code block', () => {
    expect(roundTrip('~~~~js\nconst x = 1\n~~~~')).toMatchInlineSnapshot(`
      """
      ~~~~js
      const x = 1
      ~~~~

      """
    `)
  })

  it('round-trips a table', () => {
    expect(roundTrip('| a | b |\n| :-: | - |\n| 1 | 2 |')).toMatchInlineSnapshot(`
      """
      | a | b |
      | :-: | --- |
      | 1 | 2 |

      """
    `)
  })

  it('round-trips an ordered list', () => {
    expect(roundTrip('1. first\n2. second')).toMatchInlineSnapshot(`
      """
      1. first
      2. second

      """
    `)
  })

  it('round-trips a thematic break with a non-canonical marker', () => {
    expect(roundTrip('before\n\n* * *\n\nafter')).toMatchInlineSnapshot(`
      """
      before

      * * *

      after

      """
    `)
  })

  it('round-trips an html comment', () => {
    expect(roundTrip('before\n\n<!-- note -->\n\nafter')).toMatchInlineSnapshot(`
      """
      before

      <!-- note -->

      after

      """
    `)
  })

  it('round-trips gap paragraphs', () => {
    expect(roundTrip('aaa\n\n\n\nbbb')).toMatchInlineSnapshot(`
      """
      aaa



      bbb

      """
    `)
  })

  it('round-trips a wikilink with a display alias', () => {
    expect(roundTrip('see [[note|alias]] end')).toMatchInlineSnapshot(`
      """
      see [[note|alias]] end

      """
    `)
  })

  it('round-trips an inline image', () => {
    expect(roundTrip('see ![cat](https://example.com/cat.png) end')).toMatchInlineSnapshot(`
      """
      see ![cat](https://example.com/cat.png) end

      """
    `)
  })

  it('round-trips inline math', () => {
    expect(roundTrip('see $E=mc^2$ end')).toMatchInlineSnapshot(`
      """
      see $E=mc^2$ end

      """
    `)
  })

  it('round-trips a soft break inside a paragraph', () => {
    expect(roundTrip('line1\nline2')).toMatchInlineSnapshot(`
      """
      line1
      line2

      """
    `)
  })
})

describe('selection copy', () => {
  // Selecting everything inside a single list item is "a selection within one
  // item", so flat-list's `unwrapListSlice` intentionally strips the list
  // wrapper: pasting into another item must not create a nested list.
  it('unwraps a single task item into plain text', () => {
    using source = setupFixture()
    const html = captureSelectionHTML(source, '+ [ ] Task')
    expect(html).toMatchInlineSnapshot(
      `"<p data-md="Task" data-meowdown="" data-pm-slice="1 1 []">Task</p>"`,
    )
    expect(pasteIntoEmptyDoc(html)).toMatchInlineSnapshot(`
      """
      Task

      """
    `)
  })

  it('keeps sibling items as a list', () => {
    using source = setupFixture()
    expect(pasteIntoEmptyDoc(captureSelectionHTML(source, '- one\n- two'))).toMatchInlineSnapshot(`
      """
      - one
      - two

      """
    `)
  })

  it('keeps inline marks in a partial paragraph selection', () => {
    using source = setupFixture()
    const { editor, view } = source
    source.set(markdownToDoc('plain **bold** end', { nodes: editor.nodes }))
    // 1..15 covers `lain **bold** e` inside the paragraph
    const selection = TextSelection.create(view.state.doc, 2, 16)
    view.dispatch(view.state.tr.setSelection(selection))
    const html = view.serializeForClipboard(view.state.selection.content()).dom.innerHTML
    expect(html).toMatchInlineSnapshot(
      `"<p data-md="lain **bold** " data-meowdown="" data-pm-slice="1 1 []">lain <strong>bold</strong> </p>"`,
    )
    expect(pasteIntoEmptyDoc(html)).toMatchInlineSnapshot(`
      """
      lain **bold** 

      """
    `)
  })
})

async function pastePlain(fixture: Fixture, text: string): Promise<void> {
  await writeClipboard({ 'text/plain': text })
  fixture.view.focus()
  await userEvent.paste()
}

async function pastePlainText(text: string): Promise<string> {
  using fixture = setupFixture()
  const { n, view } = fixture
  fixture.set(n.doc(n.paragraph()))
  await pastePlain(fixture, text)
  return docToMarkdown(view.state.doc)
}

describe('plain text paste', () => {
  it('inserts a single line inline', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph('before <a>after')))
    await pastePlain(fixture, 'pasted')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      before pastedafter

      """
    `)
  })

  it('keeps a single newline as a soft break', async () => {
    expect(await pastePlainText('aaa\nbbb')).toMatchInlineSnapshot(`
      """
      aaa
      bbb

      """
    `)
  })

  it('does not insert an empty paragraph for one blank line', async () => {
    expect(await pastePlainText('aaa\n\nbbb')).toMatchInlineSnapshot(`
      """
      aaa

      bbb

      """
    `)
  })

  it('restores one gap paragraph for two blank lines', async () => {
    expect(await pastePlainText('aaa\n\n\nbbb')).toMatchInlineSnapshot(`
      """
      aaa


      bbb

      """
    `)
  })

  it('trims leading and trailing newlines', async () => {
    expect(await pastePlainText('\n\naaa\n\n')).toMatchInlineSnapshot(`
      """
      aaa

      """
    `)
  })

  it('inserts nothing for whitespace-only newlines', async () => {
    expect(await pastePlainText('\n\n\n')).toMatchInlineSnapshot(`
      "
      "
    `)
  })

  it('normalizes CRLF', async () => {
    expect(await pastePlainText('aaa\r\n\r\nbbb\r\nccc')).toMatchInlineSnapshot(`
      """
      aaa

      bbb
      ccc

      """
    `)
  })

  it('keeps tabs and spaces', async () => {
    expect(await pastePlainText('a\t b')).toMatchInlineSnapshot(`
      """
      a	 b

      """
    `)
  })

  it('renders pasted inline markdown source immediately', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph()))
    await pastePlain(fixture, 'a **b** c')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      a **b** c

      """
    `)
    expect(fixture.htmlSnapshot).toMatchInlineSnapshot(`
      "
      <p>
        a
        <span
          class="md-pack"
          data-key="bold"
        >
          <strong>
            <span class="md-mark">
              **
            </span>
            b
            <span class="md-mark">
              **
            </span>
          </strong>
        </span>
        c
      </p>
      "
    `)
  })

  it('parses block markdown syntax into blocks', async () => {
    expect(await pastePlainText('# title\ntext')).toMatchInlineSnapshot(`
      """
      # title

      text

      """
    `)
  })

  it('parses pasted task lists', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph()))
    await pastePlain(fixture, '- [ ] one\n- [x] two')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] one
      - [x] two

      """
    `)
    expect(view.state.doc.firstChild?.type.name).toBe('list')
    expect(view.state.doc.firstChild?.attrs.kind).toBe('task')
  })

  it('parses pasted fenced code blocks', async () => {
    expect(await pastePlainText('```js\nconst a = 1\n```')).toMatchInlineSnapshot(`
      """
      \`\`\`js
      const a = 1
      \`\`\`

      """
    `)
  })

  it('keeps a pasted heading closed inside paragraph text', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph('before<a>after')))
    await pastePlain(fixture, '# heading')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      before

      # heading

      after

      """
    `)
  })

  it('keeps a pasted list closed inside paragraph text', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph('before<a>after')))
    await pastePlain(fixture, '- one\n- two')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      before

      - one
      - two

      after

      """
    `)
  })

  it('keeps a pasted list closed inside a list item', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('before<a>after'))))
    await pastePlain(fixture, '- one\n- two')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      - before

        - one
        - two

        after

      """
    `)
  })

  it('opens a trailing paragraph after a pasted heading', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph('before<a>after')))
    await pastePlain(fixture, '# heading\n\nparagraph')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      before

      # heading

      paragraphafter

      """
    `)
  })

  it('opens a leading paragraph before a pasted heading', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph('before<a>after')))
    await pastePlain(fixture, 'paragraph\n\n# heading')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      beforeparagraph

      # heading

      after

      """
    `)
  })
  it('keeps a table intact when pasting multi-paragraph plain text into a cell', async () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(
      n.doc(
        n.table(
          n.tableRow(n.tableHeaderCell(n.paragraph('A')), n.tableHeaderCell(n.paragraph('B'))),
          n.tableRow(n.tableCell(n.paragraph('c<a>1')), n.tableCell(n.paragraph('c2'))),
        ),
      ),
    )
    await pastePlain(fixture, 'aa\n\nbb')
    expect(docToMarkdown(view.state.doc).trim()).toBe('| A | B |\n| --- | --- |\n| caa bb1 | c2 |')
    expect(view.state.doc.textBetween(0, view.state.doc.content.size, '|')).toContain('caa\nbb1')
  })
})

describe('cut', () => {
  it('writes both clipboard flavors and removes the selection', async () => {
    using fixture = setupPlainText('show', 'aaa <a>**bbb**<b> ccc')
    fixture.view.focus()
    await userEvent.cut()
    expect(docToMarkdown(fixture.doc)).toBe('aaa  ccc\n')
    const { html, text } = await readClipboard()
    expect(text).toBe('**bbb**')
    expect(html).toContain('<strong>bbb</strong>')
  })

  it('restores the text and the selection on undo', async () => {
    using fixture = setupPlainText('show', 'aaa <a>bbb<b> ccc')
    fixture.view.focus()
    await userEvent.cut()
    fixture.editor.commands.undo()
    expect(fixture.selectionSnapshot).toBe('aaa ❰bbb❱ ccc')
  })
})

describe('paste inside a list item', () => {
  it('splits the item around copied partial items', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(
      n.doc(
        n.list({ kind: 'bullet' }, n.paragraph('o<a>ne')),
        n.list({ kind: 'bullet' }, n.paragraph('tw<b>o')),
      ),
    )
    fixture.view.focus()
    await userEvent.copy()
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('it<a>em'))))
    fixture.view.focus()
    await userEvent.paste()
    expect(docToMarkdown(fixture.doc)).toBe('- itne\n- twem\n')
  })

  it('replaces an empty list item with the pasted items', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.list({ kind: 'bullet' }, n.paragraph('<a>'))))
    await pastePlain(fixture, '- one\n- two')
    expect(docToMarkdown(fixture.doc)).toBe('- one\n- two\n')
  })
})

describe('plain text paste in a code block', () => {
  it('keeps the lines and the Markdown source', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock('a<a>b')))
    await pastePlain(fixture, '# one\n\n- two')
    expect(docToMarkdown(fixture.doc)).toBe('```\na# one\n\n- twob\n```\n')
  })
})

describe('text drop', () => {
  const pmRoot = page.locate('.ProseMirror')
  const source = page.getByTestId('drag-source')

  // A draggable element outside the editor whose drag carries only `text`.
  function createDragSource(text: string): HTMLElement {
    const element = document.createElement('div')
    element.draggable = true
    element.dataset.testid = 'drag-source'
    element.textContent = 'drag me'
    element.addEventListener('dragstart', (event) => {
      event.dataTransfer?.setData('text/plain', text)
    })
    document.body.prepend(element)
    return element
  }

  async function dropText(fixture: Fixture, text: string, pos: number): Promise<string> {
    const element = createDragSource(text)
    try {
      const { left, top } = fixture.view.dom.getBoundingClientRect()
      const target = fixture.view.coordsAtPos(pos)
      await userEvent.dragAndDrop(source, pmRoot, {
        targetPosition: { x: target.left - left + 1, y: (target.top + target.bottom) / 2 - top },
      })
    } finally {
      element.remove()
    }
    return docToMarkdown(fixture.doc)
  }

  it('inserts inline text at the drop position', async () => {
    using fixture = setupPlainText('show', 'one three')
    expect(await dropText(fixture, 'two ', 5)).toBe('one two three\n')
  })

  it('parses dropped Markdown blocks', async () => {
    using fixture = setupPlainText('show', 'before\n\nafter')
    expect(await dropText(fixture, '# Title\n\n- item', 9)).toBe(
      'before\n\n# Title\n\n- item\n\nafter\n',
    )
  })

  it('keeps dropped Markdown as text in a code block', async () => {
    using fixture = setupPlainText('show', '```\nab\n```')
    expect(await dropText(fixture, '# one\n- two', 2)).toBe('```\na# one\n- twob\n```\n')
  })
})

describe('plain text paste with shift', () => {
  // `pasteText` sets ProseMirror's plain-text flag, the same path a
  // Shift-paste takes: every newline run becomes a paragraph break.
  it('splits every newline run into paragraphs', () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph()))
    pasteText(view, 'aaa\nbbb\n\nccc')
    expect(docToMarkdown(view.state.doc)).toMatchInlineSnapshot(`
      """
      aaa

      bbb

      ccc

      """
    `)
  })
})

function setupPlainText(mode: MarkMode, markdown: string): Fixture {
  const fixture = setupFixture({
    extensionOptions: { markMode: mode, resolveWikilink: resolveWikilinkAlias },
  })
  const { editor } = fixture
  fixture.set(markdownToDoc(markdown, { nodes: editor.nodes }))
  return fixture
}

/**
 * The `text/plain` flavor of a whole-document block copy.
 */
function copyText(mode: MarkMode, markdown: string): string {
  using fixture = setupPlainText(mode, markdown)
  const { view } = fixture
  const doc = view.state.doc
  return view.serializeForClipboard(doc.slice(0, doc.content.size)).text
}

/**
 * The `text/plain` flavor of the selection marked by `<a>` and `<b>`.
 */
function copySelectionText(mode: MarkMode, createDoc: (n: Fixture['n']) => EditorNode): string {
  using fixture = setupFixture({ extensionOptions: { markMode: mode } })
  const { view } = fixture
  fixture.set(createDoc(fixture.n))
  return view.serializeForClipboard(view.state.selection.content()).text
}

describe('plain text copy in show and focus mode', () => {
  it('keeps the full inline source in show mode', () => {
    expect(copyText('show', 'a *b* **c** `d`')).toMatchInlineSnapshot(`"a *b* **c** \`d\`"`)
  })

  it('keeps the full inline source in focus mode', () => {
    expect(copyText('focus', 'a *b* **c** `d`')).toMatchInlineSnapshot(`"a *b* **c** \`d\`"`)
  })

  it('emits block markers for a heading and a list', () => {
    expect(copyText('show', '### title\n\n- one\n  - two')).toMatchInlineSnapshot(`
      """
      ### title

      - one
        - two
      """
    `)
  })

  it('emits blockquote and fence markers', () => {
    expect(copyText('show', '> quote\n\n```js\ncode\n```')).toMatchInlineSnapshot(`
      """
      > quote

      \`\`\`js
      code
      \`\`\`
      """
    `)
  })

  it('keeps a partial paragraph selection as inline source', () => {
    expect(
      copySelectionText('show', (n) => n.doc(n.paragraph('p<a>lain **bold**<b> end'))),
    ).toMatchInlineSnapshot(`"lain **bold**"`)
  })

  it('copies part of a heading without its marker in focus mode', () => {
    expect(
      copySelectionText('focus', (n) => n.doc(n.heading({ level: 1 }, 'alpha <a>beta<b>'))),
    ).toBe('beta')
  })

  it('copies part of a heading without its marker in show mode', () => {
    expect(
      copySelectionText('show', (n) => n.doc(n.heading({ level: 1 }, 'alpha <a>beta<b>'))),
    ).toBe('beta')
  })

  it('copies part of a code block without its fence in focus mode', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.codeBlock({ language: 'typescript' }, 'const <a>value<b> = 1'))
      }),
    ).toBe('value')
  })

  it('copies part of a code block without its fence in show mode', () => {
    expect(
      copySelectionText('show', (n) => {
        return n.doc(n.codeBlock({ language: 'typescript' }, 'const <a>value<b> = 1'))
      }),
    ).toBe('value')
  })

  it('keeps newlines inside a partial code block selection', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.codeBlock({ language: 'ts' }, 'line <a>one\nline<b> two'))
      }),
    ).toBe('one\nline')
  })

  it('drops fences when a code block selection starts at its content start', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.codeBlock({ language: 'typescript' }, '<a>const value<b> = 1'))
      }),
    ).toBe('const value')
  })

  it('drops fences when a code block selection ends at its content end', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.codeBlock({ language: 'typescript' }, 'const <a>value = 1<b>'))
      }),
    ).toBe('value = 1')
  })

  it('copies part of a code block inside a blockquote without markers', () => {
    expect(
      copySelectionText('show', (n) => {
        return n.doc(n.blockquote(n.codeBlock({ language: 'typescript' }, 'const <a>value<b> = 1')))
      }),
    ).toBe('value')
  })

  it('keeps both heading prefixes when only the last heading ends partially', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.heading({ level: 1 }, '<a>Heading A'),
          n.paragraph('Paragraph B'),
          n.heading({ level: 2 }, 'Heading<b> C'),
        )
      }),
    ).toBe('# Heading A\n\nParagraph B\n\n## Heading')
  })

  it('keeps heading prefixes across a multi-block selection', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.heading({ level: 1 }, 'Heading <a>A'),
          n.paragraph('Paragraph B'),
          n.heading({ level: 2 }, 'Heading<b> C'),
        )
      }),
    ).toBe('# A\n\nParagraph B\n\n## Heading')
  })

  it('keeps both markers when both edge headings are complete', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.heading({ level: 1 }, '<a>Heading A'),
          n.paragraph('Paragraph B'),
          n.heading({ level: 2 }, 'Heading C<b>'),
        )
      }),
    ).toBe('# Heading A\n\nParagraph B\n\n## Heading C')
  })

  it('drops a heading marker for a single-block text selection', () => {
    expect(
      copySelectionText('focus', (n) => n.doc(n.heading({ level: 1 }, '<a>alpha beta<b>'))),
    ).toBe('alpha beta')
  })

  it('does not synthesize a setext underline after a partial heading end', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.heading({ level: 1, setextUnderline: 3 }, '<a>Head<b>ing'))
      }),
    ).toBe('Head')
  })

  it('does not synthesize closing hashes after a partial heading end', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.heading({ level: 1, closingHashes: 3 }, '<a>Head<b>ing'))
      }),
    ).toBe('Head')
  })
})

describe('plain text copy in hide mode', () => {
  it('strips emphasis syntax but keeps block markers', () => {
    expect(copyText('hide', '### a **b**\n\n- item *x*')).toMatchInlineSnapshot(`
      """
      ### a b

      - item x
      """
    `)
  })

  it('keeps blockquote structure with stripped inline syntax', () => {
    expect(copyText('hide', '> x **y**\n>\n> z')).toMatchInlineSnapshot(`
      """
      > x y
      >
      > z
      """
    `)
  })

  it('keeps table structure with stripped inline syntax', () => {
    expect(copyText('hide', '| a | b |\n| - | - |\n| **1** | 2 |')).toMatchInlineSnapshot(`
      """
      | a | b |
      | --- | --- |
      | 1 | 2 |
      """
    `)
  })

  it('keeps bullet list markers', () => {
    expect(copyText('hide', '- one **b**\n- two')).toMatchInlineSnapshot(`
      """
      - one b
      - two
      """
    `)
  })

  it('keeps ordered list markers', () => {
    expect(copyText('hide', '1. first *x*\n2. second')).toMatchInlineSnapshot(`
      """
      1. first x
      2. second
      """
    `)
  })

  it('keeps task checkboxes in all shapes', () => {
    expect(copyText('hide', '- [ ] open\n- [x] done\n+ [ ] round open\n+ [x] round done'))
      .toMatchInlineSnapshot(`
        """
        - [ ] open
        - [x] done
        + [ ] round open
        + [x] round done
        """
      `)
  })

  it('keeps a nested list shape', () => {
    expect(copyText('hide', '- parent *x*\n  1. one\n  2. two\n- tail')).toMatchInlineSnapshot(`
      """
      - parent x
        1. one
        2. two
      - tail
      """
    `)
  })

  it('strips link syntax down to the label', () => {
    expect(copyText('hide', 'see [docs](http://x.test)')).toMatchInlineSnapshot(`"see docs"`)
  })

  it('keeps a bare autolink', () => {
    expect(copyText('hide', 'visit https://example.com now')).toMatchInlineSnapshot(
      `"visit https://example.com now"`,
    )
  })

  it('keeps the whole image source', () => {
    expect(copyText('hide', 'see ![cat](https://example.com/cat.png) end')).toMatchInlineSnapshot(
      `"see ![cat](https://example.com/cat.png) end"`,
    )
  })

  it('keeps the whole math source', () => {
    expect(copyText('hide', 'see $E=mc^2$ end')).toMatchInlineSnapshot(`"see $E=mc^2$ end"`)
  })

  it('replaces a wikilink with its target', () => {
    expect(copyText('hide', 'see [[note]] end')).toMatchInlineSnapshot(`"see note end"`)
  })

  it('replaces a wikilink with its display alias', () => {
    expect(copyText('hide', 'see [[note|alias]] end')).toMatchInlineSnapshot(`"see alias end"`)
  })

  it('keeps a tag verbatim', () => {
    expect(copyText('hide', 'Hello #meow end')).toMatchInlineSnapshot(`"Hello #meow end"`)
  })

  it('strips syntax from a partial paragraph selection', () => {
    expect(
      copySelectionText('hide', (n) => n.doc(n.paragraph('p<a>lain **bold**<b> end'))),
    ).toMatchInlineSnapshot(`"lain bold"`)
  })

  it('copies part of a heading without its marker', () => {
    expect(
      copySelectionText('hide', (n) => n.doc(n.heading({ level: 1 }, 'alpha <a>beta<b>'))),
    ).toBe('beta')
  })

  it('copies part of a code block without its fence', () => {
    expect(
      copySelectionText('hide', (n) => {
        return n.doc(n.codeBlock({ language: 'typescript' }, 'const <a>value<b> = 1'))
      }),
    ).toBe('value')
  })

  it('keeps code block content verbatim', () => {
    expect(copyText('hide', '```js\nconst asterisks = "**"\n```')).toMatchInlineSnapshot(`
      """
      \`\`\`js
      const asterisks = "**"
      \`\`\`
      """
    `)
  })
})

describe('plain text copy block layout', () => {
  it('separates paragraphs with a blank line', () => {
    expect(copyText('show', 'aaa\n\nbbb')).toMatchInlineSnapshot(`
      """
      aaa

      bbb
      """
    `)
  })

  it('keeps gap paragraphs as extra blank lines', () => {
    expect(copyText('show', 'aaa\n\n\n\nbbb')).toMatchInlineSnapshot(`
      """
      aaa



      bbb
      """
    `)
  })

  it('keeps a soft break inside a paragraph', () => {
    expect(copyText('show', 'line1\nline2')).toMatchInlineSnapshot(`
      """
      line1
      line2
      """
    `)
  })

  it('drops a blockquote marker from a partial selection', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.blockquote(n.paragraph('f<a>irs<b>t'), n.paragraph('second')))
      }),
    ).toBe('irs')
  })

  it('keeps a blockquote marker when all content is selected', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(n.blockquote(n.paragraph('<a>first'), n.paragraph('second<b>')))
      }),
    ).toBe('> first\n>\n> second')
  })

  it('drops a blockquote marker for a single-block text selection', () => {
    expect(copySelectionText('focus', (n) => n.doc(n.blockquote(n.paragraph('<a>fir<b>st'))))).toBe(
      'fir',
    )
  })

  it('does not build a table around one fully selected cell', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.table(
            n.tableRow(
              n.tableHeaderCell(n.paragraph('<a>a<b>')),
              n.tableHeaderCell(n.paragraph('b')),
            ),
            n.tableRow(n.tableCell(n.paragraph('c')), n.tableCell(n.paragraph('d'))),
          ),
        )
      }),
    ).toBe('a')
  })

  it('keeps a table when all cell content is selected', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.table(
            n.tableRow(n.tableHeaderCell(n.paragraph('<a>a')), n.tableHeaderCell(n.paragraph('b'))),
            n.tableRow(n.tableCell(n.paragraph('c')), n.tableCell(n.paragraph('d<b>'))),
          ),
        )
      }),
    ).toBe('| a | b |\n| --- | --- |\n| c | d |')
  })

  it('copies a selection across body cells as lines', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.table(
            n.tableRow(n.tableHeaderCell(n.paragraph('a')), n.tableHeaderCell(n.paragraph('b'))),
            n.tableRow(n.tableCell(n.paragraph('c<a>c')), n.tableCell(n.paragraph('d<b>d'))),
          ),
        )
      }),
    ).toBe('c\nd')
  })

  it('keeps flat-list selection unwrapping', () => {
    expect(
      copySelectionText('focus', (n) => {
        return n.doc(
          n.list({ kind: 'bullet' }, n.paragraph('<a>one<b>')),
          n.list({ kind: 'bullet' }, n.paragraph('two')),
        )
      }),
    ).toBe('one')
  })
})

describe('native plain text copy', () => {
  it('writes a partial code block selection without fences', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n, view } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'typescript' }, 'const <a>value<b> = 1')))
    view.focus()

    await userEvent.copy()

    expect((await readClipboard()).text).toBe('value')
  })
})

function firstTextblockDOM(fixture: Fixture, markdown: string): string {
  const { editor, view } = fixture
  fixture.set(markdownToDoc(markdown, { nodes: editor.nodes }))
  const textblock = view.state.doc.child(0)
  const element = isNodeOfType(textblock, 'heading')
    ? headingClipboardDOM(textblock)
    : paragraphClipboardDOM(textblock)
  return formatHTML(element.outerHTML)
}

describe('paragraphClipboardDOM', () => {
  it('serializes plain text', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'hello')).toMatchInlineSnapshot(`
      "
      <p data-md="hello">
        hello
      </p>
      "
    `)
  })

  it('drops syntax characters and wraps semantic marks', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'a **b** *c* `d` ~~e~~ ==f==')).toMatchInlineSnapshot(`
      "
      <p data-md="a **b** *c* \`d\` ~~e~~ ==f==">
        a
        <strong>
          b
        </strong>
        <em>
          c
        </em>
        <code>
          d
        </code>
        <del>
          e
        </del>
        <mark>
          f
        </mark>
      </p>
      "
    `)
  })

  it('keeps mark nesting', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, '**bold *italic* bold**')).toMatchInlineSnapshot(`
      "
      <p data-md="**bold *italic* bold**">
        <strong>
          bold
          <em>
            italic
          </em>
          bold
        </strong>
      </p>
      "
    `)
  })

  it('serializes a link with its href', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'see [docs](https://example.com)')).toMatchInlineSnapshot(`
      "
      <p data-md="see [docs](https://example.com)">
        see
        <a href="https://example.com">
          docs
        </a>
      </p>
      "
    `)
  })

  it('serializes a bare autolink', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'visit https://example.com now')).toMatchInlineSnapshot(`
      "
      <p data-md="visit https://example.com now">
        visit
        <a href="https://example.com">
          https://example.com
        </a>
        now
      </p>
      "
    `)
  })

  it('replaces an image source with an img element', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'see ![cat](https://example.com/cat.png) end'))
      .toMatchInlineSnapshot(`
        "
        <p data-md="see ![cat](https://example.com/cat.png) end">
          see
          <img
            alt="cat"
            src="https://example.com/cat.png"
          >
          end
        </p>
        "
      `)
  })

  it('renders wikilink display text', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'see [[note]] end')).toMatchInlineSnapshot(`
      "
      <p data-md="see [[note]] end">
        see note end
      </p>
      "
    `)
  })

  it('keeps math source text', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'see $E=mc^2$ end')).toMatchInlineSnapshot(`
      "
      <p data-md="see $E=mc^2$ end">
        see $E=mc^2$ end
      </p>
      "
    `)
  })

  it('keeps a tag as plain text', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'hello #meow end')).toMatchInlineSnapshot(`
      "
      <p data-md="hello #meow end">
        hello #meow end
      </p>
      "
    `)
  })

  it('renders a soft break as br', () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph('line1\nline2')))
    const element = paragraphClipboardDOM(view.state.doc.child(0))
    expect(formatHTML(element.outerHTML)).toMatchInlineSnapshot(`
      "
      <p data-md="line1
      line2">
        line1
        <br>
        line2
      </p>
      "
    `)
  })

  it('serializes an empty paragraph', () => {
    using fixture = setupFixture()
    const { n, view } = fixture
    fixture.set(n.doc(n.paragraph()))
    const element = paragraphClipboardDOM(view.state.doc.child(0))
    expect(formatHTML(element.outerHTML)).toMatchInlineSnapshot(`
      "
      <p data-md>
      </p>
      "
    `)
  })
})

describe('headingClipboardDOM', () => {
  it('serializes an ATX heading with the source prefix in data-md', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, '### a **b**')).toMatchInlineSnapshot(`
      "
      <h3 data-md="a **b**">
        a
        <strong>
          b
        </strong>
      </h3>
      "
    `)
  })

  it('keeps setext underline metadata', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, 'title\n=====')).toMatchInlineSnapshot(`
      "
      <h1
        data-md="title"
        data-setext-underline="5"
      >
        title
      </h1>
      "
    `)
  })

  it('keeps closing hashes metadata', () => {
    using fixture = setupFixture()
    expect(firstTextblockDOM(fixture, '## title ##')).toMatchInlineSnapshot(`
      "
      <h2
        data-closing-hashes="2"
        data-md="title"
      >
        title
      </h2>
      "
    `)
  })
})

describe('the caret after a pasted table', () => {
  const TABLE = '| a | b |\n| --- | --- |\n| 1 | 2 |'

  it('goes to the last cell when no text follows', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    await pastePlain(fixture, TABLE)
    await userEvent.keyboard('X')
    expect(docToMarkdown(fixture.doc)).toBe('| a | b |\n| --- | --- |\n| 1 | 2X |\n')
  })

  it('stays at the end of a pasted paragraph', async () => {
    using fixture = setupFixture()
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    await pastePlain(fixture, `${TABLE}\n\nend`)
    await userEvent.keyboard('X')
    expect(docToMarkdown(fixture.doc)).toBe(`${TABLE}\n\nendX\n`)
  })
})
