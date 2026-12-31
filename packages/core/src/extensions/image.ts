import { registerXPost, type Resolver } from '@meowdown/embed/x'
import { registerYouTubeVideo, type YouTubeVideoElement } from '@meowdown/embed/youtube'
import { matchEmbed, type EmbedKind } from '@meowdown/markdown'
import { noop } from '@ocavue/utils'
import type { XPost, YouTubeVideo } from '@post-embed/types'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_CONTENT_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  EMBED_MENU_BUTTON_CLASS,
  EMBED_RESIZABLE_CLASS,
  getIconClass,
  ICON_BUTTON_CLASS,
  ICON_CLASS,
  IMAGE_RESIZABLE_CLASS,
  IMAGE_VIEW_CLASS,
  IMAGE_VIEW_CONTENT_CLASS,
  IMAGE_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import {
  defineAtomView,
  getAtomUnitAt,
  getAtomUnitForElement,
  type AtomPreview,
  type AtomUnit,
} from '../utils/atom-view.ts'
import { isApple } from '../utils/is-mod-event.ts'
import { NON_PROSE_ATTRS } from '../utils/non-prose-attrs.ts'
import type { PositionRange } from '../utils/range.ts'

import { textToLeaves } from './builders.ts'
import { ResizableBox, type ResizeEndDetail } from './image-resizable.ts'
import type { MdImageAttrs } from './inline-marks.ts'
import { findMark, forEachChunk } from './inline-query.ts'
import {
  formatMagicComment,
  parseMagicComment,
  stripMagicComment,
  type MagicComment,
} from './magic-comment.ts'
import {
  defaultResolveXPost,
  defaultResolveYouTubeVideo,
  parsePostEmbedSnapshot,
  type PostEmbedSnapshot,
  type XPostResolver,
  type YouTubeVideoResolver,
} from './post-embed.ts'
import { formatSizedWikiEmbed, parseWikiEmbed } from './wiki-embed.ts'

/**
 * The menu button of an image or card, handled by `defineEmbedMenuHandler`.
 * It stays out of the tab order: `Mod-/` opens the menu from the keyboard.
 */
function createEmbedMenuButton(): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = `${EMBED_MENU_BUTTON_CLASS} ${ICON_BUTTON_CLASS}`
  button.tabIndex = -1
  button.setAttribute('aria-label', 'More')
  button.setAttribute('aria-haspopup', 'menu')
  button.title = `More (${isApple ? '⌘/' : 'Ctrl+/'})`
  button.dataset.testid = 'embed-menu'

  const icon = document.createElement('span')
  icon.className = `${ICON_CLASS} ${getIconClass('ellipsis')}`
  icon.setAttribute('aria-hidden', 'true')
  button.appendChild(icon)
  return button
}

/**
 * The YouTube video saved in a mark's `snapshot` attr, or `null` to fetch it.
 */
function getSavedYouTubeVideo(snapshot: object | null): YouTubeVideo | null {
  const saved = snapshot == null ? undefined : parsePostEmbedSnapshot(snapshot)
  return saved?.kind === 'youtube-video' ? saved.data : null
}

/**
 * Maps a markdown `src` to a displayable URL, or `undefined` to skip rendering
 * that image. May return a `Promise` when the answer needs data that is not
 * loaded yet: the image appears once it resolves, and a rejection or an
 * `undefined` result leaves the source without a preview.
 */
export type ImageUrlResolver = (src: string) => string | undefined | Promise<string | undefined>

/**
 * Options for {@link defineImage}.
 */
export interface ImageOptions {
  /**
   * Map a markdown `src` to a displayable URL, or `undefined` to skip rendering
   * that image. May return a `Promise`; while it is pending, an image whose
   * `width` and `height` are both persisted shows a sized placeholder so the
   * resolved image does not shift the layout. Defaults to
   * `defaultResolveImageUrl`.
   */
  resolveImageUrl?: ImageUrlResolver | undefined
  /**
   * Resolve the data behind an X post URL.
   * When omitted, public posts use `defaultResolveXPost`.
   */
  resolveXPost?: XPostResolver | undefined
  /**
   * Additional trusted protocols for X media URLs, such as `reflect-asset:`.
   */
  mediaUrlProtocols?: string[] | undefined
  /**
   * Resolve the data behind a YouTube video URL, rendered as a
   * `meowdown-embed-youtube` card. Defaults to `defaultResolveYouTubeVideo`,
   * which reads YouTube's oEmbed endpoint.
   */
  resolveYouTubeVideo?: YouTubeVideoResolver | undefined
}

