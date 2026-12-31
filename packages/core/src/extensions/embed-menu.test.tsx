import { readClipboard } from '@meowdown/vitest/clipboard'
import { describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import { updateEditorConfig } from './editor-config.ts'
import {
  convertEmbedToLink,
  defineEmbedMenuHandler,
  deleteEmbed,
  type EmbedMenuOpenHandler,
} from './embed-menu.ts'

const pmRoot = page.locate('.ProseMirror')
const videoEmbed = pmRoot.getByTestId('youtube-video-embed')
const xPostEmbed = pmRoot.getByTestId('x-post-embed')

const VIDEO_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'

function setupEmbed(text: string): Fixture {
  const fixture = setupFixture({
    extensionOptions: {
      markMode: 'hide',
      resolveXPost: () => createXPost(),
      resolveYouTubeVideo: () => createYouTubeVideo(),
    },
  })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(text)))
  return fixture
}

describe('defineEmbedMenuHandler', () => {
  it('opens from the menu button and keeps the selection', async () => {
    const onOpen = vi.fn<EmbedMenuOpenHandler>()
    using fixture = setupEmbed(`a<a> ![](${VIDEO_URL})`)
    fixture.editor.use(defineEmbedMenuHandler(onOpen))
    fixture.view.focus()
    const { from } = fixture.state.selection
    const button = videoEmbed.getByRole('button', { name: 'More' })
    // The button takes the pointer only while the card is hovered.
    await userEvent.hover(videoEmbed)
    await userEvent.click(button)
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'youtube-video', src: VIDEO_URL, from: 3 }),
      button.element(),
    )
    expect(fixture.state.selection.from).toBe(from)
    expect(fixture.view.hasFocus).toBe(true)
  })

  it('Mod-/ opens the menu of the selected card', async () => {
    const onOpen = vi.fn<EmbedMenuOpenHandler>()
    using fixture = setupEmbed(`a <a>![](${VIDEO_URL})`)
    fixture.editor.use(defineEmbedMenuHandler(onOpen))
    await expect.element(videoEmbed).toBeInTheDocument()
    fixture.view.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(fixture.state.selection.empty).toBe(false)
    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: 'youtube-video', src: VIDEO_URL }),
      videoEmbed.getByRole('button', { name: 'More' }).element(),
    )
  })

  it('Mod-/ does nothing at a caret beside the card', async () => {
    const onOpen = vi.fn<EmbedMenuOpenHandler>()
    using fixture = setupEmbed(`a <a>![](${VIDEO_URL})`)
    fixture.editor.use(defineEmbedMenuHandler(onOpen))
    await expect.element(videoEmbed).toBeInTheDocument()
    fixture.view.focus()
    await userEvent.keyboard('{ControlOrMeta>}/{/ControlOrMeta}')
    expect(onOpen).not.toHaveBeenCalled()
  })
})

describe('convertEmbedToLink', () => {
  it('turns a card without alt text into its bare URL and drops the comment', () => {
    using fixture = setupEmbed(`a ![](${VIDEO_URL})<!-- {"width":200} --> b`)
    expect(fixture.editor.exec(convertEmbedToLink(5))).toBe(true)
    expect(fixture.selectionSnapshot).toBe(`a ${VIDEO_URL}┃ b`)
  })

  it('turns a card with alt text into a link with the alt text as label', () => {
    using fixture = setupEmbed(`![Bunny](${VIDEO_URL} "title")`)
    expect(fixture.editor.exec(convertEmbedToLink(3))).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe(`[Bunny](${VIDEO_URL} "title")\n`)
  })

  it('refuses a plain image', () => {
    using fixture = setupEmbed('![cat](cat.png)')
    expect(fixture.editor.exec(convertEmbedToLink(3))).toBe(false)
    expect(docToMarkdown(fixture.doc)).toBe('![cat](cat.png)\n')
  })
})

describe('deleteEmbed', () => {
  it('deletes the card with its comment, and undo restores it', () => {
    const text = `a ![](${VIDEO_URL})<!-- {"width":200} --> b`
    using fixture = setupEmbed(text)
    expect(fixture.editor.exec(deleteEmbed(5))).toBe(true)
    expect(fixture.selectionSnapshot).toBe('a ┃ b')
    fixture.editor.commands.undo()
    expect(fixture.doc.textContent()).toContain(`![](${VIDEO_URL})<!-- {"width":200`)
  })

  it('deletes a plain image', () => {
    using fixture = setupEmbed('a ![cat](cat.png) b')
    expect(fixture.editor.exec(deleteEmbed(5))).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('a  b\n')
  })

  it('refuses a position outside a card', () => {
    using fixture = setupEmbed('plain text')
    expect(fixture.editor.exec(deleteEmbed(3))).toBe(false)
  })
})

describe('text inside a card', () => {
  async function dragAcrossPost(): Promise<void> {
    const text = xPostEmbed.getByText('just setting up my twttr')
    await expect.element(text).toBeVisible()
    const { width, height } = text.element().getBoundingClientRect()
    await userEvent.dragAndDrop(text, text, {
      sourcePosition: { x: 1, y: height / 2 },
      targetPosition: { x: width - 1, y: height / 2 },
    })
  }

  it('is selected by a drag and copied in a read-only editor', async () => {
    using fixture = setupEmbed('![](https://x.com/jack/status/20)')
    updateEditorConfig(fixture.editor, { readOnly: true })
    await dragAcrossPost()
    expect(getSelection()?.toString()).toBe('just setting up my twttr')
    await userEvent.copy()
    const { text } = await readClipboard()
    expect(text).toBe('just setting up my twttr')
  })

  // The original selected document text instead: its view prevented the native
  // `mousedown`.
  it('is selected by a drag in an editable editor', async () => {
    using fixture = setupEmbed('![](https://x.com/jack/status/20)')
    void fixture
    await dragAcrossPost()
    expect(getSelection()?.toString()).toBe('just setting up my twttr')
  })
})
