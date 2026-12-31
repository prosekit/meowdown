import { registerXPost, X_POST_MEDIA_CLICK, type XPostMediaClickEvent } from '@meowdown/embed/x'
import {
  registerYouTubeVideo,
  YOUTUBE_VIDEO_CLICK,
  type YouTubeVideoClickEvent,
} from '@meowdown/embed/youtube'
import { matchEmbed } from '@meowdown/markdown'
import { Leaf, Slice } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { history } from 'wordgard/history'
import { Transaction } from 'wordgard/state'

import {
  IMAGE_VIEW_PREVIEW_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  IMAGE_RESIZABLE_CLASS,
  EMBED_RESIZABLE_CLASS,
  IMAGE_RESIZE_HANDLE_CLASS,
  FILE_VIEW_PREVIEW_CLASS,
  FILE_VIEW_NAME_CLASS,
  FILE_VIEW_SIZE_CLASS,
} from '../class-names.ts'
import {
  formatMagicComment,
  parseMagicComment,
  stripMagicComment,
  type MagicComment,
} from '../extensions/magic-comment.ts'
import {
  defaultResolveXPost,
  defaultResolveYouTubeVideo,
  parsePostEmbedSnapshot,
  type XPostResolver,
  type YouTubeVideoResolver,
} from '../extensions/post-embed.ts'
import { formatSizedWikiEmbed } from '../extensions/wiki-embed.ts'
import { buildFileIcon, getFileKind } from '../utils/file-icon.ts'
import { formatFileSize } from '../utils/format-file-size.ts'

import { createEmbedMenuButton, findEmbed } from './embed.ts'
import type { InlineMark } from './inline-parser.ts'
import { getInlineRuns, type InlineOptions } from './inline-runs.ts'

export type ImageUrlResolver = (src: string) => string | undefined | Promise<string | undefined>
export interface FileInfo {
  size?: number | undefined
}
export type FileInfoResolver = (
  href: string,
) => FileInfo | undefined | Promise<FileInfo | undefined>
export interface FileViewOptions {
  resolveFileInfo?: FileInfoResolver | undefined
}
export interface ImageOptions {
  resolveImageUrl?: ImageUrlResolver | undefined
  resolveXPost?: XPostResolver | undefined
  mediaUrlProtocols?: string[] | undefined
  resolveYouTubeVideo?: YouTubeVideoResolver | undefined
}
export interface MediaOptions extends ImageOptions, FileViewOptions {
  onXPostMediaClick?: ((event: XPostMediaClickEvent) => void) | undefined
  onYouTubeVideoClick?: ((event: YouTubeVideoClickEvent) => void) | undefined
}

type ImageAttrs = Extract<InlineMark, { name: 'mdImage' }>['attrs']
const imageUpdates = new WeakMap<HTMLElement, (attrs: ImageAttrs) => void>()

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
  const { resolveFileInfo } = options
  if (resolveFileInfo)
    void Promise.resolve()
      .then(() => resolveFileInfo(attrs.href))
      .then((info) => {
        if (info?.size != null && Number.isFinite(info.size) && info.size >= 0)
          size.textContent = formatFileSize(info.size)
      })
      .catch((error) => console.error('[meowdown] resolveFileInfo failed:', error))
}

