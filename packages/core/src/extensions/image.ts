import { registerXPost, type Resolver } from '@meowdown/embed/x'
import { registerYouTubeVideo, type YouTubeVideoElement } from '@meowdown/embed/youtube'
import { matchEmbed } from '@meowdown/markdown'
import { noop } from '@ocavue/utils'
import type { YouTubeVideo } from '@post-embed/types'
import { Node, type Mark, type Plot } from 'wordgard/doc'
import { Decoration, Widget, type Wordgard } from 'wordgard/editor'
import { GardState, Transaction } from 'wordgard/state'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  EMBED_MENU_BUTTON_CLASS,
  EMBED_RESIZABLE_CLASS,
  getIconClass,
  ICON_BUTTON_CLASS,
  ICON_CLASS,
  IMAGE_RESIZABLE_CLASS,
  IMAGE_RESIZE_HANDLE_CLASS,
  IMAGE_VIEW_CLASS,
  IMAGE_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import { isApple } from '../editor.ts'
import {
  isTextLeaf,
  MdImage,
  MdPack,
  textToInlineLeaves,
  type MdImageAttrs,
} from '../schema/index.ts'
import { guardWidgetSpec } from '../utils/guard-mark-view.ts'
import { guardDecorations } from '../utils/guard-plugin.ts'

import { updateEditorConfigEffect } from './editor-config-getter.ts'
import {
  formatMagicComment,
  parseMagicComment,
  stripMagicComment,
  type MagicComment,
} from './magic-comment.ts'
import { getMarkRangeAt } from './mark-range.ts'
import {
  defaultResolveXPost,
  defaultResolveYouTubeVideo,
  parsePostEmbedSnapshot,
  type PostEmbedSnapshot,
  type XPostResolver,
  type YouTubeVideoResolver,
} from './post-embed.ts'
import { formatSizedWikiEmbed, parseWikiEmbed } from './wiki-embed.ts'

const MAX_DISPLAY_HEIGHT = 500
const MIN_RESIZE_WIDTH = 48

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

function getSavedYouTubeVideo(snapshot: object | null): YouTubeVideo | null {
  const saved = snapshot == null ? undefined : parsePostEmbedSnapshot(snapshot)
  return saved?.kind === 'youtube-video' ? saved.data : null
}

export type ImageUrlResolver = (src: string) => string | undefined | Promise<string | undefined>

export interface ImageOptions {
  resolveImageUrl?: ImageUrlResolver | undefined
  resolveXPost?: XPostResolver | undefined
  mediaUrlProtocols?: string[] | undefined
  resolveYouTubeVideo?: YouTubeVideoResolver | undefined
}

export function defaultResolveImageUrl(src: string): string | undefined {
  return /^https?:\/\//i.test(src) ? src : undefined
}

function applySize(root: HTMLElement, width: number | null, height: number | null): void {
  if (width != null) {
    const w = Math.ceil(width)
    root.setAttribute('data-width', String(w))
    root.style.width = `${w}px`
  }
  if (height != null) {
    const h = Math.ceil(height)
    root.setAttribute('data-height', String(h))
    root.style.height = `${h}px`
  }
}

function applyImageDisplaySize(
  root: HTMLElement,
  image: HTMLImageElement,
  width: number | null,
  height: number | null,
): void {
  if (width != null && height != null) {
    applySize(root, width, height)
    return
  }
  const ratio = image.naturalWidth / image.naturalHeight
  if (!Number.isFinite(ratio) || ratio <= 0) {
    applySize(root, width, height)
    return
  }
  const displayHeight =
    width == null ? Math.min(image.naturalHeight, MAX_DISPLAY_HEIGHT) : width / ratio
  const displayWidth = width ?? displayHeight * ratio
  applySize(root, displayWidth, displayHeight)
}

function rewriteMagicComment(
  wg: Wordgard,
  range: { from: number; to: number },
  patch: MagicComment,
  addToHistory: boolean,
): void {
  const current = wg.state.doc.textContent({ from: range.from, to: range.to })
  const base = stripMagicComment(current)
  const commentFrom = range.from + base.length
  const currentComment = current.slice(base.length)

  const nextComment = formatMagicComment({
    ...parseMagicComment(currentComment),
    ...patch,
  })
  if (nextComment === currentComment) return

  wg.dispatch({
    changes: { from: commentFrom, to: range.to, insert: textToInlineLeaves(nextComment) },
    annotations: addToHistory ? undefined : Transaction.addToHistory.of(false),
  })
}

