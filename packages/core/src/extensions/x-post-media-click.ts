import { X_POST_MEDIA_CLICK, type XPostMediaClickEvent } from '@meowdown/embed/x'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

export type XPostMediaClickHandler = (event: XPostMediaClickEvent) => void

export function defineXPostMediaClickHandler(
  getOnClick?: (state: GardState) => XPostMediaClickHandler | undefined,
): GardState.Extension {
  return Wordgard.Plugin.define((wg) => {
    const controller = new AbortController()
    wg.contentDOM.addEventListener(
      X_POST_MEDIA_CLICK,
      (event) => {
        const handler = getOnClick?.(wg.state)
        if (!handler) return
        handler(event as XPostMediaClickEvent)
      },
      { signal: controller.signal },
    )
    const cleanup = () => controller.abort()
    return { disconnect: cleanup, remove: cleanup }
  })
}
