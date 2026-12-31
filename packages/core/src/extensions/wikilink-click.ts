import type { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { WIKILINK_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import { getAtomUnitAt, getAtomViewSourcePos } from '../utils/atom-view.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import type { MdWikilinkAttrs } from './inline-marks.ts'
import { defineMarkClickHandler } from './mark-click.ts'

export interface WikilinkHit {
  from: number
  to: number
  target: string
}

/**
 * Exported for tests.
 */
export function findWikilinkAt(state: GardState, pos: number): WikilinkHit | undefined {
  const unit = getAtomUnitAt(state, pos, 'mdWikilink')
  if (!unit) return
  const { target } = unit.mark.attrs as object as MdWikilinkAttrs
  return { from: unit.from, to: unit.to, target }
}

/**
 * Resolve the wiki link represented by a visible preview element.
 *
 * The preview label is non-editable and can be much wider than its Markdown
 * source. Resolving from click coordinates therefore risks landing on the
 * next adjacent mark; the element has the exact source position.
 */
export function findWikilinkForElement(
  view: Wordgard,
  element: HTMLElement,
): WikilinkHit | undefined {
  const pos = getAtomViewSourcePos(view, element)
  return pos == null ? undefined : findWikilinkAt(view.state, pos)
}

export interface WikilinkClickPayload {
  target: string
  /**
   * The originating click, or the `Enter`/`Mod-Enter` key press that followed the link.
   */
  event: MouseEvent | KeyboardEvent
  /**
   * Whether the platform's mod key (`Command` on Apple, `Ctrl` elsewhere) was held
   * beyond the gesture that triggered the activation.
   */
  mod: boolean
}

export type WikilinkClickHandler = (payload: WikilinkClickPayload) => void

/**
 * Call `onClick` when the user clicks a rendered wikilink label, or presses
 * `Mod-Enter` with the caret on one. The `event` is the originating
 * `MouseEvent` or `KeyboardEvent`.
 */
export function defineWikilinkClickHandler(
  getOnClick?: (state: GardState) => WikilinkClickHandler | undefined,
): GardState.Extension {
  return defineMarkClickHandler<string>({
    enabled: (state) => !!getOnClick?.(state),
    selector: `.${WIKILINK_VIEW_PREVIEW_CLASS}`,
    preventDefault: false,
    findPayloadAt: (state, pos) => findWikilinkAt(state, pos)?.target,
    findPayloadForElement: (view, element) => findWikilinkForElement(view, element)?.target,
    onClick: (target, event, state) => {
      const onClick = getOnClick?.(state)
      return onClick?.({
        target,
        event,
        mod: isModEvent(event),
      })
    },
  })
}
