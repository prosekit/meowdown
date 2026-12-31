import { YOUTUBE_VIDEO_CLICK, type YouTubeVideoClickDetail } from '@meowdown/embed/youtube'
import { describe, expect, it, vi } from 'vitest'

import { setupFixture } from '../testing/index.ts'
import { createYouTubeVideo } from '../testing/youtube-fixture.ts'

import { updateEditorConfig } from './editor-config.ts'
import type { YouTubeVideoClickHandler } from './youtube-video-click.ts'

function createVideoClickDetail(element: HTMLElement): YouTubeVideoClickDetail {
  return {
    video: createYouTubeVideo(),
    videoId: 'aqz-KE-bpKQ',
    startSeconds: 0,
    short: false,
    embedUrl: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1',
    element,
  }
}

function dispatchVideoClickEvent(target: HTMLElement, detail: YouTubeVideoClickDetail): boolean {
  return target.dispatchEvent(
    new CustomEvent(YOUTUBE_VIDEO_CLICK, {
      detail,
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  )
}

describe('defineYouTubeVideoClickHandler', () => {
  it('invokes onYouTubeVideoClick when meowdown-embed-youtube-click bubbles inside the editor', () => {
    const onYouTubeVideoClick = vi.fn<YouTubeVideoClickHandler>()
    using fixture = setupFixture({ extensionOptions: { onYouTubeVideoClick } })
    const { dom, n } = fixture
    fixture.set(n.doc(n.paragraph('video')))

    const target = dom.firstElementChild as HTMLElement
    const detail = createVideoClickDetail(target)
    const notCanceled = dispatchVideoClickEvent(target, detail)

    expect(notCanceled).toBe(true)
    expect(onYouTubeVideoClick).toHaveBeenCalledTimes(1)
    expect(onYouTubeVideoClick.mock.calls[0]?.[0].detail).toEqual(detail)
  })

  it('propagates preventDefault from onYouTubeVideoClick', () => {
    const onYouTubeVideoClick = vi.fn((event: CustomEvent<YouTubeVideoClickDetail>) => {
      event.preventDefault()
    })
    using fixture = setupFixture({ extensionOptions: { onYouTubeVideoClick } })
    const { dom, n } = fixture
    fixture.set(n.doc(n.paragraph('video')))

    const target = dom.firstElementChild as HTMLElement
    const notCanceled = dispatchVideoClickEvent(target, createVideoClickDetail(target))

    expect(notCanceled).toBe(false)
    expect(onYouTubeVideoClick).toHaveBeenCalledTimes(1)
  })

  it('uses the latest handler after updateEditorConfig', () => {
    const firstHandler = vi.fn()
    const secondHandler = vi.fn()
    using fixture = setupFixture({ extensionOptions: { onYouTubeVideoClick: firstHandler } })
    const { editor, dom, n } = fixture
    fixture.set(n.doc(n.paragraph('video')))

    updateEditorConfig(editor, { onYouTubeVideoClick: secondHandler })
    const target = dom.firstElementChild as HTMLElement
    dispatchVideoClickEvent(target, createVideoClickDetail(target))

    expect(firstHandler).not.toHaveBeenCalled()
    expect(secondHandler).toHaveBeenCalledTimes(1)
  })
})
