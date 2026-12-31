import { describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import type { Wordgard } from 'wordgard/editor'

import { setupFixture, type Fixture } from '../testing/index.ts'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import type { ImageOptions } from './image.ts'
import { detectLinkUrl } from './link-paste.ts'

const pmRoot = page.locate('.ProseMirror')
const youtubeEmbed = pmRoot.getByTestId('youtube-video-embed')

const LINK = 'https://example.com/page'
const YT = 'https://youtu.be/aqz-KE-bpKQ'

function pasteText(view: Wordgard, text: string): void {
  view.paste('', text)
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
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('pick <a>this phrase<b> please')))
    pasteText(fixture.view, LINK)
    expect(editor.state.doc.textContent()).toBe(`pick [this phrase](${LINK}) please`)
  })

  it('leaves the caret after the closing paren', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { n } = fixture
    fixture.set(n.doc(n.paragraph('<a>label<b>')))
    pasteText(fixture.view, LINK)
    const { selection } = fixture.state
    expect(selection.empty).toBe(true)
    expect(selection.from).toBe(1 + `[label](${LINK})`.length)
  })

  it('normalizes a www URL to an https href', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>site<b>')))
    pasteText(fixture.view, 'www.example.com')
    expect(editor.state.doc.textContent()).toBe('[site](https://www.example.com)')
  })

  it('links a custom scheme URI', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>my note<b>')))
    pasteText(fixture.view, 'x-custom-schema://ABCD-1234')
    expect(editor.state.doc.textContent()).toBe('[my note](x-custom-schema://ABCD-1234)')
  })

  it('wraps only the trimmed selection, keeping edge whitespace as text', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('a<a> mid <b>b')))
    pasteText(fixture.view, LINK)
    expect(editor.state.doc.textContent()).toBe(`a [mid](${LINK}) b`)
  })

  it('one undo restores the plain selected text', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('pick <a>this<b> please')))
    pasteText(fixture.view, LINK)
    expect(editor.state.doc.textContent()).toBe(`pick [this](${LINK}) please`)
    editor.commands.undo()
    expect(editor.state.doc.textContent()).toBe('pick this please')
  })
})

describe('falls through to a plain paste', () => {
  it('with an empty selection', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('before <a>')))
    pasteText(fixture.view, LINK)
    expect(editor.state.doc.textContent()).toBe(`before ${LINK}`)
  })

  it('when the selection spans two blocks', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('one <a>two'), n.paragraph('three<b> four')))
    pasteText(fixture.view, LINK)
    expect(editor.state.doc.textContent()).toBe(`one ${LINK} four`)
  })

  it('inside a code block', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.codeBlock({ language: 'js' }, 'const <a>x<b> = 1')))
    pasteText(fixture.view, LINK)
    expect(editor.state.doc.textContent()).toBe(`const ${LINK} = 1`)
  })

  it('when the clipboard is not a lone URL', () => {
    using fixture = setupFixture({ extensionOptions: { linkPaste: true } })
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>gone<b>')))
    pasteText(fixture.view, `read ${LINK}`)
    expect(editor.state.doc.textContent()).toBe(`read ${LINK}`)
  })
})

describe('ordering against embed paste', () => {
  function setupEmbedThenLinkPaste(): Fixture {
    const imageOptions: ImageOptions = {
      resolveImageUrl: (src) => src,
      resolveXPost: () => createXPost(),
      resolveYouTubeVideo: () => createYouTubeVideo(),
    }
    // Without high precedence on link paste, the paste handler of embed paste
    // could win and the selection would be discarded.
    return setupFixture({
      extensionOptions: { linkPaste: true, embedPaste: true, ...imageOptions },
    })
  }

  it('an embeddable URL pasted over a selection becomes a link, not an embed', async () => {
    using fixture = setupEmbedThenLinkPaste()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>talk<b>')))
    pasteText(fixture.view, YT)
    expect(editor.state.doc.textContent()).toBe(`[talk](${YT})`)
    await expect.element(youtubeEmbed).not.toBeInTheDocument()
  })

  it('an embeddable URL pasted at a caret still embeds', async () => {
    using fixture = setupEmbedThenLinkPaste()
    const { editor, n } = fixture
    fixture.set(n.doc(n.paragraph('<a>')))
    pasteText(fixture.view, YT)
    expect(editor.state.doc.textContent()).toBe(`![](${YT})`)
    await expect.element(youtubeEmbed).toBeInTheDocument()
  })
})
