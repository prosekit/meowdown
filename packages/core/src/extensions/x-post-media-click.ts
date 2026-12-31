import { X_POST_MEDIA_CLICK, type XPostMediaClickEvent } from '@meowdown/embed/x'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

/**
 * Receives the `meowdown-embed-media-click` event of an X post card. Its
 * `detail` holds the activated photo or video, its sibling items, and the
 * rendered thumbnail element. Call `event.preventDefault()` to cancel the
 * card's own default (open the photo URL, play the video in place).
 */
export type XPostMediaClickHandler = (event: XPostMediaClickEvent) => void

/**
 * Call `onClick` when the user activates a photo or video inside an X post
 * card.
 */
export function defineXPostMediaClickHandler(
  getOnClick?: (state: GardState) => XPostMediaClickHandler | undefined,
): GardState.Extension {
  return Wordgard.domEventHandler(X_POST_MEDIA_CLICK, (event, view) => {
    const handler = getOnClick?.(view.state)
    if (!handler) return false
    handler(event)
    return event.defaultPrevented
  })
}
