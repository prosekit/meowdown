import { YOUTUBE_VIDEO_CLICK, type YouTubeVideoClickEvent } from '@meowdown/embed/youtube'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

export type YouTubeVideoClickHandler = (event: YouTubeVideoClickEvent) => void

export function defineYouTubeVideoClickHandler(
  getOnClick?: (state: GardState) => YouTubeVideoClickHandler | undefined,
): GardState.Extension {
  return Wordgard.Plugin.define((wg) => {
    const controller = new AbortController()
    wg.contentDOM.addEventListener(
      YOUTUBE_VIDEO_CLICK,
      (event) => {
        const handler = getOnClick?.(wg.state)
        if (!handler) return
        handler(event as YouTubeVideoClickEvent)
      },
      { signal: controller.signal },
    )
    const cleanup = () => controller.abort()
    return { disconnect: cleanup, remove: cleanup }
  })
}