/**
 * Show an `src` as-is when it is an http(s) URL, otherwise skip rendering it.
 */
export function defaultResolveImageUrl(src: string): string | undefined {
  return /^https?:\/\//i.test(src) ? src : undefined
}

/**
 * Default cap on an image's displayed height in CSS pixels.
 */
const MAX_DISPLAY_HEIGHT = 500

/**
 * Write a persisted display size onto a resizable box.
 */
function applySize(box: ResizableBox, width: number | null, height: number | null): void {
  box.setSize(
    width == null ? undefined : Math.ceil(width),
    height == null ? undefined : Math.ceil(height),
  )
}

/**
 * Write the display size onto the resizable box. Persisted dimensions win;
 * missing ones derive from the image's natural size (capping the height at
 * MAX_DISPLAY_HEIGHT, never upscaling). Before the image has loaded, only the
 * persisted dimensions are seeded; the load listener fills in the rest.
 */
function applyImageDisplaySize(
  box: ResizableBox,
  image: HTMLImageElement,
  width: number | null,
  height: number | null,
): void {
  if (width != null && height != null) {
    applySize(box, width, height)
    return
  }
  const ratio = image.naturalWidth / image.naturalHeight
  if (!Number.isFinite(ratio) || ratio <= 0) {
    applySize(box, width, height)
    return
  }
  const displayHeight =
    width == null ? Math.min(image.naturalHeight, MAX_DISPLAY_HEIGHT) : width / ratio
  const displayWidth = width ?? displayHeight * ratio
  applySize(box, displayWidth, displayHeight)
}

function getSource(state: GardState, unit: AtomUnit): string {
  return state.doc.textContent({ from: unit.from, to: unit.to })
}

/**
 * Rewrite only the trailing magic comment of the image source of `unit`,
 * merging `patch` into the existing metadata and leaving the `![alt](url)`
 * source untouched. The inline-mark plugin re-derives the `width`/`height`
 * attributes from the new text.
 */
function rewriteMagicComment(view: Wordgard, unit: AtomUnit, patch: MagicComment): void {
  const current = getSource(view.state, unit)
  const base = stripMagicComment(current)
  const currentComment = current.slice(base.length)
  const nextComment = formatMagicComment({ ...parseMagicComment(currentComment), ...patch })
  if (nextComment === currentComment) return

  // Without a comment, replace the last character of the source too. A caret
  // after the image then stays after the new comment, and an undo that maps
  // over a saved snapshot still removes the comment.
  const offset = Math.min(base.length, current.length - 1)
  view.dispatch({
    changes: {
      from: unit.from + offset,
      to: unit.to,
      insert: textToLeaves(base.slice(offset) + nextComment),
    },
  })
}

/**
 * Persist a resized width and height into the trailing magic comment.
 */
function commitImageSize(view: Wordgard, element: Element, size: ResizeEndDetail): void {
  const unit = getAtomUnitForElement(view, element, 'mdImage')
  if (!unit) return
  const { from, to, mark } = unit
  const attrs = mark.attrs as object as MdImageAttrs

  if (attrs.syntax === 'wikiEmbed') {
    const current = getSource(view.state, unit)
    const target = attrs.wikiTarget || parseWikiEmbed(current).target
    if (!target) return
    const next = formatSizedWikiEmbed(target, size.width, size.height)
    if (next !== current) view.dispatch({ changes: { from, to, insert: textToLeaves(next) } })
    return
  }

  rewriteMagicComment(view, unit, {
    width: Math.round(size.width),
    height: Math.round(size.height),
  })
}

