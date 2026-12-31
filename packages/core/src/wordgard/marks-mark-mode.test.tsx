import { formatHTML } from 'diffable-html-snapshot'
import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Leaf } from 'wordgard/doc'
import { undo } from 'wordgard/history'

import {
  findText,
  setupFixture,
  traceKeySelection,
  traceShiftKeySelection,
} from './caret-fixture.ts'
import type { MarkMode } from './caret-fixture.ts'

function snapshot(fixture: ReturnType<typeof setupFixture>) {
  fixture.view.flush()
  return formatHTML(fixture.view.contentDOM.innerHTML)
}

const editorRoot = page.locate('wg-content')

/**
 * Mount one paragraph in `mode` (caret at `<a>`) and freeze the rendered HTML.
 */
function renderHTML(mode: MarkMode, text: string): string {
  using fixture = setupFixture({ extensionOptions: { markMode: mode } })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(text)))
  return snapshot(fixture)
}

describe('focus mode', () => {
  it("sets data-mark-mode attribute to 'focus'", async () => {
    using fixture = setupFixture()
    fixture.editor.updateOptions({ markMode: 'focus' })
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'focus')
  })

  it('reveals both ** when the cursor is inside **bold**', () => {
    expect(renderHTML('focus', 'Hello **<a>bold** end')).toMatchInlineSnapshot(`
      "
      <p>
        Hello
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            bold
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
        end
      </p>
      "
    `)
  })

  it('reveals nothing when the cursor is in plain text', () => {
    expect(renderHTML('focus', 'Hello<a> **bold** end')).toMatchInlineSnapshot(`
      "
      <p>
        Hello
        <strong>
          <span data-md-syntax>
            **
          </span>
          bold
          <span data-md-syntax>
            **
          </span>
        </strong>
        end
      </p>
      "
    `)
  })

  it('reveals only the adjacent marker pair, not unrelated bolds', () => {
    expect(renderHTML('focus', '**<a>one** plain **two**')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            one
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
        plain
        <strong>
          <span data-md-syntax>
            **
          </span>
          two
          <span data-md-syntax>
            **
          </span>
        </strong>
      </p>
      "
    `)
  })

  it('reveals nested wrappers (***foo***)', () => {
    expect(renderHTML('focus', '***<a>foo***')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <em>
            <span data-md-syntax>
              *
            </span>
            <strong>
              <span data-md-syntax>
                **
              </span>
              foo
              <span data-md-syntax>
                **
              </span>
            </strong>
            <span data-md-syntax>
              *
            </span>
          </em>
        </span>
      </p>
      "
    `)
  })

  it('reveals all six stars after the italic unit forms around an existing bold', () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    // Reach ***bold_and_italic*** through the ***x** strong-only state, like a
    // left-to-right typist: the bold pack lands first and the italic pack is
    // added by a later reparse. The reveal must not depend on that history.
    fixture.set(n.doc(n.paragraph('***bold_and_italic**')))
    fixture.view.dispatch({ changes: { from: 21, insert: [Leaf.text('*')] } })
    const caret = findText(fixture.doc, 'bold_and_italic') + 'bold_and_italic'.length
    fixture.view.dispatch({ selection: { anchor: caret } })
    expect(snapshot(fixture)).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <em>
            <span data-md-syntax>
              *
            </span>
            <strong>
              <span data-md-syntax>
                **
              </span>
              bold_and_italic
              <span data-md-syntax>
                **
              </span>
            </strong>
            <span data-md-syntax>
              *
            </span>
          </em>
        </span>
      </p>
      "
    `)
  })

  it('reveals every link marker when the cursor is in the text', () => {
    expect(renderHTML('focus', 'see [<a>docs](http://x.test)')).toMatchInlineSnapshot(`
      "
      <p>
        see
        <span data-md-reveal>
          <a
            class="md-link"
            data-md-href="http://x.test"
            href="http://x.test"
          >
            <span data-md-syntax>
              [
            </span>
            docs
          </a>
          <span data-md-syntax>
            ](http://x.test)
          </span>
        </span>
      </p>
      "
    `)
  })

  it('reveals every link marker when the cursor is in the url', () => {
    expect(renderHTML('focus', 'see [docs](http<a>://x.test)')).toMatchInlineSnapshot(`
      "
      <p>
        see
        <span data-md-reveal>
          <a
            class="md-link"
            data-md-href="http://x.test"
            href="http://x.test"
          >
            <span data-md-syntax>
              [
            </span>
            docs
          </a>
          <span data-md-syntax>
            ](http://x.test)
          </span>
        </span>
      </p>
      "
    `)
  })

  it('reveals nothing when the cursor is inside a bare autolink', () => {
    expect(renderHTML('focus', 'visit https://exa<a>mple.com now')).toMatchInlineSnapshot(`
      "
      <p>
        visit
        <a
          class="md-link"
          data-md-href="https://example.com"
          href="https://example.com"
        >
          https://example.com
        </a>
        now
      </p>
      "
    `)
  })

  it('reveals the angle brackets when the cursor is inside <url>', () => {
    expect(renderHTML('focus', 'a <https://<a>example.com> b')).toMatchInlineSnapshot(`
      "
      <p>
        a
        <span data-md-reveal>
          <span data-md-syntax>
            &lt;
          </span>
          <a
            class="md-link"
            data-md-href="https://example.com"
            href="https://example.com"
          >
            https://example.com
          </a>
          <span data-md-syntax>
            &gt;
          </span>
        </span>
        b
      </p>
      "
    `)
  })

  it('reveals when the cursor sits right after the closing **', () => {
    expect(renderHTML('focus', '**bold**<a> rest')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            bold
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
        rest
      </p>
      "
    `)
  })

  it('reveals both units when the cursor sits on their shared boundary', () => {
    expect(renderHTML('focus', '*a*<a>~~b~~')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <em>
            <span data-md-syntax>
              *
            </span>
            a
            <span data-md-syntax>
              *
            </span>
          </em>
          <del>
            <span data-md-syntax>
              ~~
            </span>
            b
            <span data-md-syntax>
              ~~
            </span>
          </del>
        </span>
      </p>
      "
    `)
  })

  it('reveals both identical adjacent links from their shared boundary', () => {
    expect(renderHTML('focus', '[a](x)<a>[a](x)')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <a
            class="md-link"
            data-md-href="x"
            href="x"
          >
            <span data-md-syntax>
              [
            </span>
            a
          </a>
          <span data-md-syntax>
            ](x)
          </span>
          <a
            class="md-link"
            data-md-href="x"
            href="x"
          >
            <span data-md-syntax>
              [
            </span>
            a
          </a>
          <span data-md-syntax>
            ](x)
          </span>
        </span>
      </p>
      "
    `)
  })

  it('reveals both identical adjacent angle autolinks from their shared boundary', () => {
    expect(renderHTML('focus', '<https://a.com><a><https://a.com>')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <span data-md-syntax>
            &lt;
          </span>
          <a
            class="md-link"
            data-md-href="https://a.com"
            href="https://a.com"
          >
            https://a.com
          </a>
          <span data-md-syntax>
            &gt;&lt;
          </span>
          <a
            class="md-link"
            data-md-href="https://a.com"
            href="https://a.com"
          >
            https://a.com
          </a>
          <span data-md-syntax>
            &gt;
          </span>
        </span>
      </p>
      "
    `)
  })

  it('reveals the units at both edges of a multi-char selection', () => {
    expect(renderHTML('focus', '*a<a>* and ~~b<b>~~')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <em>
            <span data-md-syntax>
              *
            </span>
            a
            <span data-md-syntax>
              *
            </span>
          </em>
        </span>
        and
        <span data-md-reveal>
          <del>
            <span data-md-syntax>
              ~~
            </span>
            b
            <span data-md-syntax>
              ~~
            </span>
          </del>
        </span>
      </p>
      "
    `)
  })

  it('reveals the unit a multi-char selection sits inside', () => {
    expect(renderHTML('focus', '**<a>bold<b>**')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            bold
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
      </p>
      "
    `)
  })

  it('reveals nothing inside a wikilink (the source is one atom, never revealed)', () => {
    expect(renderHTML('focus', 'see [[no<a>te]] end')).toMatchInlineSnapshot(`
      "
      <p>
        see
        <span
          contenteditable="false"
          data-md-preview="mdWikilink"
          data-target="note"
          data-testid="wikilink"
        >
          note
        </span>
        <span
          autocapitalize="off"
          autocorrect="off"
          data-md-source="4"
          spellcheck="false"
          writingsuggestions="false"
        >
          [[note]]
        </span>
        end
      </p>
      "
    `)
  })

  it('reveals nothing inside a wikilink next to a markdown link', () => {
    expect(renderHTML('focus', '[a](http://x)[[no<a>te]]')).toMatchInlineSnapshot(`
      "
      <p>
        <a
          class="md-link"
          data-md-href="http://x"
          href="http://x"
        >
          <span data-md-syntax>
            [
          </span>
          a
        </a>
        <span data-md-syntax>
          ](http://x)
        </span>
        <span
          contenteditable="false"
          data-md-preview="mdWikilink"
          data-target="note"
          data-testid="wikilink"
        >
          note
        </span>
        <span
          autocapitalize="off"
          autocorrect="off"
          data-md-source="13"
          spellcheck="false"
          writingsuggestions="false"
        >
          [[note]]
        </span>
      </p>
      "
    `)
  })

  it('reveals a bold unit whose closing ** touches a wikilink', () => {
    expect(renderHTML('focus', '**b**<a>[[n]]')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            b
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
        <span
          contenteditable="false"
          data-md-preview="mdWikilink"
          data-target="n"
          data-testid="wikilink"
        >
          n
        </span>
        <span
          autocapitalize="off"
          autocorrect="off"
          data-md-source="5"
          spellcheck="false"
          writingsuggestions="false"
        >
          [[n]]
        </span>
      </p>
      "
    `)
  })

  it('reveals only the first of two identical adjacent links', () => {
    expect(renderHTML('focus', '[a<a>](x)[a](x)')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <a
            class="md-link"
            data-md-href="x"
            href="x"
          >
            <span data-md-syntax>
              [
            </span>
            a
          </a>
          <span data-md-syntax>
            ](x)
          </span>
        </span>
        <a
          class="md-link"
          data-md-href="x"
          href="x"
        >
          <span data-md-syntax>
            [
          </span>
          a
        </a>
        <span data-md-syntax>
          ](x)
        </span>
      </p>
      "
    `)
  })

  it('reveals nothing inside a #tag (tags have no syntax to reveal)', () => {
    expect(renderHTML('focus', 'Hello #me<a>ow end')).toMatchInlineSnapshot(`
      "
      <p>
        Hello
        <span
          class="md-tag"
          data-md-tag
        >
          #meow
        </span>
        end
      </p>
      "
    `)
  })

  it('reveals the whole link when the cursor sits right after the closing )', () => {
    expect(renderHTML('focus', 'ABC[link](https://example.com)<a>DEF')).toMatchInlineSnapshot(`
      "
      <p>
        ABC
        <span data-md-reveal>
          <a
            class="md-link"
            data-md-href="https://example.com"
            href="https://example.com"
          >
            <span data-md-syntax>
              [
            </span>
            link
          </a>
          <span data-md-syntax>
            ](https://example.com)
          </span>
        </span>
        DEF
      </p>
      "
    `)
  })

  it('reveals the angle autolink when the cursor sits right after the closing >', () => {
    expect(renderHTML('focus', 'a <https://example.com><a> b')).toMatchInlineSnapshot(`
      "
      <p>
        a
        <span data-md-reveal>
          <span data-md-syntax>
            &lt;
          </span>
          <a
            class="md-link"
            data-md-href="https://example.com"
            href="https://example.com"
          >
            https://example.com
          </a>
          <span data-md-syntax>
            &gt;
          </span>
        </span>
        b
      </p>
      "
    `)
  })

  it('reveals the whole outer unit even when the cursor is in its bold-only region', () => {
    expect(renderHTML('focus', '**bo<a>ld *italic* bold**')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            bold
            <em>
              <span data-md-syntax>
                *
              </span>
              italic
              <span data-md-syntax>
                *
              </span>
            </em>
            bold
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
      </p>
      "
    `)
  })

  it('reveals only the link the cursor is in, not its adjacent neighbor', () => {
    expect(renderHTML('focus', '[a<a>](x)[b](y)')).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <a
            class="md-link"
            data-md-href="x"
            href="x"
          >
            <span data-md-syntax>
              [
            </span>
            a
          </a>
          <span data-md-syntax>
            ](x)
          </span>
        </span>
        <a
          class="md-link"
          data-md-href="y"
          href="y"
        >
          <span data-md-syntax>
            [
          </span>
          b
        </a>
        <span data-md-syntax>
          ](y)
        </span>
      </p>
      "
    `)
  })

  it('reveals nothing when the cursor is inside a code block', () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: '' }, '*not<a> italic*')))
    expect(snapshot(fixture)).toMatchInlineSnapshot(`
      "
      <pre>
        *not italic*
      </pre>
      "
    `)
  })

  it('renders an inline image as an atomic mark view, source kept in its content', async () => {
    const imageUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
    using fixture = setupFixture({
      extensionOptions: { markMode: 'focus', resolveImageUrl: () => imageUrl },
    })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('![alt](pic.png)')))
    await expect.element(editorRoot.locate('img')).toHaveAttribute('src', imageUrl)
    await expect
      .element(editorRoot.getByTestId('image-resizable'))
      .not.toHaveAttribute('data-loading')
    // The menu button's title names the platform's shortcut.
    const html = snapshot(fixture).replace(/More \((?:⌘|Ctrl\+)\/\)/, 'More (Mod-/)')
    expect(html).toMatchInlineSnapshot(`
      "
      <p>
        <span
          class="md-image-view-preview md-atom-view-preview"
          contenteditable="false"
          data-md-preview="mdImage"
          data-src="pic.png"
          data-testid="image-preview"
        >
          <span
            class="md-image-resizable"
            data-aspect-ratio="1"
            data-height="1"
            data-testid="image-resizable"
            data-width="1"
            style="width: 1px; aspect-ratio: 1 / 1;"
          >
            <img
              alt="alt"
              src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
              title
            >
            <span
              class="md-image-resize-handle"
              data-resize-handle
            >
            </span>
          </span>
          <button
            aria-haspopup="menu"
            aria-label="More"
            class="md-embed-menu-button meowdown-icon-button"
            data-testid="embed-menu"
            tabindex="-1"
            title="More (Mod-/)"
            type="button"
          >
            <span
              aria-hidden="true"
              class="meowdown-icon meowdown-icon-ellipsis"
            >
            </span>
          </button>
        </span>
        <span
          autocapitalize="off"
          autocorrect="off"
          data-md-source="0"
          data-testid="image-source"
          spellcheck="false"
          writingsuggestions="false"
        >
          ![alt](pic.png)
        </span>
      </p>
      "
    `)
  })

  it('updates the reveal as the cursor moves between paragraphs', () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('**<a>alpha** one'), n.paragraph('beta two')))
    expect(snapshot(fixture)).toMatchInlineSnapshot(`
      "
      <p>
        <span data-md-reveal>
          <strong>
            <span data-md-syntax>
              **
            </span>
            alpha
            <span data-md-syntax>
              **
            </span>
          </strong>
        </span>
        one
      </p>
      <p>
        beta two
      </p>
      "
    `)

    const twoPos = findText(fixture.doc, 'two')
    fixture.view.dispatch({ selection: { anchor: twoPos } })
    expect(snapshot(fixture)).toMatchInlineSnapshot(`
      "
      <p>
        <strong>
          <span data-md-syntax>
            **
          </span>
          alpha
          <span data-md-syntax>
            **
          </span>
        </strong>
        one
      </p>
      <p>
        beta two
      </p>
      "
    `)
  })

  it('handles backspace correctly around bold', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    // Caret sits between the space after `**bold**` and the `*italic*`.
    fixture.set(n.doc(n.paragraph('text **bold** <a>*italic* text')))
    fixture.view.focus()

    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text **bold** ┃*italic* text"`)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text **bold**┃*italic* text"`)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text **bold*┃*italic* text"`)
  })

  // Entering a paragraph from the block after it must land at the paragraph
  // end, then walk the revealed source one position per press. WebKit's native
  // block-entry motion skips a trailing `display: contents` subtree (the
  // mdPack wrapper), jumping straight to `foo ┃**bar**` and passing the
  // visible "bar" without a single caret stop.
  it('ArrowLeft from an empty paragraph lands at the end of a trailing bold unit', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo **bar**'), n.paragraph(), n.paragraph('<a>')))
    fixture.view.focus()

    expect(await traceKeySelection(fixture, 'ArrowLeft', 4)).toMatchInlineSnapshot(`
      [
        "foo **bar**\\n\\n┃",
        "foo **bar**\\n┃\\n",
        "foo **bar**┃\\n\\n",
        "foo **bar*┃*\\n\\n",
        "foo **bar┃**\\n\\n",
      ]
    `)
  })

  it('ArrowRight from an empty paragraph lands at the start of a leading bold unit', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>'), n.paragraph('**bar** foo')))
    fixture.view.focus()

    expect(await traceKeySelection(fixture, 'ArrowRight', 3)).toMatchInlineSnapshot(`
      [
        "┃\\n**bar** foo",
        "\\n┃**bar** foo",
        "\\n*┃*bar** foo",
        "\\n**┃bar** foo",
      ]
    `)
  })

  it('Shift-ArrowLeft from an empty paragraph extends to the end of a trailing bold unit', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'focus' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('foo **bar**'), n.paragraph('<a>')))
    fixture.view.focus()

    expect(await traceShiftKeySelection(fixture, 'ArrowLeft', 2)).toMatchInlineSnapshot(`
      [
        "foo **bar**\\n┃",
        "foo **bar**❰\\n❱",
        "foo **bar*❰*\\n❱",
      ]
    `)
  })
})

describe('hide mode', () => {
  it("sets data-mark-mode attribute to 'hide'", async () => {
    using fixture = setupFixture()
    fixture.editor.updateOptions({ markMode: 'hide' })
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'hide')
  })

  it('never reveals markers, even with the cursor inside bold', () => {
    expect(renderHTML('hide', 'Hello **<a>bold** end')).toMatchInlineSnapshot(`
      "
      <p>
        Hello
        <strong>
          <span data-md-syntax>
            **
          </span>
          bold
          <span data-md-syntax>
            **
          </span>
        </strong>
        end
      </p>
      "
    `)
  })

  it('never reveals markers with the cursor inside a wikilink', () => {
    expect(renderHTML('hide', 'see [[no<a>te]] end')).toMatchInlineSnapshot(`
      "
      <p>
        see
        <span
          contenteditable="false"
          data-md-preview="mdWikilink"
          data-target="note"
          data-testid="wikilink"
        >
          note
        </span>
        <span
          autocapitalize="off"
          autocorrect="off"
          data-md-source="4"
          spellcheck="false"
          writingsuggestions="false"
        >
          [[note]]
        </span>
        end
      </p>
      "
    `)
  })

  it('handles backspace correctly around bold', async () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('text **bold** <a>text')))
    fixture.view.focus()

    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text **bold** ┃text"`)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text **bold**⎣text"`)
    // Deleting into the hidden ** dissolves the whole unit: both marker runs
    // go, the content stays.
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text bold┃text"`)
    await userEvent.keyboard('{Backspace}')
    expect(fixture.selectionSnapshot).toMatchInlineSnapshot(`"text bol┃text"`)
  })
})

