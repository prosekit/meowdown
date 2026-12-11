import { matchEmbed, type EmbedKind } from '@meowdown/markdown'
import { definePlugin, type PlainExtension } from '@prosekit/core'
import { Plugin, PluginKey, type EditorState } from '@prosekit/pm/state'
import type { EditorView } from '@prosekit/pm/view'

import {
  EMBED_MENU_BUTTON_CLASS,
  IMAGE_RESIZE_HANDLE_CLASS,
  IMAGE_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import { getAtomViewSourcePos } from '../utils/atom-view.ts'
import { isModEvent } from '../utils/is-mod-event.ts'

import type { MdImageAttrs } from './inline-marks.ts'
import { getMarkRangeAt } from './mark-range.ts'

const imageClickKey = new PluginKey('meowdown-image-click')

/**
 * An image, X post card, or YouTube card in the document. Its `![](src)` or
 * `![[target]]` source, including any trailing magic comment, spans `from` to
 * `to`.
 */
export interface ImageHit {
  from: number
  to: number
  /**
   * The kind of card that `src` renders, or `image` for a plain image.
   */
  kind: EmbedKind | 'image'
  /**
   * The image or post URL: the Markdown destination, or the resolved target
   * of a `![[target]]` embed.
   */
  src: string
  /**
   * The alt text, or for a `![[target]]` embed, its display text or file name.
   */
  alt: string
  /**
   * `wikiEmbed` for a `![[target]]` source, otherwise `null`.
   */
  syntax: 'wikiEmbed' | null
}

/**
 * An {@link ImageHit} seen as what the menu acts on, which is just as often an
 * X post or YouTube card as a plain image.
 */
export type EmbedHit = ImageHit

/**
 * The image preview wrapper around `target`, or nothing when the wrapper holds
 * a post-embed card (its links and controls have their own click behavior) or
 * `target` is the preview's menu button.
 */
function getClosestImagePreview(target: EventTarget | null): HTMLElement | undefined {
  if (!(target instanceof HTMLElement)) return
  if (target.closest(`.${EMBED_MENU_BUTTON_CLASS}`)) return
  const preview = target.closest<HTMLElement>(`.${IMAGE_VIEW_PREVIEW_CLASS}`)
  if (!preview || preview.dataset.postEmbed != null) return
  return preview
}

function getPreviewImage(preview: HTMLElement): HTMLImageElement | undefined | null {
  return preview.querySelector('img')
}

export function findImageAt(state: EditorState, pos: number): ImageHit | undefined {
  const range = getMarkRangeAt(state, pos, 'mdImage')
  if (!range) return
  const { from, to, mark } = range
  const { src, alt, syntax } = mark.attrs as MdImageAttrs
  const kind = matchEmbed(src) ?? 'image'
  return { from, to, src, alt, syntax, kind }
}

/**
 * The image whose rendered preview, menu button, or other element is `element`.
 */
export function findImageForElement(view: EditorView, element: Element): ImageHit | undefined {
  const pos = getAtomViewSourcePos(view, element)
  return pos == null ? undefined : findImageAt(view.state, pos)
}

/**
 * Payload for {@link ImageClickHandler}.
 */
export interface ImageClickPayload {
  /**
   * The resolved source from `![alt](src)` or a claimed `![[target]]`.
   */
  src: string
  /**
   * The image alt text.
   */
  alt: string
  /**
   * The originating click or touch tap, or the `Enter`/`Mod-Enter` key press
   * that followed the selected image. Read the target or position a popover
   * from it; a touch surface delivers the `touchend` instead of a click.
   */
  event: MouseEvent | TouchEvent | KeyboardEvent
  /**
   * The rendered `<img>` of a click or tap, for example to zoom a lightbox
   * from. A key press has none.
   */
  element?: HTMLImageElement | undefined
  /**
   * Whether the platform's mod key (`Command` on Apple, `Ctrl` elsewhere) was held
   * beyond the gesture that triggered the activation.
   */
  mod: boolean
}

export type ImageClickHandler = (payload: ImageClickPayload) => void

/**
 * A touch that might become a tap on an image preview.
 */
interface PendingTap {
  identifier: number
  clientX: number
  clientY: number
}

/**
 * Fingers wander a little during a tap; past this it is a scroll or a drag.
 */
const TAP_MOVE_TOLERANCE = 10

function findTouch(touches: TouchList, identifier: number): Touch | undefined {
  return Array.from(touches).find((touch) => touch.identifier === identifier)
}

function isWithinTapTolerance(pending: PendingTap, touch: Touch): boolean {
  return (
    Math.abs(touch.clientX - pending.clientX) <= TAP_MOVE_TOLERANCE &&
    Math.abs(touch.clientY - pending.clientY) <= TAP_MOVE_TOLERANCE
  )
}

/**
 * Call `onClick` when the user clicks or taps a rendered image preview, with
 * the image's markdown `src`, `alt`, and the originating event.
 *
 * Touch taps are handled from `touchend` rather than the synthetic click:
 * previews live inside the editor contenteditable, and iOS WebKit's
 * tap-to-focus is a native gesture default action that only cancelling the
 * `touchend` can suppress — otherwise a tap briefly focuses the editor and
 * raises the software keyboard before the handler opens its own surface
 * (such as a lightbox).
 */
export function defineImageClickHandler(
  getOnClick?: (state: EditorState) => ImageClickHandler | undefined,
): PlainExtension {
  const pendingTaps = new WeakMap<EditorView, PendingTap>()

  const handleTouchEnd = (view: EditorView, event: TouchEvent): boolean => {
    const handler = getOnClick?.(view.state)
    const pending = pendingTaps.get(view)
    pendingTaps.delete(view)
    if (!handler) return false
    if (!pending || event.touches.length > 0) return false
    const touch = findTouch(event.changedTouches, pending.identifier)
    if (!touch || !isWithinTapTolerance(pending, touch)) return false
    const preview = getClosestImagePreview(event.target)
    if (!preview) return false
    // Cancelling the touchend also suppresses the synthetic click, so the
    // handler fires here instead of in handleClick.
    event.preventDefault()
    const hit = findImageForElement(view, preview)
    if (hit) {
      handler({
        src: hit.src,
        alt: hit.alt,
        event,
        element: getPreviewImage(preview) ?? undefined,
        mod: isModEvent(event),
      })
    }
    return true
  }

  return definePlugin(
    new Plugin({
      key: imageClickKey,
      view: (view) => {
        const controller = new AbortController()
        // The view listens to `touchend` passively, so a `handleDOMEvents`
        // handler cannot cancel it.
        view.dom.addEventListener('touchend', (event) => handleTouchEnd(view, event), {
          signal: controller.signal,
        })
        return { destroy: () => controller.abort() }
      },
      props: {
        handleDOMEvents: {
          pointerdown: (view, event) => {
            if (!getOnClick?.(view.state)) return false
            if (getClosestImagePreview(event.target) && event.pointerType !== 'mouse') {
              // Clickable image previews live inside the editor contenteditable. On touch surfaces,
              // tapping a rendered image can let the browser focus the editor on pointerdown before
              // the image click handler opens an external surface such as a lightbox. In mobile
              // WebKit this can briefly raise the software keyboard.
              event.preventDefault()
            }
            return false
          },
          touchstart: (view, event) => {
            if (!getOnClick?.(view.state)) return false
            pendingTaps.delete(view)
            if (event.touches.length !== 1) return false
            if (!getClosestImagePreview(event.target)) return false
            // A touch on the resize handle starts a resize, never a tap.
            if (
              event.target instanceof HTMLElement &&
              event.target.closest(`.${IMAGE_RESIZE_HANDLE_CLASS}`)
            ) {
              return false
            }
            const touch = event.changedTouches[0]
            if (!touch) return false
            pendingTaps.set(view, {
              identifier: touch.identifier,
              clientX: touch.clientX,
              clientY: touch.clientY,
            })
            return false
          },
          touchmove: (view, event) => {
            const pending = pendingTaps.get(view)
            if (!pending) return false
            const touch = findTouch(event.changedTouches, pending.identifier)
            if (touch && !isWithinTapTolerance(pending, touch)) pendingTaps.delete(view)
            return false
          },
          touchcancel: (view) => {
            pendingTaps.delete(view)
            return false
          },
        },
        handleClick: (view, _pos, event) => {
          const handler = getOnClick?.(view.state)
          if (!handler) return false
          const preview = getClosestImagePreview(event.target)
          if (!preview) return false
          const hit = findImageForElement(view, preview)
          if (!hit) return false
          handler({
            src: hit.src,
            alt: hit.alt,
            event,
            element: getPreviewImage(preview) ?? undefined,
            mod: isModEvent(event),
          })
          return true
        },
      },
    }),
  )
}
