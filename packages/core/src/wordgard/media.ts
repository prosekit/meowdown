import { registerXPost, X_POST_MEDIA_CLICK, type XPostMediaClickEvent } from '@meowdown/embed/x'
import {
  registerYouTubeVideo,
  YOUTUBE_VIDEO_CLICK,
  type YouTubeVideoClickEvent,
} from '@meowdown/embed/youtube'
import { matchEmbed } from '@meowdown/markdown'

import {
  FILE_VIEW_PREVIEW_CLASS,
  FILE_VIEW_NAME_CLASS,
  FILE_VIEW_SIZE_CLASS,
} from '../class-names.ts'
import type { FileViewOptions } from '../extensions/file-view.ts'
import type { ImageOptions } from '../extensions/image.ts'
import {
  defaultResolveXPost,
  defaultResolveYouTubeVideo,
  parsePostEmbedSnapshot,
} from '../extensions/post-embed.ts'
import { buildFileIcon, getFileKind } from '../utils/file-icon.ts'
import { formatFileSize } from '../utils/format-file-size.ts'

import type { InlineMark } from './inline-parser.ts'

export interface MediaOptions extends ImageOptions, FileViewOptions {
  onXPostMediaClick?: ((event: XPostMediaClickEvent) => void) | undefined
  onYouTubeVideoClick?: ((event: YouTubeVideoClickEvent) => void) | undefined
}

export function renderFile(
  element: HTMLElement,
  attrs: Extract<InlineMark, { name: 'mdFile' }>['attrs'],
  options: MediaOptions,
) {
  element.dataset.href = attrs.href
  element.dataset.testid = 'file-pill'
  element.dataset.fileKind = getFileKind(attrs.href)
  element.className = FILE_VIEW_PREVIEW_CLASS
  element.title = attrs.name
  const name = document.createElement('span')
  name.className = FILE_VIEW_NAME_CLASS
  name.textContent = attrs.name
  const size = document.createElement('span')
  size.className = FILE_VIEW_SIZE_CLASS
  size.dataset.testid = 'file-pill-size'
  element.append(buildFileIcon(), name, size)
  if (options.resolveFileInfo)
    void Promise.resolve()
      .then(() => options.resolveFileInfo?.(attrs.href))
      .then((info) => {
        if (info?.size != null && Number.isFinite(info.size) && info.size >= 0)
          size.textContent = formatFileSize(info.size)
      })
      .catch((error) => console.error('[meowdown] resolveFileInfo failed:', error))
}

export function renderImage(
  element: HTMLElement,
  attrs: Extract<InlineMark, { name: 'mdImage' }>['attrs'],
  options: MediaOptions,
) {
  const { src, width } = attrs
  const kind = matchEmbed(src)
  element.dataset.testid = kind ? kind + '-embed' : 'image-preview'
  if (kind) element.dataset.postEmbed = kind
  if (kind === 'x-post') {
    registerXPost()
    const card = document.createElement('meowdown-embed-x')
    card.mediaUrlProtocols = options.mediaUrlProtocols ?? null
    card.resolver = options.resolveXPost ?? defaultResolveXPost
    if (options.onXPostMediaClick)
      card.addEventListener(X_POST_MEDIA_CLICK, options.onXPostMediaClick)
    card.url = src
    element.append(card)
    return
  }
  if (kind === 'youtube-video') {
    registerYouTubeVideo()
    const card = document.createElement('meowdown-embed-youtube')
    const snapshot = attrs.snapshot && parsePostEmbedSnapshot(attrs.snapshot)
    card.playback = 'inline'
    card.data = snapshot?.kind === kind ? snapshot.data : null
    card.resolver = options.resolveYouTubeVideo ?? defaultResolveYouTubeVideo
    if (options.onYouTubeVideoClick)
      card.addEventListener(YOUTUBE_VIDEO_CLICK, options.onYouTubeVideoClick)
    card.url = src
    card.style.width = (width ?? 550) + 'px'
    card.style.maxWidth = '100%'
    element.append(card)
    return
  }
  renderBitmap(element, attrs, options)
}

function renderBitmap(
  element: HTMLElement,
  attrs: Extract<InlineMark, { name: 'mdImage' }>['attrs'],
  options: MediaOptions,
) {
  const { src, width, height } = attrs
  const image = document.createElement('img')
  image.alt = attrs.alt
  image.title = attrs.title
  image.style.maxWidth = '100%'
  if (width) image.width = width
  if (height) image.height = height
  if (!height) image.style.maxHeight = '500px'
  function show(url: string | undefined) {
    if (!url) {
      element.replaceChildren()
      return
    }
    image.src = url
    element.replaceChildren(image)
  }
  if (!options.resolveImageUrl) {
    show(/^https?:\/\//i.test(src) ? src : undefined)
    return
  }
  if (width && height) element.append(image)
  void Promise.resolve()
    .then(() => options.resolveImageUrl?.(src))
    .then(show, () => show(undefined))
}