export function renderImage(
  element: HTMLElement,
  attrs: ImageAttrs,
  options: MediaOptions,
  editor: Wordgard,
) {
  const { src } = attrs
  element.dataset.src = src
  element.className = IMAGE_VIEW_PREVIEW_CLASS + ' ' + ATOM_VIEW_PREVIEW_CLASS
  function resolve() {
    if (!editor.contentDOM.contains(element)) return
    const hit = findEmbed(editor.state, editor.posAtDOM(element, 0), options)
    if (hit?.src === src) return hit
  }
  function save(patch: MagicComment) {
    const hit = resolve()
    if (!hit || editor.state.readOnly) return
    const { from, to } = hit
    const current = Slice.get(editor.state.doc, from, to).textContent()
    const base = stripMagicComment(current)
    const metadata = { ...parseMagicComment(current.slice(base.length)), ...patch }
    if (patch.width && !patch.height) delete metadata.height
    let text = base + formatMagicComment(metadata)
    if (attrs.wikiTarget) {
      if (!patch.width || !patch.height) return
      text = formatSizedWikiEmbed(attrs.wikiTarget, patch.width, patch.height)
    }
    if (text === current) return
    editor.dispatch({
      changes: patch.snapshot
        ? { from: from + base.length, to, insert: [Leaf.text(text.slice(base.length))] }
        : { from, to, insert: [Leaf.text(text)] },
      annotations: patch.snapshot ? Transaction.addToHistory.of(false) : history.isolate.of(true),
    })
  }
  const button = createEmbedMenuButton(resolve, editor)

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
    element.append(card, button)
    return
  }
  if (kind === 'youtube-video') {
    registerYouTubeVideo()
    const card = document.createElement('meowdown-embed-youtube')
    const snapshot = attrs.snapshot && parsePostEmbedSnapshot(attrs.snapshot)
    card.playback = 'inline'
    card.data = snapshot?.kind === kind ? snapshot.data : null
    const resolver = options.resolveYouTubeVideo ?? defaultResolveYouTubeVideo
    card.resolver = async (url) => {
      const data = await resolver(url)
      const saved = parsePostEmbedSnapshot({ kind, data })
      if (saved && url === src) save({ snapshot: saved })
      return data
    }
    if (options.onYouTubeVideoClick)
      card.addEventListener(YOUTUBE_VIDEO_CLICK, options.onYouTubeVideoClick)
    card.url = src

    const root = resizable(true, save, editor)
    root.prepend(card)
    function resize({ width }: ImageAttrs) {
      if (width) setSize(root, width, null)
      else {
        delete root.dataset.width
        root.style.width = '550px'
      }
    }
    resize(attrs)
    imageUpdates.set(element, resize)
    card.style.width = '100%'
    element.append(root, button)
    return
  }
  renderBitmap(element, attrs, options, editor, button, save)
}

function renderBitmap(
  element: HTMLElement,
  attrs: ImageAttrs,
  options: MediaOptions,
  editor: Wordgard,
  button: HTMLElement,
  save: (patch: MagicComment) => void,
) {
  const { src } = attrs
  let { width, height } = attrs
  element.addEventListener('mousedown', (event) => event.preventDefault())
  const root = resizable(false, save, editor)
  root.dataset.loading = ''
  setSize(root, width, height)
  const image = document.createElement('img')
  image.alt = attrs.alt
  image.title = attrs.title
  image.onload = () => {
    delete root.dataset.loading
    sizeImage()
  }
  function sizeImage() {
    if (width && height) return
    const ratio = image.naturalWidth / image.naturalHeight
    if (!Number.isFinite(ratio) || ratio <= 0) return
    const displayHeight = width ? width / ratio : Math.min(image.naturalHeight, 500)
    setSize(root, width ?? displayHeight * ratio, displayHeight)
  }
  imageUpdates.set(element, (next) => {
    if (image.alt !== next.alt) image.alt = next.alt
    if (image.title !== next.title) image.title = next.title
    if (width === next.width && height === next.height) return
    width = next.width
    height = next.height
    setSize(root, width, height)
    sizeImage()
  })
  image.onerror = () => {
    delete root.dataset.loading
  }
  function show(url: string | undefined) {
    if (!url) {
      element.replaceChildren()
      delete element.dataset.testid
      return
    }
    element.dataset.testid = 'image-preview'
    image.src = url
    root.prepend(image)
    if (!root.parentElement) element.append(root, button)
  }
  function failed(error: unknown) {
    reportError(error)
    show(undefined)
  }
  try {
    const url = (options.resolveImageUrl ?? defaultResolveImageUrl)(src)
    if (typeof url === 'string' || url === undefined) show(url)
    else {
      if (width && height) element.append(root, button)
      else delete element.dataset.testid
      void url.then(show, failed)
    }
  } catch (error) {
    failed(error)
  }
}

