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
 * `target` is the preview's menu button or resize handle.
 */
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
   * from it; a touch tap delivers its `mousedown`.
   */
  event: MouseEvent | KeyboardEvent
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
 * Call `onClick` when the user clicks or taps a rendered image preview, with
 * the image's markdown `src`, `alt`, and the originating event.
 */
export function defineImageClickHandler(
  getOnClick?: (state: EditorState) => ImageClickHandler | undefined,
): PlainExtension {
  return definePlugin(
    new Plugin({
      key: imageClickKey,
      props: {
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
