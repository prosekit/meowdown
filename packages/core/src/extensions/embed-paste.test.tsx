import '../testing/locator.ts'

import { describe, expect, it } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { Command } from 'wordgard/command'
import { Wordgard } from 'wordgard/editor'
import { history, undo, redo, undoDepth } from 'wordgard/history'
import { GardSelection } from 'wordgard/state'

import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'
import { defineClipboard } from '../wordgard/clipboard.ts'
import { markdownToDoc, docToMarkdown, paragraphMarkdownToDoc } from '../wordgard/converters.ts'
import { defineInline } from '../wordgard/inline.ts'
import { definePaste, detectEmbedUrl } from '../wordgard/paste.ts'
import { schema } from '../wordgard/schema.ts'
const root = page.locate('wg-content')
const youtubeEmbed = root.getByTestId('youtube-video-embed')
const xPostEmbed = root.getByTestId('x-post-embed')

const YT = 'https://youtu.be/aqz-KE-bpKQ'
const EMBED = `![](${YT})`

function setupPaste(source = '', from = 1, to = from, embedPaste = true) {
  const editor = Wordgard.create({
    parent: document.body,
    config: [
      schema,
      history(),
      defineClipboard(),
      definePaste({ embedPaste, linkPaste: false }),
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

describe('detectEmbedUrl', () => {
  it.each([
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    'https://youtu.be/aqz-KE-bpKQ',
    'https://www.youtube.com/shorts/aqz-KE-bpKQ',
    'https://twitter.com/jack/status/20',
    'https://x.com/jack/status/20',
  ])('accepts a lone embed URL: %s', (src) => {
    expect(detectEmbedUrl(src)).toBe(src)
  })

  it('trims surrounding whitespace and newlines', () => {
    expect(detectEmbedUrl('  https://youtu.be/aqz-KE-bpKQ\n')).toBe('https://youtu.be/aqz-KE-bpKQ')
  })

  it.each([
    'watch https://youtu.be/aqz-KE-bpKQ', // text + url
    'https://youtu.be/aqz-KE-bpKQ https://x.com/jack/status/20', // two urls
    'https://example.com/cat.png', // plain image
    'https://twitter.com/jack', // profile, not a status
    'https://example.com', // not embeddable
    '',
    '   ',
  ])('declines %s', (text) => {
    expect(detectEmbedUrl(text)).toBeUndefined()
  })
})

describe('paste a lone embed link', () => {
  it('embeds a pasted YouTube link', async () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ')
    expect(docToMarkdown(editor.state.doc).trim()).toBe(
      '![](https://www.youtube.com/watch?v=aqz-KE-bpKQ)',
    )
    await expect.element(youtubeEmbed).toMatchTextContent('Big Buck Bunny')
  })

  it('embeds a pasted tweet link', async () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', 'https://twitter.com/jack/status/20')
    expect(editor.state.doc.textContent()).toBe('![](https://twitter.com/jack/status/20)')
    await expect.element(xPostEmbed).toBeInTheDocument()
  })

  it('replaces the selected text when pasting onto a selection', async () => {
    using fixture = setupPaste('drop me', 1, 8)
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(EMBED)
    await expect.element(youtubeEmbed).toBeInTheDocument()
  })

  it('leaves a non-embeddable URL as a normal paste', async () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', 'https://example.com')
    expect(editor.state.doc.textContent()).toBe('https://example.com')
    await expect.element(youtubeEmbed).not.toBeInTheDocument()
  })

  it('does not embed when the clipboard has text around the URL', async () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', `see ${YT}`)
    expect(editor.state.doc.textContent()).toBe(`see ${YT}`)
    await expect.element(youtubeEmbed).not.toBeInTheDocument()
  })

  it('does not embed inside a code block', async () => {
    using fixture = setupPaste('```js\nconst x = 1\n```', 12, 12)
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(`const x = 1${YT}`)
    await expect.element(youtubeEmbed).not.toBeInTheDocument()
  })

  it('embeds over a selection that spans two blocks', async () => {
    using fixture = setupPaste('one two\n\nthree four', 5, 15)
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(`one ${EMBED} four`)
    await expect.element(youtubeEmbed).toBeInTheDocument()
  })
})

describe('undo restores the raw link', () => {
  it('one undo turns the embed back into the link, a second removes it', async () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(EMBED)
    await expect.element(youtubeEmbed).toBeInTheDocument()

    // First undo: embed -> raw link. The iframe is gone; the URL text remains.
    Command.dispatch(editor, undo)
    expect(editor.state.doc.textContent()).toBe(YT)
    await expect.element(youtubeEmbed).not.toBeInTheDocument()

    // Second undo: link -> empty (pre-paste).
    Command.dispatch(editor, undo)
    expect(editor.state.doc.textContent()).toBe('')

    // Redo mirrors it: link, then embed. The second redo restores what the
    // first undo removed: the embed together with the snapshot that had been
    // written behind it.
    Command.dispatch(editor, redo)
    expect(editor.state.doc.textContent()).toBe(YT)
    Command.dispatch(editor, redo)
    expect(editor.state.doc.textContent().startsWith(EMBED)).toBe(true)
    expect(editor.state.doc.textContent()).toContain('"snapshot"')
    await expect.element(youtubeEmbed).toBeInTheDocument()
  })

  it('takes exactly two undo steps (proves the two-transaction split)', () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', YT)
    expect(undoDepth(editor.state)).toBe(2)
    Command.dispatch(editor, undo)
    // Still the raw link, not empty: one undo must not jump straight to pre-paste.
    expect(editor.state.doc.textContent()).toBe(YT)
  })

  it('keeps the surrounding text, removing only the pasted link', () => {
    using fixture = setupPaste('before ', 8, 8)
    const { editor } = fixture
    editor.paste('', YT)
    expect(editor.state.doc.textContent()).toBe(`before ${EMBED}`)
    Command.dispatch(editor, undo)
    expect(editor.state.doc.textContent()).toBe(`before ${YT}`)
    Command.dispatch(editor, undo)
    expect(editor.state.doc.textContent()).toBe('before ')
  })

  it('reverts via the real Ctrl-z / Cmd-z shortcut', async () => {
    using fixture = setupPaste()
    const { editor } = fixture
    editor.paste('', YT)
    await expect.element(youtubeEmbed).toBeInTheDocument()

    editor.focus()
    await userEvent.keyboard('{ControlOrMeta>}z{/ControlOrMeta}')
    expect(editor.state.doc.textContent()).toBe(YT)
    await expect.element(youtubeEmbed).not.toBeInTheDocument()
  })
})
