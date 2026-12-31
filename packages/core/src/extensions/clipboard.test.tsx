import '../testing/locator.ts'

import { readClipboard, writeClipboard } from '@meowdown/vitest/clipboard'
import { formatHTML } from 'diffable-html-snapshot'
import { describe, expect, it } from 'vitest'
import { userEvent, page } from 'vitest/browser'
import { Slice } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardSelection } from 'wordgard/state'

import { defineClipboard, serializeClipboardSlice } from '../wordgard/clipboard.ts'
import { docToMarkdown, markdownToDoc } from '../wordgard/converters.ts'
import { defineInline } from '../wordgard/inline.ts'
import { schema, ListItem } from '../wordgard/schema.ts'

type MarkMode = 'focus' | 'hide' | 'show'
const root = page.locate('wg-content')
function setupClipboard(markdown = '', anchor = 1, head = anchor) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [schema, defineClipboard(), defineInline()],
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
function captureClipboardHTML(markdown: string) {
  return serializeClipboardSlice(Slice.get(markdownToDoc(markdown), 0)).html
}
function clipboardBody(markdown: string) {
  const body = new DOMParser().parseFromString(captureClipboardHTML(markdown), 'text/html').body
  expect(body.firstElementChild?.getAttribute('data-meowdown-source')).toBe(markdown)
  body.firstElementChild?.removeAttribute('data-meowdown-source')
  return body
}
function selectionSlice(markdown: string) {
  const marked = markdownToDoc(markdown)
  let from = -1,
    to = -1
  marked.iterate((node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    const text = node.textContent()
    if (text.includes('«')) from = pos + 1 + text.indexOf('«')
    if (text.includes('»')) to = pos + text.indexOf('»')
    return false
  })
  if (from < 0 || to < from) throw new Error('Missing selection')
  return Slice.get(markdownToDoc(markdown.replaceAll(/[«»]/g, '')), from, to)
}
function pasteIntoEmptyDoc(html: string) {
  using fixture = setupClipboard()
  fixture.editor.paste(html)
  return docToMarkdown(fixture.editor.state.doc)
}
function roundTrip(markdown: string) {
  return pasteIntoEmptyDoc(captureClipboardHTML(markdown))
}

