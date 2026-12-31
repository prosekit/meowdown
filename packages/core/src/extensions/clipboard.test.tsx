import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { formatHTML } from 'diffable-html-snapshot'
import { describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { Slice, type Plot } from 'wordgard/doc'
import { GardSelection } from 'wordgard/state'

import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import {
  pasteHTML,
  pasteText,
  resolveWikilinkAlias,
  setupFixture,
  type Fixture,
} from '../testing/index.ts'

import { serializeClipboardSlice } from './clipboard.ts'
import { getMarkMode } from './mark-mode-config.ts'
import type { MarkMode } from './mark-mode.ts'

/**
 * The clipboard HTML of the whole document as a closed slice.
 */
function captureClipboardHTML(fixture: Fixture, markdown: string): string {
  const { schema, wg } = fixture
  fixture.set(markdownToDoc(markdown, { schema }))
  const doc = wg.state.doc
  return serializeClipboardSlice(schema, Slice.get(doc, 0, doc.length), getMarkMode(wg.state)).html
}

/**
 * The clipboard HTML of a select-all text selection.
 */
function captureSelectionHTML(fixture: Fixture, markdown: string): string {
  const { schema, wg } = fixture
  fixture.set(markdownToDoc(markdown, { schema }))
  const doc = wg.state.doc
  const selection = GardSelection.range(0, doc.length)
  wg.dispatch({ selection })
  return serializeClipboardSlice(
    schema,
    wg.state.selection.toSlice(wg.state.doc),
    getMarkMode(wg.state),
  ).html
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
    const { schema, wg } = source
    source.set(markdownToDoc('plain **bold** end', { schema }))
    // 1..15 covers `lain **bold** e` inside the paragraph
    const selection = GardSelection.range(2, 16)
    wg.dispatch({ selection })
    const html = serializeClipboardSlice(
      schema,
      wg.state.selection.toSlice(wg.state.doc),
      getMarkMode(wg.state),
    ).html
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
    const first = view.state.doc.content[0]
    expect(first.type.name).toBe('list')
    expect(first.isPlot && (first.tag.param as { kind: string }).kind).toBe('task')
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
    expect(
      view.state.doc.textContent({ from: 0, to: view.state.doc.length, blockSeparator: '|' }),
    ).toContain('caa\nbb1')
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
  const { schema } = fixture
  fixture.set(markdownToDoc(markdown, { schema }))
  return fixture
}

/**
 * The `text/plain` flavor of a whole-document block copy.
 */
function copyText(mode: MarkMode, markdown: string): string {
  using fixture = setupPlainText(mode, markdown)
  const { schema, wg } = fixture
  const doc = wg.state.doc
  return serializeClipboardSlice(schema, Slice.get(doc, 0, doc.length), getMarkMode(wg.state)).text
}

/**
 * The `text/plain` flavor of the selection marked by `<a>` and `<b>`.
 */
function copySelectionText(mode: MarkMode, createDoc: (n: Fixture['n']) => Plot.Doc): string {
  using fixture = setupFixture({ extensionOptions: { markMode: mode } })
  const { schema, wg } = fixture
  fixture.set(createDoc(fixture.n))
  return serializeClipboardSlice(
    schema,
    wg.state.selection.toSlice(wg.state.doc),
    getMarkMode(wg.state),
  ).text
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