describe('show mode', () => {
  it("sets data-mark-mode attribute to 'show'", async () => {
    using fixture = setupFixture()
    fixture.editor.updateOptions({ markMode: 'show' })
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('never reveals markers (syntax is always visible via CSS, not decorations)', () => {
    expect(renderHTML('show', 'Hello **<a>bold** end')).toMatchInlineSnapshot(`
      "
      <p>
        Hello
        <strong>
          **bold**
        </strong>
        end
      </p>
      "
    `)
  })
})

describe('mark mode lifecycle', () => {
  // No await before the reads: the attribute must come from view creation
  // itself, not from an extension applied by a queued task after the first
  // paint (the flash this guards against).
  it('carries data-mark-mode from the first paint', () => {
    using fixture = setupFixture()
    expect(fixture.view.contentDOM.getAttribute('data-mark-mode')).toBe('focus')
  })

  it('honors the markMode extension option', () => {
    using fixture = setupFixture({ extensionOptions: { markMode: 'hide' } })
    expect(fixture.view.contentDOM.getAttribute('data-mark-mode')).toBe('hide')
  })

  it('switches the mode through editor configuration', async () => {
    using fixture = setupFixture()
    fixture.editor.updateOptions({ markMode: 'hide' })
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'hide')
    fixture.editor.updateOptions({ markMode: 'show' })
    await expect.element(editorRoot).toHaveAttribute('data-mark-mode', 'show')
  })

  it('keeps the mode when undo reverts a doc change made before the switch', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('hello')))
    fixture.view.dispatch({ changes: { from: 6, insert: [Leaf.text(' world')] } })
    editor.updateOptions({ markMode: 'hide' })
    expect(Command.dispatch(editor.getEditor(), undo)).toBe(true)
    fixture.view.flush()
    expect(fixture.doc.textContent()).toBe('hello')
    expect(fixture.view.contentDOM.getAttribute('data-mark-mode')).toBe('hide')
  })

  it('creates no undo entry for a bare mode switch', () => {
    using fixture = setupFixture()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('hello')))
    editor.updateOptions({ markMode: 'hide' })
    expect(Command.dispatch(editor.getEditor(), undo)).toBe(false)
    fixture.view.flush()
    expect(fixture.view.contentDOM.getAttribute('data-mark-mode')).toBe('hide')
  })
})
