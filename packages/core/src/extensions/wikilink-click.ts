import type { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { WIKILINK_VIEW_PREVIEW_CLASS } from '../class-names.ts'
import type { MdWikilinkAttrs } from '../schema/index.ts'
import { getAtomViewSourcePos } from '../utils/atom-view.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import { defineMarkClickHandler } from './mark-click.ts'
import { getMarkRangeAt } from './mark-range.ts'

export interface WikilinkHit {
  from: number
  to: number
  target: string
}

export function findWikilinkAt(state: GardState, pos: number): WikilinkHit | undefined {
  const range = getMarkRangeAt(state, pos, 'mdWikilink')
  if (!range) return
  const { target } = range.mark.value as MdWikilinkAttrs
  return { from: range.from, to: range.to, target }
}

export function findWikilinkForElement(
  wg: Wordgard,
  element: HTMLElement,
): WikilinkHit | undefined {
  const pos = getAtomViewSourcePos(wg, element)
  return pos == null ? undefined : findWikilinkAt(wg.state, pos)
}

export interface WikilinkClickPayload {
  target: string
  event: MouseEvent | KeyboardEvent
  mod: boolean
}

export type WikilinkClickHandler = (payload: WikilinkClickPayload) => void

export function defineWikilinkClickHandler(
  getOnClick?: (state: GardState) => WikilinkClickHandler | undefined,
): GardState.Extension {
  return defineMarkClickHandler<string>({
    enabled: (state) => !!getOnClick?.(state),
    selector: `.${WIKILINK_VIEW_PREVIEW_CLASS}`,
    preventDefault: false,
    findPayloadAt: (state, pos) => findWikilinkAt(state, pos)?.target,
    findPayloadForElement: (wg, element) => findWikilinkForElement(wg, element)?.target,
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