export function updateMedia(element: HTMLElement, editor: Wordgard, options: InlineOptions) {
  const from = editor.posAtDOM(element, 0)
  const { doc } = editor.state
  const block = doc.resolve(from).textblockParent
  if (!block) return
  const mark = getInlineRuns(block.node, options, doc).find(
    (run) => block.start + run.from === from && run.mark.name === element.dataset.mdPreview,
  )?.mark
  if (mark?.name === 'mdFile') {
    const name = element.querySelector('.' + FILE_VIEW_NAME_CLASS)
    if (name && name.textContent !== mark.attrs.name)
      name.textContent = element.title = mark.attrs.name
  } else if (mark?.name === 'mdImage') {
    imageUpdates.get(element)?.(mark.attrs)
  }
}

function setSize(root: HTMLElement, width: number | null, height: number | null) {
  if (width) {
    root.dataset.width = String(Math.ceil(width))
    root.style.width = root.dataset.width + 'px'
  }
  if (height) {
    root.dataset.height = String(Math.ceil(height))
    if (width) {
      root.style.aspectRatio = width + '/' + height
      root.dataset.aspectRatio = String(width / height)
    } else root.style.height = height + 'px'
  }
}

function resizable(video: boolean, save: (patch: MagicComment) => void, editor: Wordgard) {
  const root = document.createElement('span')
  root.className = video ? EMBED_RESIZABLE_CLASS : IMAGE_RESIZABLE_CLASS
  root.dataset.testid = video ? 'embed-resizable' : 'image-resizable'
  if (editor.state.readOnly) return root
  const handle = document.createElement('span')
  handle.className = IMAGE_RESIZE_HANDLE_CLASS
  handle.dataset.resizeHandle = ''
  handle.addEventListener('click', (event) => event.stopPropagation())
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || editor.state.readOnly) return
    event.preventDefault()
    event.stopPropagation()
    handle.setPointerCapture(event.pointerId)
    const rect = root.getBoundingClientRect()
    const max = editor.contentDOM.clientWidth
    const ratio = Number(root.dataset.aspectRatio) || rect.width / rect.height
    root.dataset.resizing = ''
    const controller = new AbortController()
    const { signal } = controller
    handle.addEventListener(
      'pointermove',
      (move) => {
        const width = Math.round(
          Math.max(42, Math.min(max, rect.width + move.clientX - event.clientX)),
        )
        setSize(root, width, video ? null : Math.round(width / ratio))
      },
      { signal },
    )
    handle.addEventListener(
      'lostpointercapture',
      () => {
        controller.abort()
        delete root.dataset.resizing
        const width = Number(root.dataset.width)
        if (width && width !== Math.round(rect.width))
          save(video ? { width } : { width, height: Number(root.dataset.height) })
      },
      { signal },
    )
  })
  root.append(handle)
  return root
}

export function defaultResolveImageUrl(src: string) {
  return /^https?:\/\//i.test(src) ? src : undefined
}

export function defineEmbedHistory(options: InlineOptions) {
  return Transaction.extender.of((transaction) => {
    if (!transaction.isUserEvent('undo') || transaction.annotation(Transaction.remote)) return null
    const { doc } = transaction.startState
    const changes: { from: number; to: number }[] = []
    transaction.changes.iterChangedRanges((from, to) => {
      const block = doc.resolve(to).textblockParent
      if (!block) return
      for (const run of getInlineRuns(block.node, options, doc)) {
        if (
          run.mark.name !== 'mdImage' ||
          !run.mark.attrs.snapshot ||
          block.start + run.from < from ||
          block.start + run.to <= to
        )
          continue
        const source = block.node.textContent().slice(run.from, run.to)
        if (block.start + run.from + stripMagicComment(source).length === to)
          changes.push({ from: to, to: block.start + run.to })
      }
    })
    return changes.length > 0 ? { changes } : null
  })
}