function commitImageSize(
  wg: Wordgard,
  sourceFrom: number,
  rawWidth: number,
  rawHeight: number,
): void {
  const range = getMarkRangeAt(wg.state, sourceFrom, 'mdImage')
  if (!range) return
  const attrs = range.mark.value as MdImageAttrs

  if (attrs.syntax === 'wikiEmbed') {
    const current = wg.state.doc.textContent({ from: range.from, to: range.to })
    const target = attrs.wikiTarget || parseWikiEmbed(current).target
    if (!target) return
    const next = formatSizedWikiEmbed(target, rawWidth, rawHeight)
    if (next !== current) {
      wg.dispatch({ changes: { from: range.from, to: range.to, insert: textToInlineLeaves(next) } })
    }
    return
  }

  rewriteMagicComment(
    wg,
    range,
    { width: Math.round(rawWidth), height: Math.round(rawHeight) },
    true,
  )
}

function commitEmbedWidth(wg: Wordgard, sourceFrom: number, rawWidth: number): void {
  const range = getMarkRangeAt(wg.state, sourceFrom, 'mdImage')
  if (!range) return
  rewriteMagicComment(wg, range, { width: Math.round(rawWidth), height: undefined }, true)
}

function commitSnapshot(
  wg: Wordgard,
  sourceFrom: number,
  src: string,
  snapshot: PostEmbedSnapshot,
): void {
  if (!wg.dom.isConnected) return
  const range = getMarkRangeAt(wg.state, sourceFrom, 'mdImage')
  if (!range) return
  const attrs = range.mark.value as MdImageAttrs
  if (attrs.src !== src) return

  const current = wg.state.doc.textContent({ from: range.from, to: range.to })
  const base = stripMagicComment(current)
  const comment = formatMagicComment({ ...parseMagicComment(current.slice(base.length)), snapshot })
  if (base + comment === current) return

  wg.dispatch({
    changes: { from: range.from, to: range.to, insert: textToInlineLeaves(base + comment) },
    annotations: Transaction.addToHistory.of(false),
  })
}

function attachResizeHandle(
  root: HTMLElement,
  keepAspectRatio: boolean,
  onResizeEnd: (width: number, height: number) => void,
): HTMLElement {
  const handle = document.createElement('div')
  handle.className = IMAGE_RESIZE_HANDLE_CLASS
  handle.setAttribute('position', 'bottom-right')
  handle.addEventListener('click', (event) => event.stopPropagation())

  handle.addEventListener('pointerdown', (downEvent) => {
    downEvent.preventDefault()
    downEvent.stopPropagation()

    const rect = root.getBoundingClientRect()
    const startX = downEvent.clientX
    const startWidth = rect.width || Number(root.getAttribute('data-width')) || 100
    const startHeight = rect.height || Number(root.getAttribute('data-height')) || 100
    const ratioAttr = Number(root.getAttribute('data-aspect-ratio'))
    const ratio =
      Number.isFinite(ratioAttr) && ratioAttr > 0
        ? ratioAttr
        : startHeight > 0
          ? startWidth / startHeight
          : 1

    let nextWidth = startWidth
    let nextHeight = startHeight
    root.setAttribute('data-resizing', '')

    const ownerDoc = root.ownerDocument
    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX
      nextWidth = Math.max(MIN_RESIZE_WIDTH, Math.round(startWidth + dx))
      nextHeight = keepAspectRatio ? Math.max(1, Math.round(nextWidth / ratio)) : startHeight
      applySize(root, nextWidth, keepAspectRatio ? nextHeight : null)
    }

    const onUp = () => {
      ownerDoc.removeEventListener('pointermove', onMove)
      ownerDoc.removeEventListener('pointerup', onUp)
      ownerDoc.removeEventListener('pointercancel', onUp)
      root.removeAttribute('data-resizing')
      onResizeEnd(nextWidth, nextHeight)
    }

    ownerDoc.addEventListener('pointermove', onMove)
    ownerDoc.addEventListener('pointerup', onUp)
    ownerDoc.addEventListener('pointercancel', onUp)
  })

  root.appendChild(handle)
  return handle
}

interface ImageWidgetParam {
  from: number
  to: number
  attrs: MdImageAttrs
  options: ImageOptions
}

