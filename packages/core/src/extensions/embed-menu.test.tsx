import { describe, expect, it } from 'vitest'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { setupFixture, type Fixture } from '../testing/index.ts'
import { createXPost } from '../testing/x-post-fixture.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import { convertEmbedToLink, deleteEmbed } from './embed-menu.ts'

const X_POST_URL = 'https://x.com/jack/status/20'
const YOUTUBE_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
const IMAGE_URL = 'https://example.com/photo.png'

function setupEmbed(markdown: string): Fixture {
  const fixture = setupFixture({
    extensionOptions: {
      resolveXPost: () => createXPost(),
      resolveYouTubeVideo: () => createYouTubeVideo(),
    },
  })
  const { n } = fixture
  fixture.set(n.doc(n.paragraph(markdown)))
  return fixture
}

describe('embed-menu commands', () => {
  it('converts a bare X post embed to a bare URL', () => {
    using fixture = setupEmbed(`![](${X_POST_URL})`)
    const { view } = fixture

    const converted = convertEmbedToLink(1)(view.state, view.dispatch, view)

    expect(converted).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe(`${X_POST_URL}\n`)
  })

  it('converts a YouTube embed with alt text to a markdown link', () => {
    using fixture = setupEmbed(`![Big Buck Bunny](${YOUTUBE_URL})`)
    const { view } = fixture

    const converted = convertEmbedToLink(1)(view.state, view.dispatch, view)

    expect(converted).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe(`[Big Buck Bunny](${YOUTUBE_URL})\n`)
  })

  it('drops trailing magic comments when converting an embed to a link', () => {
    using fixture = setupEmbed(`![](${YOUTUBE_URL})<!-- {"width":400} -->`)
    const { view } = fixture

    const converted = convertEmbedToLink(1)(view.state, view.dispatch, view)

    expect(converted).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe(`${YOUTUBE_URL}\n`)
  })

  it('refuses to convert a plain image to a link', () => {
    using fixture = setupEmbed(`![photo](${IMAGE_URL})`)
    const { view } = fixture

    const converted = convertEmbedToLink(1)(view.state, view.dispatch, view)

    expect(converted).toBe(false)
    expect(docToMarkdown(fixture.doc)).toBe(`![photo](${IMAGE_URL})\n`)
  })

  it('deletes an image embed and leaves surrounding text intact', () => {
    using fixture = setupEmbed(`before ![photo](${IMAGE_URL}) after`)
    const { view } = fixture
    const imagePos = fixture.doc.textContent.indexOf('![') + 1

    const deleted = deleteEmbed(imagePos)(view.state, view.dispatch, view)

    expect(deleted).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('before  after\n')
  })

  it('deletes an X post card embed completely', () => {
    using fixture = setupEmbed(`![](${X_POST_URL})`)
    const { view } = fixture

    const deleted = deleteEmbed(1)(view.state, view.dispatch, view)

    expect(deleted).toBe(true)
    expect(docToMarkdown(fixture.doc)).toBe('\n')
  })

  it('returns false when no embed exists at the position', () => {
    using fixture = setupEmbed('plain text')
    const { view } = fixture

    expect(convertEmbedToLink(1)(view.state, view.dispatch, view)).toBe(false)
    expect(deleteEmbed(1)(view.state, view.dispatch, view)).toBe(false)
  })
})