/**
 * Persist a resized width into the trailing magic comment. A card's height is
 * its content's, so any persisted height is dropped rather than carried over.
 */
function commitEmbedWidth(view: Wordgard, element: Element, width: number): void {
  const unit = getAtomUnitForElement(view, element, 'mdImage')
  if (!unit) return
  rewriteMagicComment(view, unit, { width: Math.round(width), height: undefined })
}

/**
 * Persist a resolved snapshot into the trailing magic comment. The transaction
 * stays out of history: `removeOrphanSnapshots` deletes the comment when an
 * undo removes its image.
 */
function commitSnapshot(
  view: Wordgard,
  element: Element,
  src: string,
  snapshot: PostEmbedSnapshot,
): void {
  const unit = getAtomUnitForElement(view, element, 'mdImage')
  if (!unit) return
  const attrs = unit.mark.attrs as object as MdImageAttrs
  if (attrs.src !== src) return

  const current = getSource(view.state, unit)
  const base = stripMagicComment(current)
  const currentComment = current.slice(base.length)
  const comment = formatMagicComment({ ...parseMagicComment(currentComment), snapshot })
  if (comment === currentComment) return

  const { selection } = view.state
  const isAtEnd = selection.anchor === unit.to || selection.head === unit.to
  view.dispatch({
    changes: { from: unit.from + base.length, to: unit.to, insert: textToLeaves(comment) },
    // Keep a caret or a selection edge after the image behind the new comment.
    selection:
      isAtEnd && selection instanceof GardSelection.Text
        ? (_context, changes) => {
            return GardSelection.range(
              changes.mapPos(selection.anchor, 1),
              changes.mapPos(selection.head, 1),
              selection.headSide,
            )
          }
        : undefined,
    annotations: Transaction.addToHistory.of(false),
  })
}

/**
 * Extend an undo or a redo that removes the source of an image: also remove the
 * snapshot that was saved behind it outside of the history. The next redo or
 * undo then brings both back.
 */
function removeOrphanSnapshots(transaction: Transaction): Transaction.Spec | null {
  if (!transaction.docChanged) return null
  if (!transaction.isUserEvent('undo') && !transaction.isUserEvent('redo')) return null
  const { startState, changes } = transaction
  const orphans = new Map<number, PositionRange>()
  changes.iterChangedRanges((fromA, toA) => {
    forEachChunk(startState, fromA, toA, (chunkFrom, _chunkTo, marks) => {
      const attrs = findMark(marks, 'mdImage')?.attrs as object as MdImageAttrs | undefined
      if (!attrs?.snapshot) return
      const unit = getAtomUnitAt(startState, chunkFrom, 'mdImage')
      if (!unit) return
      const from = unit.from + stripMagicComment(getSource(startState, unit)).length
      const isSourceRemoved = changes.mapPos(from, -1, 'before') == null
      if (isSourceRemoved) orphans.set(from, { from, to: unit.to })
    })
  })
  return orphans.size > 0 ? { changes: [...orphans.values()] } : null
}

/**
 * The inline preview for the image `src`, if any: a post-embed card, a
 * resizable `<img>`, or, while an asynchronous resolver is pending and the
 * size is persisted, an empty box of that size that the image later fills.
 * Without a preview, `dom` is a bare element.
 */
class ImagePreview implements AtomPreview<MdImageAttrs> {
  readonly dom: HTMLElement = document.createElement('span')
  readonly #view: Wordgard
  readonly #options: ImageOptions
  #attrs: MdImageAttrs
  #box: ResizableBox | undefined
  #image: HTMLImageElement | undefined
  #youtube: YouTubeVideoElement | undefined

  constructor(attrs: MdImageAttrs, view: Wordgard, options: ImageOptions) {
    this.#attrs = attrs
    this.#view = view
    this.#options = options
    this.dom.contentEditable = 'false'
    this.#mount()
  }