function sameImageAttrs(a: MdImageAttrs, b: MdImageAttrs): boolean {
  return (
    a.src === b.src &&
    a.alt === b.alt &&
    a.title === b.title &&
    a.width === b.width &&
    a.height === b.height &&
    a.snapshot === b.snapshot &&
    a.syntax === b.syntax &&
    a.wikiTarget === b.wikiTarget
  )
}

function buildResizableImage(
  wg: Wordgard,
  param: ImageWidgetParam,
  url: string | null,
): { root: HTMLElement; attach: (resolvedUrl: string) => void } {
  const { attrs, from } = param
  const root = document.createElement('div')
  root.className = IMAGE_RESIZABLE_CLASS
  root.dataset.testid = 'image-resizable'
  root.setAttribute('data-loading', '')
  applySize(root, attrs.width, attrs.height)

  attachResizeHandle(root, true, (nextWidth, nextHeight) => {
    commitImageSize(wg, from, nextWidth, nextHeight)
  })

  const attach = (resolvedUrl: string) => {
    const image = document.createElement('img')
    image.src = resolvedUrl
    image.alt = attrs.alt
    image.draggable = false
    applyImageDisplaySize(root, image, attrs.width, attrs.height)
    image.addEventListener('load', () => {
      root.removeAttribute('data-loading')
      const ratio = image.naturalWidth / image.naturalHeight
      if (!Number.isFinite(ratio) || ratio <= 0) return
      root.setAttribute('data-aspect-ratio', String(ratio))
      applyImageDisplaySize(root, image, attrs.width, attrs.height)
    })
    image.addEventListener('error', () => {
      root.removeAttribute('data-loading')
    })
    root.prepend(image)
  }

  if (url != null) attach(url)
  return { root, attach }
}

function buildResizableVideo(
  wg: Wordgard,
  param: ImageWidgetParam,
  element: HTMLElement,
): HTMLElement {
  const root = document.createElement('div')
  root.className = EMBED_RESIZABLE_CLASS
  root.dataset.testid = 'embed-resizable'
  applySize(root, param.attrs.width, null)
  root.appendChild(element)

  attachResizeHandle(root, false, (nextWidth) => {
    commitEmbedWidth(wg, param.from, nextWidth)
  })

  return root
}

const ImageWidget = Widget.define<ImageWidgetParam>(
  guardWidgetSpec({
    eq: (a, b) =>
      a.from === b.from &&
      a.to === b.to &&
      sameImageAttrs(a.attrs, b.attrs) &&
      a.options.resolveImageUrl === b.options.resolveImageUrl &&
      a.options.resolveXPost === b.options.resolveXPost &&
      a.options.resolveYouTubeVideo === b.options.resolveYouTubeVideo &&
      a.options.mediaUrlProtocols === b.options.mediaUrlProtocols,
    render: (param, wg) => {
      const { attrs, options, from, to } = param
      const { src } = attrs

      const wrapper = document.createElement('span')
      wrapper.className = `${IMAGE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS} ${IMAGE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`
      wrapper.contentEditable = 'false'
      wrapper.style.userSelect = 'none'
      wrapper.style.webkitUserSelect = 'none'
      wrapper.dataset.sourceFrom = String(from)
      wrapper.dataset.sourceTo = String(to)

      const kind = matchEmbed(src)
      if (kind) {
        wrapper.dataset.testid = `${kind}-embed`
        wrapper.dataset.postEmbed = kind

        if (kind === 'x-post') {
          registerXPost()
          const element = document.createElement('meowdown-embed-x')
          element.mediaUrlProtocols = options.mediaUrlProtocols ?? null
          element.resolver = options.resolveXPost ?? defaultResolveXPost
          element.url = src
          wrapper.appendChild(element)
        } else if (kind === 'youtube-video') {
          registerYouTubeVideo()
          const element = document.createElement('meowdown-embed-youtube') as YouTubeVideoElement
          element.playback = 'inline'
          element.data = getSavedYouTubeVideo(attrs.snapshot)
          const baseResolver = options.resolveYouTubeVideo ?? defaultResolveYouTubeVideo
          const persistingResolver: Resolver<YouTubeVideo> = (url) => {
            const result = baseResolver(url)
            void Promise.resolve(result).then((value) => {
              if (!wrapper.isConnected || value == null) return
              const snapshot = parsePostEmbedSnapshot({ kind, data: value })
              if (snapshot) commitSnapshot(wg, from, url, snapshot)
            }, noop)
            return result
          }
          element.resolver = persistingResolver
          element.url = src
          wrapper.appendChild(buildResizableVideo(wg, param, element))
        }

        wrapper.appendChild(createEmbedMenuButton())
        return wrapper
      }

      const resolved = (options.resolveImageUrl ?? defaultResolveImageUrl)(src)
      if (resolved instanceof Promise) {
        wrapper.dataset.testid = 'image-preview'
        const hasSize = attrs.width != null && attrs.height != null
        const placeholder = hasSize ? buildResizableImage(wg, param, null) : undefined
        if (placeholder) {
          wrapper.appendChild(placeholder.root)
          wrapper.appendChild(createEmbedMenuButton())
        } else {
          wrapper.hidden = true
        }
        void resolved.then(
          (url) => {
            if (!wrapper.isConnected) return
            if (!url) {
              placeholder?.root.remove()
              wrapper.hidden = true
              return
            }
            wrapper.hidden = false
            if (placeholder) {
              placeholder.attach(url)
            } else {
              const built = buildResizableImage(wg, param, url)
              wrapper.appendChild(built.root)
              wrapper.appendChild(createEmbedMenuButton())
            }
          },
          () => {
            if (!wrapper.isConnected) return
            placeholder?.root.remove()
            wrapper.hidden = true
          },
        )
        return wrapper
      }

      if (resolved) {
        wrapper.dataset.testid = 'image-preview'
        const built = buildResizableImage(wg, param, resolved)
        wrapper.appendChild(built.root)
        wrapper.appendChild(createEmbedMenuButton())
      } else {
        wrapper.hidden = true
      }

      return wrapper
    },
  }),
)

