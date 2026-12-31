import type { GardState } from 'wordgard/state'

import { LINK_TEXT_MARK_CLASS } from '../class-names.ts'

import { getLinkUnitAt, type LinkUnit } from './get-link-unit-at.ts'
import { defineHoverField, defineMarkHoverHandler, type MarkHoverHit } from './mark-hover.ts'

const linkHoverField = defineHoverField('meowdown-link-hover')

const OPEN_DELAY = 300
const CLOSE_DELAY = 100

export type LinkHoverHandler = (hit: MarkHoverHit<LinkUnit> | undefined) => void

export interface LinkHoverOptions {
  canLeave?: (() => boolean) | undefined
}

export function defineLinkHoverHandler(
  onHoverChange: LinkHoverHandler,
  { canLeave }: LinkHoverOptions = {},
): GardState.Extension {
  return defineMarkHoverHandler<LinkUnit>({
    field: linkHoverField,
    selector: `.${LINK_TEXT_MARK_CLASS}`,
    openDelay: OPEN_DELAY,
    closeDelay: CLOSE_DELAY,
    tap: true,
    canLeave,
    findPayloadAt: (state, pos): LinkUnit | undefined => {
      return getLinkUnitAt(state, pos)
    },
    isSamePayload: (previous, next) => {
      return previous.href === next.href && previous.title === next.title
    },
    onHoverChange,
  })
}

export function dismissLinkHover(state: GardState): void {
  state.field(linkHoverField, false)?.dismiss()
}