  update(next: MdImageAttrs): void {
    const previous = this.#attrs
    this.#attrs = next
    // A new snapshot (usually the card persisting its first fetch) updates the
    // card in place, so the wrapper and its menu button stay in the document.
    if (this.#youtube && next.snapshot !== previous.snapshot) {
      this.#youtube.data = getSavedYouTubeVideo(next.snapshot)
    }
    if (this.#image && next.alt !== previous.alt) {
      this.#image.alt = next.alt
    }
    if (this.#box && (next.width !== previous.width || next.height !== previous.height)) {
      if (this.#image) {
        applyImageDisplaySize(this.#box, this.#image, next.width, next.height)
      } else {
        applySize(this.#box, next.width, next.height)
      }
    }
  }

  disconnect(): void {
    this.#box?.cancelDrag()
  }

  #mount(): void {
    const { src, width, height } = this.#attrs
    const kind = matchEmbed(src)
    if (kind) {
      this.dom.dataset.postEmbed = kind
      this.#show(`${kind}-embed`, this.#buildPostEmbed(kind, src))
      return
    }

    const resolved = (this.#options.resolveImageUrl ?? defaultResolveImageUrl)(src)
    if (resolved instanceof Promise) {
      // Only a fully persisted size can reserve the box; a lone width cannot
      // tell the height before the image loads.
      if (width != null && height != null) this.#showImageBox()
      void this.#settle(resolved)
      return
    }
    if (resolved) this.#attachImage(this.#showImageBox(), resolved)
  }

  /**
   * Apply a resolver's asynchronous answer: fill the reserved box with the
   * image, show the image from scratch, or drop the box when there is nothing
   * to show.
   */
  async #settle(pending: Promise<string | undefined>): Promise<void> {
    let url: string | undefined
    try {
      url = await pending
    } catch {
      url = undefined
    }
    if (url) {
      this.#attachImage(this.#box ?? this.#showImageBox(), url)
    } else {
      this.#hide()
    }
  }

  #show(testId: string, content: HTMLElement): void {
    this.dom.className = `${IMAGE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`
    this.dom.dataset.testid = testId
    this.dom.replaceChildren(content, createEmbedMenuButton())
  }

