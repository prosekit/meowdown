import '../testing/locator.ts'

import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { history, undo } from 'wordgard/history'
import { GardSelection } from 'wordgard/state'

import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'
import { defineClipboard } from '../wordgard/clipboard.ts'
import { markdownToDoc, paragraphMarkdownToDoc } from '../wordgard/converters.ts'
import { defineInline } from '../wordgard/inline.ts'
import { definePaste, detectLinkUrl } from '../wordgard/paste.ts'
import { schema } from '../wordgard/schema.ts'
const root = page.locate('wg-content')
const youtubeEmbed = root.getByTestId('youtube-video-embed')

const LINK = 'https://example.com/page'
const YT = 'https://youtu.be/aqz-KE-bpKQ'

function setupPaste(source = '', from = 1, to = from, embedPaste = false) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [
      schema,
      history(),
      defineClipboard(),
      definePaste({ embedPaste, linkPaste: true }),
      defineInline({
        resolveImageUrl: (src) => src,
        resolveXPost: () => createXPost(),
        resolveYouTubeVideo: () => createYouTubeVideo(),
      }),
    ],
    doc: source.includes('\n') ? markdownToDoc(source) : paragraphMarkdownToDoc(source),
    selection: GardSelection.range(from, to),
  })
  editor.focus()
  return {
    editor,
    [Symbol.dispose]() {
      editor.dom.remove()
    },
  }
}

describe('detectLinkUrl', () => {
  it.each([
    ['https://example.com/page?q=1', 'https://example.com/page?q=1'],
    ['x-devonthink-item://ABCD-1234', 'x-devonthink-item://ABCD-1234'],
    ['obsidian://open?vault=notes', 'obsidian://open?vault=notes'],
    ['www.example.com', 'https://www.example.com'],
    ['google.com/path', 'https://google.com/path'],
    ['someone@example.com', 'mailto:someone@example.com'],
  ])('accepts a lone URL: %s', (text, href) => {
    expect(detectLinkUrl(text)).toBe(href)
  })

  it('trims surrounding whitespace and newlines', () => {
    expect(detectLinkUrl('  https://example.com\n')).toBe('https://example.com')
  })

  it.each([
    'read https://example.com', // text + url
    'https://a.com https://b.com', // two urls
    'node.js', // not a linkable bare domain
    'plain words',
    '',
    '   ',
  ])('declines %s', (text) => {
    expect(detectLinkUrl(text)).toBeUndefined()
  })
})

describe('paste a URL over a selection', () => {
  it('wraps the selected text as a markdown link', () => {
    using fixture = setupPaste('pick this phrase please', 6, 17)
    const { editor } = fixture
    editor.paste('', LINK)
    expect(editor.state.doc.textContent()).toBe(`pick [this phrase](${LINK}) please`)
  })

  it('leaves the caret after the closing paren', () => {
    using fixture = setupPaste('label', 1, 6)
    const { editor } = fixture
    editor.paste('', LINK)
    const { selection } = editor.state
    expect(selection.empty).toBe(true)
    expect(selection.from).toBe(1 + `[label](${LINK})`.length)
  })

  it('normalizes a www URL to an https href', () => {
    using fixture = setupPaste('site', 1, 5)
    const { editor } = fixture
    editor.paste('', 'www.example.com')
    expect(editor.state.doc.textContent()).toBe('[site](https://www.example.com)')
  })

  it('links a custom scheme URI', () => {
    using fixture = setupPaste('my note', 1, 8)
    const { editor } = fixture
    editor.paste('', 'x-custom-schema://ABCD-1234')
    expect(editor.state.doc.textContent()).toBe('[my note](x-custom-schema://ABCD-1234)')
  })

  it('wraps only the trimmed selection, keeping edge whitespace as text', () => {
    using fixture = setupPaste('a mid b', 2, 7)
    const { editor } = fixture
    editor.paste('', LINK)
    expect(editor.state.doc.textContent()).toBe(`a [mid](${LINK}) b`)
  })

  it('one undo restores the plain selected text', () => {
    using fixture = setupPaste('pick this please', 6, 10)
    const { editor } = fixture
    editor.paste('', LINK)
    expect(editor.state.doc.textContent()).toBe(`pick [this](${LINK}) please`)
    Command.dispatch(editor, undo)
    expect(editor.state.doc.textContent()).toBe('pick this please')
  })
})

describe('falls through to a plain paste', () => {
  it('with an empty selection', () => {
    using fixture = setupPaste('before ', 8, 8)
    const { editor } = fixture
    editor.paste('', LINK)
    expect(editor.state.doc.textContent()).toBe(`before ${LINK}`)
  })

  it('when the selection spans two blocks', () => {
    using fixture = setupPaste('one two\n\nthree four', 5, 15)
    const { editor } = fixture
    editor.paste('', LINK)
    expect(editor.state.doc.textContent()).toBe(`one ${LINK} four`)
  })

  it('inside a code block', () => {
    using fixture = setupPaste('```js\nconst x = 1\n```', 7, 8)
    const { editor } = fixture
    editor.paste('', LINK)
    expect(editor.state.doc.textContent()).toBe(`const ${LINK} = 1`)
  })

  it('when the clipboard is not a lone URL', () => {
    using fixture = setupPaste('gone', 1, 5)
    const { editor } = fixture
    editor.paste('', `read ${LINK}`)
    expect(editor.state.doc.textContent()).toBe(`read ${LINK}`)
  })
})

describe('ordering against embed paste', () => {
  it('an embeddable URL pasted over a selection becomes a link, not an embed', async () => {
    using fixture = setupPaste('talk', 1, 5, true)
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(`[talk](${YT})`)
    await expect.element(youtubeEmbed).not.toBeInTheDocument()
  })

  it('an embeddable URL pasted at a caret still embeds', async () => {
    using fixture = setupPaste('', 1, 1, true)
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(`![](${YT})`)
    await expect.element(youtubeEmbed).toBeInTheDocument()
  })
})
