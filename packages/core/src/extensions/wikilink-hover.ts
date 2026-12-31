import type { GardState } from 'wordgard/state'

import { WIKILINK_VIEW_PREVIEW_CLASS } from '../class-names.ts'

import { defineHoverField, defineMarkHoverHandler } from './mark-hover.ts'
import { findWikilinkAt, findWikilinkForElement, type WikilinkHit } from './wikilink-click.ts'

const wikilinkHoverField = defineHoverField('meowdown-wikilink-hover')

const OPEN_DELAY = 300
const CLOSE_DELAY = 100

export interface WikilinkHoverHit extends WikilinkHit {
  element: HTMLElement
}

export type WikilinkHoverHandler = (hit: WikilinkHoverHit | undefined) => void

export function defineWikilinkHoverHandler(
  onHoverChange: WikilinkHoverHandler,
): GardState.Extension {
  return defineMarkHoverHandler<WikilinkHit>({
    field: wikilinkHoverField,
    selector: `.${WIKILINK_VIEW_PREVIEW_CLASS}`,
    openDelay: OPEN_DELAY,
    closeDelay: CLOSE_DELAY,
    tap: false,
    findPayloadAt: findWikilinkAt,
    findPayloadForElement: findWikilinkForElement,
    isSamePayload: (previous, next) => previous.target === next.target,
    onHoverChange: (hit) => {
      onHoverChange(hit ? { ...hit.payload, element: hit.element } : undefined)
    },
  })
}