function buildImageDecorations(doc: Plot.Doc, options: ImageOptions): Decoration.Point.Set {
  const points: Array<[Decoration.Point, number]> = []

  doc.iterate(0, doc.length, (node, pos) => {
    if (!node.isPlot || !node.isTextblock) return
    if (node.type.hasRole(Node.Role.Code)) return false

    let offset = pos + 1
    let runFrom = -1
    let runTo = -1
    let runMark: Mark<MdImageAttrs> | null = null
    let runPack: Mark | null = null

    const flush = () => {
      if (runMark != null && runFrom >= 0 && runTo > runFrom) {
        const widget = ImageWidget.of({
          from: runFrom,
          to: runTo,
          attrs: runMark.value,
          options,
        })
        points.push([Decoration.Point.widget(widget, { side: 1 }), runTo])
      }
      runFrom = -1
      runTo = -1
      runMark = null
      runPack = null
    }

    for (const child of node.content) {
      const len = child.length
      if (isTextLeaf(child)) {
        const mark = MdImage.isInSet(child.marks)
        const pack = MdPack.isInSet(child.marks)
        if (mark != null) {
          const sameUnit =
            runMark != null &&
            ((pack != null && runPack != null && pack.eq(runPack)) ||
              (pack == null && runPack == null && mark.eq(runMark)))
          if (sameUnit) {
            runTo = offset + len
          } else {
            flush()
            runFrom = offset
            runTo = offset + len
            runMark = mark
            runPack = pack
          }
        } else {
          flush()
        }
      } else {
        flush()
      }
      offset += len
    }
    flush()
    return false
  })

  return points.length === 0 ? Decoration.Point.none : Decoration.Point.set(points)
}

export function defineImage(
  getOptions?: (state: GardState) => ImageOptions | undefined,
): GardState.Extension {
  const field = GardState.Field.define<Decoration.Point.Set>({
    name: 'meowdown-image-decorations',
    create: (state) => buildImageDecorations(state.doc, getOptions?.(state) ?? {}),
    update: (value, tr) => {
      const configChanged = tr.effects.some((effect) => effect.is(updateEditorConfigEffect))
      if (!tr.docChanged && !configChanged) return value
      return buildImageDecorations(tr.newDoc, getOptions?.(tr.state) ?? {})
    },
  })

  return [
    field,
    Decoration.Point.source.of(
      guardDecorations(
        (state) => state.field(field, false) ?? Decoration.Point.none,
        Decoration.Point.none,
      ),
    ),
  ]
}
