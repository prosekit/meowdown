import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

export interface MarkClickConfig<Payload> {
  /**
   * The click target must sit inside this selector, tested via `closest`.
   */
  selector: string
  /**
   * The payload for the mark covering `pos`, or `undefined` when the click misses it.
   */
  findPayloadAt: (state: GardState, pos: number) => Payload | undefined
  /**
   * Resolve atom widgets from their source range instead of click coordinates.
   */
  findPayloadForElement?: (wg: Wordgard, element: HTMLElement) => Payload | undefined
  /**
   * Fired when a click lands on the mark.
   */
  onClick: (payload: Payload, event: MouseEvent, state: GardState) => void
  /**
   * Stops native handling (e.g. `<a>` navigation) before firing.
   */
  preventDefault: boolean

  enabled?: (state: GardState) => boolean
}

/**
 * Shared click plumbing for text-backed marks (wikilinks, Markdown links, tags):
 * a click anywhere on the rendered mark fires `onClick`.
 */
export function defineMarkClickHandler<Payload>(
  config: MarkClickConfig<Payload>,
): GardState.Extension {
  return Wordgard.domEventHandler('click', (event, wg) => {
    if (config.enabled && !config.enabled(wg.state)) return false
    const target = event.target as HTMLElement | null
    const element = target?.closest?.<HTMLElement>(config.selector)
    if (!element || !wg.dom.contains(element)) return false
    const payload = config.findPayloadForElement
      ? config.findPayloadForElement(wg, element)
      : config.findPayloadAt(wg.state, wg.posAtCoords({ x: event.clientX, y: event.clientY }).pos)
    if (payload == null) return false
    if (config.preventDefault) event.preventDefault()
    config.onClick(payload, event, wg.state)
    return true
  })
}