  #hide(): void {
    this.disconnect()
    this.#box = undefined
    this.dom.removeAttribute('class')
    delete this.dom.dataset.testid
    this.dom.replaceChildren()
  }

  /**
   * Resolve X cards from their URL; YouTube cards may reuse a saved snapshot.
   */
  #buildPostEmbed(kind: EmbedKind, src: string): HTMLElement {
    if (kind === 'x-post') {
      registerXPost()
      const element = document.createElement('meowdown-embed-x')
      element.mediaUrlProtocols = this.#options.mediaUrlProtocols ?? null
      element.resolver = this.#options.resolveXPost ?? defaultResolveXPost
      element.url = src
      return element
    }
    if (kind === 'youtube-video') {
      registerYouTubeVideo()
      const element = document.createElement('meowdown-embed-youtube')
      element.playback = 'inline'
      element.data = getSavedYouTubeVideo(this.#attrs.snapshot)
      element.resolver = this.#persisting(
        kind,
        this.#options.resolveYouTubeVideo ?? defaultResolveYouTubeVideo,
      )
      element.url = src
      this.#youtube = element
      return this.#buildVideoBox(element)
    }
    throw new Error(`Unexpected embed kind ${kind satisfies never}`)
  }

  /**
   * Wrap a resolver so its first valid answer is persisted under `kind`.
   * post-embed only calls it while `data` is null, and logs a rejection
   * itself.
   */
  #persisting<T extends XPost | YouTubeVideo>(kind: EmbedKind, resolver: Resolver<T>): Resolver<T> {
    return (url) => {
      const result = resolver(url)
      void Promise.resolve(result).then((value) => {
        if (value == null) return
        const snapshot = parsePostEmbedSnapshot({ kind, data: value })
        if (snapshot) commitSnapshot(this.#view, this.dom, url, snapshot)
      }, noop)
      return result
    }
  }

  /**
   * A resizable video card. Only the dragged width is persisted, as
   * `<!-- {"width":N} -->`; the card keeps its content height.
   */
  #buildVideoBox(element: HTMLElement): HTMLElement {
    const box = new ResizableBox({
      className: EMBED_RESIZABLE_CLASS,
      testId: 'embed-resizable',
      onResizeEnd: ({ width }) => commitEmbedWidth(this.#view, this.dom, width),
    })
    applySize(box, this.#attrs.width, null)
    box.dom.prepend(element)
    this.#box = box
    return box.dom
  }

  /**
   * Show the sized box of an image without its `<img>`, for `#attachImage` to
   * fill. Releasing a drag of its handle writes the new width and height into
   * the markdown source as a `<!-- {"width":N,"height":M} -->` comment, which
   * the inline-mark plugin re-derives back into the mark's `width`/`height`
   * attributes.
   */
  #showImageBox(): ResizableBox {
    const box = new ResizableBox({
      className: IMAGE_RESIZABLE_CLASS,
      testId: 'image-resizable',
      onResizeEnd: (size) => commitImageSize(this.#view, this.dom, size),
    })
    // Show a placeholder background until the image paints, so a freshly dropped,
    // not-yet-loaded image still fills a visible box. Removed on load/error.
    box.dom.setAttribute('data-loading', '')
    // A persisted size is known up front, so seed both dimensions before the
    // image loads (or before there is an image at all). This gives the box its
    // final dimensions immediately, with no layout shift when the natural size
    // arrives.
    applySize(box, this.#attrs.width, this.#attrs.height)
    this.#box = box
    this.#show('image-preview', box.dom)
    return box
  }

  /**
   * Put the `<img>` for `url` into `box`, in front of its handle.
   */
  #attachImage(box: ResizableBox, url: string): void {
    const image = document.createElement('img')
    image.src = url
    image.alt = this.#attrs.alt
    image.draggable = false
    applyImageDisplaySize(box, image, this.#attrs.width, this.#attrs.height)
    image.addEventListener('load', () => {
      box.dom.removeAttribute('data-loading')
      const ratio = image.naturalWidth / image.naturalHeight
      if (!Number.isFinite(ratio) || ratio <= 0) return
      box.setAspectRatio(ratio)
      // Reread the attrs: an update() may have landed while the image was loading.
      applyImageDisplaySize(box, image, this.#attrs.width, this.#attrs.height)
    })
    image.addEventListener('error', () => {
      box.dom.removeAttribute('data-loading')
    })
    box.dom.prepend(image)
    this.#image = image
  }
}

/**
 * The browser handles these events in a card, so that its text can be selected,
 * copied, and dragged.
 */
const NATIVE_CARD_EVENTS = new Set(['mousedown', 'copy', 'dragstart'])

function isNativeCardEvent({ type, target }: Event): boolean {
  if (!NATIVE_CARD_EVENTS.has(type) || !(target instanceof Node)) return false
  const element = target instanceof Element ? target : target.parentElement
  return !!element?.closest('[data-post-embed]') && !element.closest(`.${EMBED_MENU_BUTTON_CLASS}`)
}

/**
 * Inline image/embed rendering for the `mdImage` mark. Images
 * render in place from their literal Markdown source. Drag a rendered image's
 * corner handle to write the size back into the source as a trailing comment,
 * `![alt](src)<!-- {"width":320,"height":240} -->`, which round-trips as
 * plain Markdown.
 */
export function defineImage(
  getOptions?: (state: GardState) => ImageOptions | undefined,
): GardState.Extension {
  const imageView = defineAtomView<MdImageAttrs>({
    name: 'mdImage',
    viewClass: `${IMAGE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`,
    contentClass: `${IMAGE_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`,
    contentAttributes: { ...NON_PROSE_ATTRS, 'data-testid': 'image-source' },
    render: (attrs, view) => new ImagePreview(attrs, view, getOptions?.(view.state) ?? {}),
    // A new src can change the preview shape.
    canUpdate: (previous, next) => previous.src === next.src,
    propagateEvent: (event) => !isNativeCardEvent(event),
  })
  return [imageView, Transaction.extender.of(removeOrphanSnapshots)]
}
