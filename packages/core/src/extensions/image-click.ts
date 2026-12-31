import { matchEmbed, type EmbedKind } from '@meowdown/markdown'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import {
  EMBED_MENU_BUTTON_CLASS,
  IMAGE_RESIZE_HANDLE_CLASS,
  IMAGE_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import type { MdImageAttrs } from '../schema/index.ts'
import { getAtomViewSourcePos } from '../utils/atom-view.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import { getMarkRangeAt } from './mark-range.ts'

export interface ImageHit {
  from: number
  to: number
  kind: EmbedKind | 'image'
  src: string
  alt: string
  syntax: 'wikiEmbed' | null
}

export type EmbedHit = ImageHit

function getClosestImagePreview(target: EventTarget | null): HTMLElement | undefined {
  if (!(target instanceof HTMLElement)) return
  if (target.closest(`.${EMBED_MENU_BUTTON_CLASS}, .${IMAGE_RESIZE_HANDLE_CLASS}`)) return
  const preview = target.closest<HTMLElement>(`.${IMAGE_VIEW_PREVIEW_CLASS}`)
  if (!preview || preview.dataset.postEmbed != null) return
  return preview
}

function getPreviewImage(preview: HTMLElement): HTMLImageElement | undefined | null {
  return preview.querySelector('img')
}

export function findImageAt(state: GardState, pos: number): ImageHit | undefined {
  const range = getMarkRangeAt(state, pos, 'mdImage')
  if (!range) return
  const { from, to, mark } = range
  const { src, alt, syntax } = mark.value as MdImageAttrs
  const kind = matchEmbed(src) ?? 'image'
  return { from, to, src, alt, syntax, kind }
}

export function findImageForElement(wg: Wordgard, element: Element): ImageHit | undefined {
  const pos = getAtomViewSourcePos(wg, element)
  return pos == null ? undefined : findImageAt(wg.state, pos)
}

export interface ImageClickPayload {
  src: string
  alt: string
  event: MouseEvent | KeyboardEvent
  element?: HTMLImageElement | undefined
  mod: boolean
}

export type ImageClickHandler = (payload: ImageClickPayload) => void

export function defineImageClickHandler(
  getOnClick?: (state: GardState) => ImageClickHandler | undefined,
): GardState.Extension {
  return Wordgard.domEventHandler('click', (event, wg) => {
    const handler = getOnClick?.(wg.state)
    if (!handler) return false
    const preview = getClosestImagePreview(event.target)
    if (!preview || !wg.dom.contains(preview)) return false
    const hit = findImageForElement(wg, preview)
    if (!hit) return false
    handler({
      src: hit.src,
      alt: hit.alt,
      event,
      element: getPreviewImage(preview) ?? undefined,
      mod: isModEvent(event),
    })
    return true
  })
}