describe('clipboard HTML', () => {
  it('serializes a document to semantic HTML', () => {
    const body = clipboardBody('## Title\n\nplain **bold** text')
    expect(formatHTML(body.innerHTML)).toMatchInlineSnapshot(`
      "
      <h2
        data-md="Title"
        data-meowdown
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
    const body = clipboardBody('- one\n- two\n\n```js\ncode\n```')
    expect(formatHTML(body.innerHTML)).toMatchInlineSnapshot(`
      "
      <ul data-meowdown>
        <li
          data-list-kind="bullet"
          data-list-marker="-"
        >
          <p data-md="one">
            one
          </p>
        </li>
        <li
          data-list-kind="bullet"
          data-list-marker="-"
        >
          <p data-md="two">
            two
          </p>
        </li>
      </ul>
      <pre data-meowdown>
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
  it('unwraps a single task item into plain text', () => {
    const html = serializeClipboardSlice(selectionSlice('+ [ ] «Task»')).html
    expect(html).toMatchInlineSnapshot(
      `"<p data-md="Task" data-meowdown="" data-meowdown-source="Task">Task</p>"`,
    )
    expect(pasteIntoEmptyDoc(html)).toMatchInlineSnapshot(`
      """
      Task

      """
    `)
  })

  it('keeps sibling items as a list', () => {
    expect(pasteIntoEmptyDoc(serializeClipboardSlice(selectionSlice('- «one\n- two»')).html))
      .toMatchInlineSnapshot(`
      """
      - one
      - two

      """
    `)
  })

  it('keeps inline marks in a partial paragraph selection', () => {
    const html = serializeClipboardSlice(selectionSlice('p«lain **bold** »end')).html
    expect(html).toMatchInlineSnapshot(
      `"<p data-md="lain **bold** " data-meowdown="" data-meowdown-source="lain **bold** ">lain <strong>bold</strong> </p>"`,
    )
    expect(pasteIntoEmptyDoc(html)).toMatchInlineSnapshot(`
      """
      lain **bold** 

      """
    `)
  })
})

async function pastePlain(fixture: ReturnType<typeof setupClipboard>, text: string): Promise<void> {
  await writeClipboard({ 'text/plain': text })
  fixture.editor.focus()
  await userEvent.paste()
}

async function pastePlainText(text: string) {
  using fixture = setupClipboard()
  await pastePlain(fixture, text)
  return docToMarkdown(fixture.editor.state.doc)
}

describe('plain text paste', () => {
  it('inserts a single line inline', async () => {
    using fixture = setupClipboard('before after', 8)
    const { editor } = fixture
    await pastePlain(fixture, 'pasted')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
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
    using fixture = setupClipboard()
    const { editor } = fixture
    await pastePlain(fixture, 'a **b** c')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      a **b** c

      """
    `)
    await expect.element(root.locate('strong')).toMatchTextContent('**b**')
    await expect.element(root.locate('strong [data-md-syntax]').first()).not.toBeVisible()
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
    using fixture = setupClipboard()
    const { editor } = fixture
    await pastePlain(fixture, '- [ ] one\n- [x] two')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - [ ] one
      - [x] two

      """
    `)
    const first = editor.state.doc.firstChild
    expect(first?.type).toBe(ListItem)
    expect(first?.isPlot && first.tag.is(ListItem) && first.tag.param.kind).toBe('task')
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
    using fixture = setupClipboard('beforeafter', 7)
    const { editor } = fixture
    await pastePlain(fixture, '# heading')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      before

      # heading

      after

      """
    `)
  })

  it('keeps a pasted list closed inside paragraph text', async () => {
    using fixture = setupClipboard('beforeafter', 7)
    const { editor } = fixture
    await pastePlain(fixture, '- one\n- two')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      before

      - one
      - two

      after

      """
    `)
  })

  it('keeps a pasted list closed inside a list item', async () => {
    using fixture = setupClipboard('- beforeafter', 8)
    const { editor } = fixture
    await pastePlain(fixture, '- one\n- two')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      - before

        - one
        - two

        after

      """
    `)
  })

  it('opens a trailing paragraph after a pasted heading', async () => {
    using fixture = setupClipboard('beforeafter', 7)
    const { editor } = fixture
    await pastePlain(fixture, '# heading\n\nparagraph')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      before

      # heading

      paragraphafter

      """
    `)
  })

  it('opens a leading paragraph before a pasted heading', async () => {
    using fixture = setupClipboard('beforeafter', 7)
    const { editor } = fixture
    await pastePlain(fixture, 'paragraph\n\n# heading')
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      beforeparagraph

      # heading

      after

      """
    `)
  })
  it('keeps a table intact when pasting multi-paragraph plain text into a cell', async () => {
    using fixture = setupClipboard('| A | B |\n| --- | --- |\n| c1 | c2 |', 17)
    const { editor } = fixture
    await pastePlain(fixture, 'aa\n\nbb')
    expect(docToMarkdown(editor.state.doc).trim()).toBe(
      '| A | B |\n| --- | --- |\n| caa bb1 | c2 |',
    )
    expect(editor.state.doc.textContent()).toContain('caa\nbb1')
  })
})

describe('plain text paste with shift', () => {
  it('splits every newline run into paragraphs', () => {
    using fixture = setupClipboard()
    const { editor } = fixture
    editor.paste('', 'aaa\nbbb\n\nccc', true)
    expect(docToMarkdown(editor.state.doc)).toMatchInlineSnapshot(`
      """
      aaa

      bbb

      ccc

      """
    `)
  })
})

function copyText(markMode: MarkMode, markdown: string) {
  return serializeClipboardSlice(Slice.get(markdownToDoc(markdown), 0), {
    markMode,
    resolveWikilink({ target }) {
      const pipe = target.indexOf('|')
      if (pipe >= 0)
        return { target: target.slice(0, pipe).trim(), display: target.slice(pipe + 1).trim() }
    },
  }).text
}
function copySelectionText(markMode: MarkMode, markdown: string) {
  return serializeClipboardSlice(selectionSlice(markdown), { markMode }).text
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
    expect(copySelectionText('show', 'p«lain **bold**» end')).toMatchInlineSnapshot(
      `"lain **bold**"`,
    )
  })

  it('copies part of a heading without its marker in focus mode', () => {
    expect(copySelectionText('focus', '# alpha «beta»')).toBe('beta')
  })

  it('copies part of a heading without its marker in show mode', () => {
    expect(copySelectionText('show', '# alpha «beta»')).toBe('beta')
  })

  it('copies part of a code block without its fence in focus mode', () => {
    expect(copySelectionText('focus', '```typescript\nconst «value» = 1\n```')).toBe('value')
  })

  it('copies part of a code block without its fence in show mode', () => {
    expect(copySelectionText('show', '```typescript\nconst «value» = 1\n```')).toBe('value')
  })

  it('keeps newlines inside a partial code block selection', () => {
    expect(copySelectionText('focus', '```ts\nline «one\nline» two\n```')).toBe('one\nline')
  })

  it('drops fences when a code block selection starts at its content start', () => {
    expect(copySelectionText('focus', '```typescript\n«const value» = 1\n```')).toBe('const value')
  })

  it('drops fences when a code block selection ends at its content end', () => {
    expect(copySelectionText('focus', '```typescript\nconst «value = 1»\n```')).toBe('value = 1')
  })

  it('copies part of a code block inside a blockquote without markers', () => {
    expect(copySelectionText('show', '> ```typescript\n> const «value» = 1\n> ```')).toBe('value')
  })

  it('keeps both heading prefixes when only the last heading ends partially', () => {
    expect(copySelectionText('focus', '# «Heading A\n\nParagraph B\n\n## Heading» C')).toBe(
      '# Heading A\n\nParagraph B\n\n## Heading',
    )
  })

  it('keeps heading prefixes across a multi-block selection', () => {
    expect(copySelectionText('focus', '# Heading «A\n\nParagraph B\n\n## Heading» C')).toBe(
      '# A\n\nParagraph B\n\n## Heading',
    )
  })

  it('keeps both markers when both edge headings are complete', () => {
    expect(copySelectionText('focus', '# «Heading A\n\nParagraph B\n\n## Heading C»')).toBe(
      '# Heading A\n\nParagraph B\n\n## Heading C',
    )
  })

  it('drops a heading marker for a single-block text selection', () => {
    expect(copySelectionText('focus', '# «alpha beta»')).toBe('alpha beta')
  })

  it('does not synthesize a setext underline after a partial heading end', () => {
    expect(copySelectionText('focus', '«Head»ing\n===')).toBe('Head')
  })

  it('does not synthesize closing hashes after a partial heading end', () => {
    expect(copySelectionText('focus', '# «Head»ing ###')).toBe('Head')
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
    expect(copySelectionText('hide', 'p«lain **bold**» end')).toMatchInlineSnapshot(`"lain bold"`)
  })

  it('copies part of a heading without its marker', () => {
    expect(copySelectionText('hide', '# alpha «beta»')).toBe('beta')
  })

  it('copies part of a code block without its fence', () => {
    expect(copySelectionText('hide', '```typescript\nconst «value» = 1\n```')).toBe('value')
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
    expect(copySelectionText('focus', '> f«irs»t\n>\n> second')).toBe('irs')
  })

  it('keeps a blockquote marker when all content is selected', () => {
    expect(copySelectionText('focus', '> «first\n>\n> second»')).toBe('> first\n>\n> second')
  })

  it('drops a blockquote marker for a single-block text selection', () => {
    expect(copySelectionText('focus', '> «fir»st')).toBe('fir')
  })

  it('does not build a table around one fully selected cell', () => {
    expect(copySelectionText('focus', '| «a» | b |\n| --- | --- |\n| c | d |')).toBe('a')
  })

  it('keeps a table when all cell content is selected', () => {
    expect(copySelectionText('focus', '| «a | b |\n| --- | --- |\n| c | d» |')).toBe(
      '| a | b |\n| --- | --- |\n| c | d |',
    )
  })

  it('keeps flat-list selection unwrapping', () => {
    expect(copySelectionText('focus', '- «one»\n- two')).toBe('one')
  })
})

describe('native plain text copy', () => {
  it('writes a partial code block selection without fences', async () => {
    using fixture = setupClipboard('```typescript\nconst value = 1\n```', 7, 12)
    const { editor } = fixture
    editor.focus()

    await userEvent.copy()

    expect((await readClipboard()).text).toBe('value')
  })
})

function firstTextblockDOM(markdown: string) {
  const block = clipboardBody(markdown).firstElementChild
  if (!block) throw new Error('Missing block')
  block.removeAttribute('data-meowdown')
  return formatHTML(block.outerHTML)
}

describe('paragraphClipboardDOM', () => {
  it('serializes plain text', () => {
    expect(firstTextblockDOM('hello')).toMatchInlineSnapshot(`
      "
      <p data-md="hello">
        hello
      </p>
      "
    `)
  })

  it('drops syntax characters and wraps semantic marks', () => {
    expect(firstTextblockDOM('a **b** *c* `d` ~~e~~ ==f==')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('**bold *italic* bold**')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('see [docs](https://example.com)')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('visit https://example.com now')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('see ![cat](https://example.com/cat.png) end')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('see [[note]] end')).toMatchInlineSnapshot(`
      "
      <p data-md="see [[note]] end">
        see note end
      </p>
      "
    `)
  })

  it('keeps math source text', () => {
    expect(firstTextblockDOM('see $E=mc^2$ end')).toMatchInlineSnapshot(`
      "
      <p data-md="see $E=mc^2$ end">
        see $E=mc^2$ end
      </p>
      "
    `)
  })

  it('keeps a tag as plain text', () => {
    expect(firstTextblockDOM('hello #meow end')).toMatchInlineSnapshot(`
      "
      <p data-md="hello #meow end">
        hello #meow end
      </p>
      "
    `)
  })

  it('renders a soft break as br', () => {
    expect(firstTextblockDOM('line1\nline2')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('')).toMatchInlineSnapshot(`
      "
      <p data-md>
      </p>
      "
    `)
  })
})

describe('headingClipboardDOM', () => {
  it('serializes an ATX heading with the source prefix in data-md', () => {
    expect(firstTextblockDOM('### a **b**')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('title\n=====')).toMatchInlineSnapshot(`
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
    expect(firstTextblockDOM('## title ##')).toMatchInlineSnapshot(`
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
