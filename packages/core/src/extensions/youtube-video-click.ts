import { YOUTUBE_VIDEO_CLICK, type YouTubeVideoClickEvent } from '@meowdown/embed/youtube'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

/**
 * Receives the `meowdown-embed-youtube-click` event of a YouTube card. Its
 * `detail` holds the video, the player URL, and the rendered thumbnail
 * element. Call `event.preventDefault()` to cancel the card's own default
 * (play the video in place).
 */
export type YouTubeVideoClickHandler = (event: YouTubeVideoClickEvent) => void

/**
 * Call `onClick` when the user activates the poster of a YouTube card.
 */
export function defineYouTubeVideoClickHandler(
  getOnClick?: (state: GardState) => YouTubeVideoClickHandler | undefined,
): GardState.Extension {
  return Wordgard.domEventHandler(YOUTUBE_VIDEO_CLICK, (event, view) => {
    const handler = getOnClick?.(view.state)
    if (!handler) return false
    handler(event)
    return event.defaultPrevented
  })
}
