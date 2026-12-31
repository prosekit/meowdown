import type { GardState } from 'wordgard/state'

import { TAG_MARK_CLASS } from '../class-names.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import { defineMarkClickHandler } from './mark-click.ts'
import { getMarkRangeAt } from './mark-range.ts'

export interface TagHit {
  from: number
  to: number
  tag: string
}

export function findTagAt(state: GardState, pos: number): TagHit | undefined {
  const range = getMarkRangeAt(state, pos, 'mdTag')
  if (!range) return
  const text = state.doc.textContent({ from: range.from, to: range.to })
  const tag = text.startsWith('#') ? text.slice(1) : text
  return { from: range.from, to: range.to, tag }
}

export interface TagClickPayload {
  tag: string
  event: MouseEvent | KeyboardEvent
  mod: boolean
}

export type TagClickHandler = (payload: TagClickPayload) => void

export function defineTagClickHandler(
  getOnClick?: (state: GardState) => TagClickHandler | undefined,
): GardState.Extension {
  return defineMarkClickHandler<string>({
    enabled: (state) => !!getOnClick?.(state),
    selector: `.${TAG_MARK_CLASS}`,
    preventDefault: false,
    findPayloadAt: (state, pos) => findTagAt(state, pos)?.tag,
    onClick: (tag, event, state) => {
      const onClick = getOnClick?.(state)
      return onClick?.({
        tag,
        event,
        mod: isModEvent(event),
      })
    },
  })
}
