import { isElementLike } from '@ocavue/utils'
import type { Plot } from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import { GardState } from 'wordgard/state'

const MAX_CLICK_DISTANCE_PX = 4

/**
 * Handle a single click of the main mouse button that moves no selection.
 * `pos` is the document position under the pointer. Return `true` to stop the
 * later handlers.
 */
export type ClickHandler = (view: Wordgard, pos: number, event: MouseEvent) => boolean

interface PressedClick {
  readonly x: number
  readonly y: number
  readonly pos: number
  readonly doc: Plot.Doc
}

interface ClickRecognizer extends Wordgard.Plugin.Value {
  pressed: PressedClick | undefined
}

function getEventPos(view: Wordgard, event: MouseEvent): number {
  return view.posAtCoords({ x: event.clientX, y: event.clientY }).pos
}

// The mark under the pointer can render again between `mousedown` and
// `mouseup`, and then the browser sends `click` to a common ancestor. So the
// click is recognized from `mouseup`, whose target is the current element.
const clickRecognizer = /* @__PURE__ */ Wordgard.Plugin.define(
  (): ClickRecognizer => ({ pressed: undefined }),
  (plugin) => [
    plugin.eventObserver('mousedown', (_event, _view, recognizer) => {
      recognizer.pressed = undefined
    }),
    // The lowest precedence sees only a `mousedown` that no other handler consumed.
    GardState.prec.lowest(
      plugin.eventHandler('mousedown', (event, view, recognizer) => {
        if (event.button === 0 && event.detail <= 1) {
          recognizer.pressed = {
            x: event.clientX,
            y: event.clientY,
            pos: getEventPos(view, event),
            doc: view.state.doc,
          }
        }
        return false
      }),
    ),
    plugin.eventHandler('mouseup', (event, view, recognizer) => {
      const { pressed } = recognizer
      recognizer.pressed = undefined
      if (
        !pressed ||
        event.button !== 0 ||
        Math.abs(event.clientX - pressed.x) > MAX_CLICK_DISTANCE_PX ||
        Math.abs(event.clientY - pressed.y) > MAX_CLICK_DISTANCE_PX
      ) {
        return false
      }
      const pos = view.state.doc === pressed.doc ? pressed.pos : getEventPos(view, event)
      return view.state.facet(clickHandlers).some((handler) => handler(view, pos, event))
    }),
  ],
)

const clickHandlers: GardState.Facet<ClickHandler> =
  /* @__PURE__ */ GardState.Facet.define<ClickHandler>({ name: 'meowdown-click' })

/**
 * Call `handler` for every single click in the editor content.
 */
export function defineClickHandler(handler: ClickHandler): GardState.Extension {
  return [clickRecognizer.extension, clickHandlers.of(handler)]
}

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
   * Resolve atom previews from their source position instead of click coordinates.
   */
  findPayloadForElement?: (view: Wordgard, element: HTMLElement) => Payload | undefined
  /**
   * Fired when a click lands on the mark.
   */
  onClick: (payload: Payload, event: MouseEvent, state: GardState) => void
  /**
   * Stops native handling before firing.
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
  return defineClickHandler((view, pos, event) => {
    if (config.enabled && !config.enabled(view.state)) return false
    const { target } = event
    const element = isElementLike(target) ? target.closest<HTMLElement>(config.selector) : null
    if (!element) return false
    const payload = config.findPayloadForElement
      ? config.findPayloadForElement(view, element)
      : config.findPayloadAt(view.state, pos)
    if (payload == null) return false
    if (config.preventDefault) event.preventDefault()
    config.onClick(payload, event, view.state)
    return true
  })
}
