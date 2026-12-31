import {
  Cell,
  collectReferenceDefinitions,
  defaultResolveImageUrl,
  defaultResolveXPost,
  defaultResolveYouTubeVideo,
  formatFileSize,
  getCodeTokens,
  getFileKind,
  getMarkBuilders,
  getMeowdownSchema,
  getPlotText,
  getTableCellAlign,
  HeaderCell,
  inlineTextToMarkChunksWithContext,
  isModEvent,
  isReferenceDefinitionNode,
  markdownToDoc,
  MdCode,
  MdDel,
  MdEm,
  MdFile,
  MdHighlight,
  MdImage,
  MdLinkText,
  MdLinkTitle,
  MdLinkUri,
  MdMark,
  MdMath,
  MdPack,
  MdStrong,
  MdTag,
  MdWikilink,
  MeowdownBlockquote,
  MeowdownCodeBlock,
  MeowdownFrontmatter,
  MeowdownHeading,
  MeowdownHorizontalRule,
  MeowdownHTMLComment,
  MeowdownList,
  MeowdownParagraph,
  paragraphMarkdownToDoc,
  parsePostEmbedSnapshot,
  Table,
  TableRow,
  textToInlineLeaves,
  type CodeBlockAttrs,
  type CodeToken,
  type FileClickHandler,
  type FileInfoResolver,
  type FileLinkResolver,
  type ImageClickHandler,
  type ImageUrlResolver,
  type LinkClickHandler,
  type ListMarker,
  type MarkChunk,
  type MarkMode,
  type MdFileAttrs,
  type MdImageAttrs,
  type MdLinkTextAttrs,
  type MdMathAttrs,
  type MdWikilinkAttrs,
  type MeowdownHeadingAttrs,
  type MeowdownListAttrs,
  type ReferenceDefinitions,
  type WikiEmbedResolver,
  type WikilinkClickHandler,
  type WikilinkResolver,
  type XPostMediaClickHandler,
  type XPostResolver,
  type YouTubeVideoClickHandler,
  type YouTubeVideoResolver,
} from '@meowdown/core'
import { registerXPost, X_POST_MEDIA_CLICK } from '@meowdown/embed/x'
import { registerYouTubeVideo, YOUTUBE_VIDEO_CLICK } from '@meowdown/embed/youtube'
import { matchEmbed, type EmbedKind } from '@meowdown/markdown'
import { clsx } from 'clsx/lite'
import {
  createElement,
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Mark, type Node as WgNode, type Plot } from 'wordgard/doc'

import {
  ATOM_VIEW_CLASS,
  ATOM_VIEW_CONTENT_CLASS,
  ATOM_VIEW_PREVIEW_CLASS,
  CONTENT_CLASS,
  FILE_VIEW_CLASS,
  FILE_VIEW_CONTENT_CLASS,
  FILE_VIEW_ICON_CLASS,
  FILE_VIEW_NAME_CLASS,
  FILE_VIEW_PREVIEW_CLASS,
  FILE_VIEW_SIZE_CLASS,
  IMAGE_RESIZABLE_CLASS,
  IMAGE_VIEW_CLASS,
  IMAGE_VIEW_CONTENT_CLASS,
  IMAGE_VIEW_PREVIEW_CLASS,
  LINK_TEXT_MARK_CLASS,
  LINK_TITLE_MARK_CLASS,
  LINK_URI_MARK_CLASS,
  MATH_VIEW_CLASS,
  MATH_VIEW_CONTENT_CLASS,
  MATH_VIEW_PREVIEW_CLASS,
  PACK_MARK_CLASS,
  SYNTAX_MARK_CLASS,
  TAG_MARK_CLASS,
  WIKILINK_VIEW_CLASS,
  WIKILINK_VIEW_CONTENT_CLASS,
  WIKILINK_VIEW_LABEL_CLASS,
  WIKILINK_VIEW_PREVIEW_CLASS,
} from '../class-names.ts'
import { useKaTeX } from '../hooks/use-katex.ts'
import { useMaybePromise } from '../hooks/use-maybe-promise.ts'
import { usePele } from '../hooks/use-pele.ts'
import { NON_PROSE_PROPS } from '../utils/non-prose-props.ts'

import styles from './code-block-view.module.css'
import { registerViewCopy, type ViewCopyTarget } from './markdown-view-clipboard.ts'
import { MathRender } from './math-render.tsx'
import { MermaidRender } from './mermaid-render.tsx'

export interface TaskClickPayload {
  index: number
  checked: boolean
  marker: ListMarker
  text: string
  event: globalThis.MouseEvent
}

export type TaskClickHandler = (payload: TaskClickPayload) => void

export interface MarkdownViewProps {
  markdown: string
  singleParagraph?: boolean | undefined
  referenceDefinitions?: ReferenceDefinitions | undefined
  markMode?: MarkMode | undefined
  frontmatter?: boolean | undefined
  interactive?: boolean | undefined
  expandCollapsed?: boolean | undefined
  resolveImageUrl?: ImageUrlResolver | undefined
  resolveFileLink?: FileLinkResolver | undefined
  resolveWikiEmbed?: WikiEmbedResolver | undefined
  resolveWikilink?: WikilinkResolver | undefined
  resolveFileInfo?: FileInfoResolver | undefined
  resolveXPost?: XPostResolver | undefined
  mediaUrlProtocols?: string[] | undefined
  resolveYouTubeVideo?: YouTubeVideoResolver | undefined
  onWikilinkClick?: WikilinkClickHandler | undefined
  onLinkClick?: LinkClickHandler | undefined
  onImageClick?: ImageClickHandler | undefined
  onXPostMediaClick?: XPostMediaClickHandler | undefined
  onYouTubeVideoClick?: YouTubeVideoClickHandler | undefined
  onFileClick?: FileClickHandler | undefined
  onTaskClick?: TaskClickHandler | undefined
  className?: string | undefined
}

interface BlockContext {
  singleParagraph: boolean
  interactive: boolean
  expandCollapsed: boolean
  resolveImageUrl?: ImageUrlResolver
  resolveFileLink?: FileLinkResolver
  resolveWikiEmbed?: WikiEmbedResolver
  resolveWikilink?: WikilinkResolver
  resolveFileInfo?: FileInfoResolver
  resolveXPost?: XPostResolver
  mediaUrlProtocols?: string[]
  resolveYouTubeVideo?: YouTubeVideoResolver
  onWikilinkClick?: WikilinkClickHandler
  onLinkClick?: LinkClickHandler
  onImageClick?: ImageClickHandler
  onFileClick?: FileClickHandler
  onTaskClick?: TaskClickHandler
}

interface RenderContext extends BlockContext {
  referenceDefinitions: ReferenceDefinitions
  taskCounter: { value: number }
  keyCounter: { value: number }
}

function WikilinkChip(props: {
  target: string
  display: string
  onWikilinkClick?: WikilinkClickHandler
  children: ReactNode
}): ReactElement {
  const { target, display, onWikilinkClick, children } = props
  const handleClick = onWikilinkClick
    ? (event: MouseEvent) => {
        return onWikilinkClick({
          target,
          event: event.nativeEvent,
          mod: isModEvent(event),
        })
      }
    : undefined
  return (
    <span className={`${WIKILINK_VIEW_CLASS} ${ATOM_VIEW_CLASS}`}>
      <span
        className={`${WIKILINK_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`}
        data-testid="wikilink"
        contentEditable={false}
        onClick={handleClick}
      >
        <span className={WIKILINK_VIEW_LABEL_CLASS} contentEditable={false}>
          {display || target}
        </span>
      </span>
      <span className={`${WIKILINK_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`}>
        {children}
      </span>
    </span>
  )
}

function PostEmbed(props: {
  kind: EmbedKind
  src: string
  width: number | null
  snapshot: object | null
  resolveXPost?: XPostResolver
  mediaUrlProtocols?: string[]
  resolveYouTubeVideo: YouTubeVideoResolver
}): ReactElement {
  const { kind, src, width, snapshot, resolveXPost, mediaUrlProtocols, resolveYouTubeVideo } = props
  registerXPost()
  registerYouTubeVideo()
  const saved = snapshot == null ? undefined : parsePostEmbedSnapshot(snapshot)
  return (
    <span
      className={`${IMAGE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`}
      contentEditable={false}
      data-testid={`${kind}-embed`}
      data-post-embed={kind}
    >
      {kind === 'x-post'
        ? createElement('meowdown-embed-x', {
            data: null,
            url: src,
            resolver: resolveXPost ?? defaultResolveXPost,
            mediaUrlProtocols: mediaUrlProtocols ?? null,
          })
        : createElement('meowdown-embed-youtube', {
            data: saved?.kind === 'youtube-video' ? saved.data : null,
            url: src,
            resolver: resolveYouTubeVideo,
            playback: 'inline',
            style: width == null ? undefined : { width, maxWidth: 'none' },
          })}
    </span>
  )
}

function ImagePreview(props: {
  src: string
  alt: string
  width: number | null
  height: number | null
  snapshot: object | null
  resolveImageUrl?: ImageUrlResolver
  resolveXPost?: XPostResolver
  mediaUrlProtocols?: string[]
  resolveYouTubeVideo?: YouTubeVideoResolver
  onImageClick?: ImageClickHandler
  interactive: boolean
}): ReactElement | null {
  const {
    src,
    alt,
    width,
    height,
    snapshot,
    resolveImageUrl,
    resolveXPost,
    mediaUrlProtocols,
    resolveYouTubeVideo,
    onImageClick,
    interactive,
  } = props
  const kind = matchEmbed(src)
  const resolved = useMemo(
    () => (kind ? undefined : (resolveImageUrl ?? defaultResolveImageUrl)(src)),
    [kind, resolveImageUrl, src],
  )
  const url = useMaybePromise(resolved)
  if (kind) {
    if (!interactive) return null
    return (
      <PostEmbed
        key={src}
        kind={kind}
        src={src}
        width={width}
        snapshot={snapshot}
        resolveXPost={resolveXPost}
        mediaUrlProtocols={mediaUrlProtocols}
        resolveYouTubeVideo={resolveYouTubeVideo ?? defaultResolveYouTubeVideo}
      />
    )
  }
  if (!url) {
    if (resolved instanceof Promise && width != null && height != null) {
      return (
        <span
          className={`${IMAGE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`}
          data-testid="image-preview"
          contentEditable={false}
        >
          <span
            className={IMAGE_RESIZABLE_CLASS}
            data-testid="image-resizable"
            data-loading=""
            style={{ width: `${width}px`, height: `${height}px` }}
          />
        </span>
      )
    }
    return null
  }
  const handleClick = onImageClick
    ? (event: MouseEvent<HTMLImageElement>) => {
        return onImageClick({
          src,
          alt,
          event: event.nativeEvent,
          element: event.currentTarget,
          mod: isModEvent(event),
        })
      }
    : undefined
  return (
    <span
      className={`${IMAGE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`}
      data-testid="image-preview"
      contentEditable={false}
    >
      <img
        src={url}
        alt={alt}
        draggable={false}
        onClick={handleClick}
        style={width == null ? undefined : { width: `${width}px` }}
      />
    </span>
  )
}

function ImageView(props: {
  src: string
  alt: string
  width: number | null
  height: number | null
  snapshot: object | null
  context: RenderContext
  children: ReactNode
}): ReactElement {
  const { src, alt, width, height, snapshot, context, children } = props
  return (
    <span className={`${IMAGE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`}>
      <ImagePreview
        src={src}
        alt={alt}
        width={width}
        height={height}
        snapshot={snapshot}
        resolveImageUrl={context.resolveImageUrl}
        resolveXPost={context.resolveXPost}
        mediaUrlProtocols={context.mediaUrlProtocols}
        resolveYouTubeVideo={context.resolveYouTubeVideo}
        onImageClick={context.onImageClick}
        interactive={context.interactive}
      />
      <span className={`${IMAGE_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`}>{children}</span>
    </span>
  )
}

function FileView(props: {
  href: string
  name: string
  context: RenderContext
  children: ReactNode
}): ReactElement {
  const { href, name, context, children } = props
  const resolveFileInfo = context.resolveFileInfo
  const [resolvedSize, setResolvedSize] = useState<{
    href: string
    resolver: FileInfoResolver
    text: string
  }>()
  useEffect(() => {
    if (!resolveFileInfo) return
    let active = true
    const load = async (): Promise<void> => {
      let info: Awaited<ReturnType<FileInfoResolver>>
      try {
        info = await resolveFileInfo(href)
      } catch (error) {
        console.error('[meowdown] resolveFileInfo failed:', error)
        return
      }
      if (!active || info?.size == null || !Number.isFinite(info.size) || info.size < 0) return
      setResolvedSize({ href, resolver: resolveFileInfo, text: formatFileSize(info.size) })
    }
    void load()
    return () => {
      active = false
    }
  }, [resolveFileInfo, href])

  const size =
    resolvedSize?.href === href && resolvedSize.resolver === resolveFileInfo
      ? resolvedSize.text
      : ''

  const handleClick = context.onFileClick
    ? (event: MouseEvent) => {
        context.onFileClick?.({
          href,
          name,
          event: event.nativeEvent,
          mod: isModEvent(event),
        })
      }
    : undefined
  return (
    <span className={`${FILE_VIEW_CLASS} ${ATOM_VIEW_CLASS}`}>
      <span
        className={`${FILE_VIEW_PREVIEW_CLASS} ${ATOM_VIEW_PREVIEW_CLASS}`}
        data-testid="file-pill"
        data-file-kind={getFileKind(href)}
        contentEditable={false}
        title={name}
        onClick={handleClick}
      >
        <svg
          className={FILE_VIEW_ICON_CLASS}
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
          <path d="M14 2v4a2 2 0 0 0 2 2h4" />
        </svg>
        <span className={FILE_VIEW_NAME_CLASS}>{name}</span>
        <span className={FILE_VIEW_SIZE_CLASS} data-testid="file-pill-size">
          {size}
        </span>
      </span>
      <span className={`${FILE_VIEW_CONTENT_CLASS} ${ATOM_VIEW_CONTENT_CLASS}`}>{children}</span>
    </span>
  )
}

function renderTokens(code: string, tokens: readonly CodeToken[]): ReactNode {
  const out: ReactNode[] = []
  let pos = 0
  let index = 0
  for (const [from, to, style] of tokens) {
    if (from > pos) out.push(<Fragment key={`gap-${index}`}>{code.slice(pos, from)}</Fragment>)
    out.push(
      <span key={index} style={style}>
        {code.slice(from, to)}
      </span>,
    )
    pos = to
    index++
  }
  if (pos < code.length) out.push(<Fragment key="tail">{code.slice(pos)}</Fragment>)
  return out
}

function CodeBlock({ code, language }: { code: string; language: string }): ReactElement {
  const result = useMemo<CodeToken[] | Promise<CodeToken[]>>(
    () => getCodeTokens(code, language),
    [code, language],
  )
  const tokens = useMaybePromise(result) ?? []
  return (
    <pre data-code-block="" data-language={language || undefined} data-scroll-x>
      <code>{tokens.length > 0 ? renderTokens(code, tokens) : code}</code>
    </pre>
  )
}

function MathView(props: { formula: string; children: ReactNode }): ReactElement {
  const { formula, children } = props
  const katex = useKaTeX(true)
  if (!katex) return <span>{children}</span>
  return (
    <span className={MATH_VIEW_CLASS}>
      <MathRender
        katex={katex}
        formula={formula}
        displayMode={false}
        className={MATH_VIEW_PREVIEW_CLASS}
        data-testid="math-preview"
      />
      <span className={MATH_VIEW_CONTENT_CLASS}>{children}</span>
    </span>
  )
}

function MathCodeBlock({ code }: { code: string }): ReactElement {
  const katex = useKaTeX(true)
  if (!katex) return <CodeBlock code={code} language="math" />
  return (
    <MathRender
      katex={katex}
      formula={code}
      displayMode
      className={styles.Preview}
      data-testid="code-block-math-preview"
      data-language="math"
      data-code={code}
      data-scroll-x
    />
  )
}

function MermaidCodeBlock({ code }: { code: string }): ReactElement {
  const renderer = usePele(true)
  if (!renderer || code.trim() === '') return <CodeBlock code={code} language="mermaid" />
  return (
    <MermaidRender
      renderer={renderer}
      source={code}
      className={clsx(styles.Preview, styles.MermaidPreview)}
      data-testid="code-block-mermaid-preview"
      data-language="mermaid"
      data-code={code}
      data-scroll-x
    />
  )
}

function wrapMark(mark: Mark, children: ReactNode, context: RenderContext): ReactNode {
  if (mark.type === MdPack) {
    const packs = mark.value as readonly { key?: string }[]
    return (
      <span className={PACK_MARK_CLASS} data-key={packs[0]?.key ?? ''}>
        {children}
      </span>
    )
  }
  if (mark.type === MdWikilink) {
    const attrs = mark.value as MdWikilinkAttrs
    return (
      <WikilinkChip
        target={attrs.target}
        display={attrs.display}
        onWikilinkClick={context.onWikilinkClick}
      >
        {children}
      </WikilinkChip>
    )
  }
  if (mark.type === MdImage) {
    const attrs = mark.value as MdImageAttrs
    return (
      <ImageView
        src={attrs.src}
        alt={attrs.alt}
        width={attrs.width}
        height={attrs.height}
        snapshot={attrs.snapshot}
        context={context}
      >
        {children}
      </ImageView>
    )
  }
  if (mark.type === MdFile) {
    const attrs = mark.value as MdFileAttrs
    return (
      <FileView href={attrs.href} name={attrs.name} context={context}>
        {children}
      </FileView>
    )
  }
  if (mark.type === MdMath) {
    const attrs = mark.value as MdMathAttrs
    return <MathView formula={attrs.formula}>{children}</MathView>
  }
  if (mark.type === MdTag.type) {
    return <span className={TAG_MARK_CLASS}>{children}</span>
  }
  if (mark.type === MdHighlight.type) {
    return <mark>{children}</mark>
  }
  if (mark.type === MdDel.type) {
    return <del>{children}</del>
  }
  if (mark.type === MdLinkTitle.type) {
    return <span className={LINK_TITLE_MARK_CLASS}>{children}</span>
  }
  if (mark.type === MdLinkUri.type) {
    return (
      <span className={LINK_URI_MARK_CLASS} {...NON_PROSE_PROPS}>
        {children}
      </span>
    )
  }
  if (mark.type === MdLinkText) {
    const attrs = mark.value as MdLinkTextAttrs
    if (!context.interactive) return <span className={LINK_TEXT_MARK_CLASS}>{children}</span>
    const handleClick = context.onLinkClick
      ? (event: MouseEvent) => {
          event.preventDefault()
          context.onLinkClick?.({
            href: attrs.href,
            event: event.nativeEvent,
            mod: isModEvent(event),
          })
        }
      : undefined
    return (
      <a className={LINK_TEXT_MARK_CLASS} href={attrs.href} onClick={handleClick}>
        {children}
      </a>
    )
  }
  if (mark.type === MdCode.type) {
    return <code {...NON_PROSE_PROPS}>{children}</code>
  }
  if (mark.type === MdStrong.type) {
    return <strong>{children}</strong>
  }
  if (mark.type === MdEm.type) {
    return <em>{children}</em>
  }
  if (mark.type === MdMark.type) {
    return <span className={SYNTAX_MARK_CLASS}>{children}</span>
  }
  return children
}

interface InlineRun {
  text: string
  marks: Mark.Set
}

function renderRuns(
  runs: readonly InlineRun[],
  depth: number,
  context: RenderContext,
): ReactNode[] {
  const out: ReactNode[] = []
  let index = 0
  let key = 0
  while (index < runs.length) {
    const run = runs[index]
    if (run.marks.length <= depth) {
      out.push(<Fragment key={key++}>{run.text}</Fragment>)
      index++
      continue
    }
    const mark = run.marks[depth]
    let end = index + 1
    while (end < runs.length && runs[end].marks.length > depth && runs[end].marks[depth].eq(mark)) {
      end++
    }
    const inner = renderRuns(runs.slice(index, end), depth + 1, context)
    out.push(<Fragment key={key++}>{wrapMark(mark, inner, context)}</Fragment>)
    index = end
  }
  return out
}

function parseInlineRuns(
  text: string,
  context: BlockContext & { referenceDefinitions: ReferenceDefinitions },
): InlineRun[] {
  const chunks: readonly MarkChunk[] = inlineTextToMarkChunksWithContext(
    getMarkBuilders(),
    text,
    {
      resolveFileLink: context.resolveFileLink,
      resolveWikiEmbed: context.resolveWikiEmbed,
      resolveWikilink: context.resolveWikilink,
    },
    { referenceDefinitions: context.referenceDefinitions },
  )
  return chunks.map(([from, to, marks]): InlineRun => ({
    text: text.slice(from, to),
    marks: Mark.set(marks),
  }))
}

function renderInline(plot: Plot, context: RenderContext): ReactNode {
  const text = getPlotText(plot)
  if (!text) return <br />
  return renderRuns(parseInlineRuns(text, context), 0, context)
}

function createTaskClickHandler(
  plot: Plot,
  context: RenderContext,
): ((event: MouseEvent) => void) | undefined {
  const attrs = plot.tag.param as MeowdownListAttrs
  const { onTaskClick } = context
  if (attrs.kind !== 'task' || !onTaskClick) return undefined

  const index = context.taskCounter.value++
  const checked = attrs.checked === true
  const marker = attrs.marker ?? null
  const firstChild = plot.content[0]
  const text =
    firstChild && firstChild.isPlot && firstChild.isTextblock
      ? (getPlotText(firstChild).split('\n', 1)[0] ?? '')
      : ''
  return (event) => {
    event.preventDefault()
    onTaskClick({ index, checked, marker, text, event: event.nativeEvent })
  }
}

function renderCodeBlock(plot: Plot, key: number): ReactNode {
  const attrs = plot.tag.param as CodeBlockAttrs
  const language: string = typeof attrs.language === 'string' ? attrs.language : ''
  const code = getPlotText(plot)
  if (language === 'math') {
    return <MathCodeBlock key={key} code={code} />
  }
  if (language === 'mermaid') {
    return <MermaidCodeBlock key={key} code={code} />
  }
  return <CodeBlock key={key} code={code} language={language} />
}

function renderBlock(
  node: WgNode,
  context: RenderContext,
  parent: Plot | null,
  index: number,
): ReactNode {
  if (!context.singleParagraph && isReferenceDefinitionNode(node, parent, index)) return null

  const key = context.keyCounter.value++

  if (node.isLeaf) {
    if (node.type === MeowdownFrontmatter || node.type === MeowdownHTMLComment) {
      return null
    }
    if (node.type === MeowdownHorizontalRule) {
      const marker = (node.param as { marker: string | null }).marker
      return (
        <div key={key} className="meowdown-hr" data-hr-marker={marker ?? undefined}>
          <hr />
        </div>
      )
    }
    return null
  }

  if (node.type === MeowdownCodeBlock) {
    return renderCodeBlock(node, key)
  }

  if (node.type === MeowdownParagraph.type) {
    return <p key={key}>{renderInline(node, context)}</p>
  }

  if (node.type === MeowdownHeading) {
    const attrs = node.tag.param as MeowdownHeadingAttrs
    const level = Math.min(6, Math.max(1, attrs.level))
    return createElement(
      `h${level}`,
      {
        key,
        'data-setext-underline':
          attrs.setextUnderline != null ? String(attrs.setextUnderline) : undefined,
        'data-closing-hashes':
          attrs.closingHashes != null ? String(attrs.closingHashes) : undefined,
      },
      renderInline(node, context),
    )
  }

  if (node.type === MeowdownBlockquote.type) {
    return (
      <blockquote key={key}>
        {node.content.map((child, childIndex) => renderBlock(child, context, node, childIndex))}
      </blockquote>
    )
  }

  if (node.type === MeowdownList) {
    const attrs = node.tag.param as MeowdownListAttrs
    const collapsed = context.expandCollapsed ? false : attrs.collapsed
    const handleTaskClick = createTaskClickHandler(node, context)
    const markerAttr =
      attrs.marker === ')' || attrs.marker === '*' || attrs.marker === '+'
        ? attrs.marker
        : undefined
    const taskMarkerAttr = attrs.taskMarker === 'X' ? 'X' : undefined
    const gapAttr =
      attrs.markerGap === 2 || attrs.markerGap === 3 || attrs.markerGap === 4
        ? String(attrs.markerGap)
        : undefined

    return (
      <div
        key={key}
        className="prosemirror-flat-list meowdown-list"
        data-list-kind={attrs.kind}
        data-list-order={attrs.order != null ? String(attrs.order) : undefined}
        data-list-checked={attrs.checked ? '' : undefined}
        data-list-collapsed={collapsed ? '' : undefined}
        data-list-marker={markerAttr}
        data-list-task-marker={taskMarkerAttr}
        data-list-marker-gap={gapAttr}
        onClick={handleTaskClick}
      >
        <div className="list-marker" contentEditable={false}>
          {attrs.kind === 'task' ? (
            <input
              type="checkbox"
              checked={attrs.checked}
              readOnly
              disabled={!context.interactive}
              tabIndex={-1}
            />
          ) : attrs.kind === 'toggle' ? (
            <button
              type="button"
              className="list-toggle-button"
              tabIndex={-1}
              aria-expanded={!collapsed}
            />
          ) : null}
        </div>
        <div className="list-content">
          {node.content.map((child, childIndex) => renderBlock(child, context, node, childIndex))}
        </div>
      </div>
    )
  }

  if (node.type === Table.type) {
    return (
      <table key={key}>
        <tbody>
          {node.content.map((child, childIndex) => renderBlock(child, context, node, childIndex))}
        </tbody>
      </table>
    )
  }

  if (node.type === TableRow.type) {
    return (
      <tr key={key}>
        {node.content.map((child, childIndex) => renderBlock(child, context, node, childIndex))}
      </tr>
    )
  }

  if (node.type === HeaderCell.type || node.type === Cell.type) {
    const align = getTableCellAlign(node)
    const style = align ? { textAlign: align } : undefined
    const Tag = node.type === HeaderCell.type ? 'th' : 'td'
    return (
      <Tag key={key} style={style}>
        {renderInline(node, context)}
      </Tag>
    )
  }

  return (
    <Fragment key={key}>
      {node.content.map((child, childIndex) => renderBlock(child, context, node, childIndex))}
    </Fragment>
  )
}

function isTaskList(node: WgNode): boolean {
  return (
    node.isPlot &&
    node.type === MeowdownList &&
    (node.tag.param as MeowdownListAttrs).kind === 'task'
  )
}

function countTaskItems(node: WgNode): number {
  let count = isTaskList(node) ? 1 : 0
  if (node.isPlot) {
    for (const child of node.content) {
      count += countTaskItems(child)
    }
  }
  return count
}

function definitionsSignature(definitions: ReferenceDefinitions): string {
  let signature = ''
  for (const { key, href, title } of definitions.values()) {
    signature += `${key}\0${href}\0${title}\n`
  }
  return signature
}

interface Block {
  node: WgNode
  taskBase: number
}

function splitBlocks(doc: Plot.Doc): Block[] {
  const blocks: Block[] = []
  let taskBase = 0
  for (const node of doc.content) {
    blocks.push({ node, taskBase })
    taskBase += countTaskItems(node)
  }
  return blocks
}

interface MarkdownBlockProps {
  node: WgNode
  taskBase: number
  context: BlockContext
  referenceDefinitions: ReferenceDefinitions
  definitionsKey: string
}

const MarkdownBlock = memo(
  function MarkdownBlock({
    node,
    taskBase,
    context,
    referenceDefinitions,
  }: MarkdownBlockProps): ReactNode {
    const renderContext: RenderContext = {
      ...context,
      referenceDefinitions,
      taskCounter: { value: taskBase },
      keyCounter: { value: 0 },
    }
    return renderBlock(node, renderContext, null, 0)
  },
  (previous, next) => {
    return (
      previous.taskBase === next.taskBase &&
      previous.context === next.context &&
      previous.definitionsKey === next.definitionsKey &&
      (previous.node === next.node || previous.node.eq(next.node))
    )
  },
)

export function MarkdownView({
  markdown,
  singleParagraph = false,
  referenceDefinitions: suppliedDefinitions,
  markMode = 'hide',
  frontmatter = false,
  interactive = true,
  expandCollapsed = false,
  resolveImageUrl,
  resolveFileLink,
  resolveWikiEmbed,
  resolveWikilink,
  resolveFileInfo,
  resolveXPost,
  mediaUrlProtocols,
  resolveYouTubeVideo,
  onWikilinkClick,
  onLinkClick,
  onImageClick,
  onXPostMediaClick,
  onYouTubeVideoClick,
  onFileClick,
  onTaskClick,
  className,
}: MarkdownViewProps): ReactElement {
  const context = useMemo<BlockContext>(
    () => ({
      singleParagraph,
      interactive,
      expandCollapsed,
      resolveImageUrl,
      resolveFileLink,
      resolveWikiEmbed,
      resolveWikilink,
      resolveFileInfo,
      resolveXPost,
      mediaUrlProtocols,
      resolveYouTubeVideo,
      onWikilinkClick: interactive ? onWikilinkClick : undefined,
      onLinkClick: interactive ? onLinkClick : undefined,
      onImageClick: interactive ? onImageClick : undefined,
      onFileClick: interactive ? onFileClick : undefined,
      onTaskClick: interactive ? onTaskClick : undefined,
    }),
    [
      singleParagraph,
      interactive,
      expandCollapsed,
      resolveImageUrl,
      resolveFileLink,
      resolveWikiEmbed,
      resolveWikilink,
      resolveFileInfo,
      resolveXPost,
      mediaUrlProtocols,
      resolveYouTubeVideo,
      onWikilinkClick,
      onLinkClick,
      onImageClick,
      onFileClick,
      onTaskClick,
    ],
  )

  const schema = useMemo(() => getMeowdownSchema(), [])

  const { blocks, referenceDefinitions, definitionsKey } = useMemo(() => {
    const doc = singleParagraph
      ? paragraphMarkdownToDoc(markdown, { schema })
      : markdownToDoc(markdown, { schema, frontmatter })
    const localDefinitions = singleParagraph
      ? new Map()
      : collectReferenceDefinitions(doc).definitions
    const referenceDefinitions = suppliedDefinitions
      ? new Map([...suppliedDefinitions, ...localDefinitions])
      : localDefinitions
    return {
      doc,
      blocks: splitBlocks(doc),
      referenceDefinitions,
      definitionsKey: definitionsSignature(referenceDefinitions),
    }
  }, [markdown, frontmatter, singleParagraph, suppliedDefinitions, schema])

  const handleXPostMediaClick = interactive ? onXPostMediaClick : undefined
  const handleYouTubeVideoClick = interactive ? onYouTubeVideoClick : undefined
  const copyTargetRef = useRef<ViewCopyTarget>({
    schema,
    markMode,
    parseInline: (text) => textToInlineLeaves(text),
  })
  useLayoutEffect(() => {
    copyTargetRef.current = {
      schema,
      markMode,
      parseInline: (text) => {
        return parseInlineRuns(text, { ...context, referenceDefinitions }).flatMap((run) =>
          textToInlineLeaves(run.text, run.marks),
        )
      },
    }
  }, [schema, markMode, context, referenceDefinitions])

  const rootRef = useCallback(
    (root: HTMLDivElement | null) => {
      if (!root) return
      const unregisterCopy = registerViewCopy(root, copyTargetRef)
      if (handleXPostMediaClick) {
        root.addEventListener(X_POST_MEDIA_CLICK, handleXPostMediaClick)
      }
      if (handleYouTubeVideoClick) {
        root.addEventListener(YOUTUBE_VIDEO_CLICK, handleYouTubeVideoClick)
      }
      return () => {
        unregisterCopy()
        if (handleXPostMediaClick) {
          root.removeEventListener(X_POST_MEDIA_CLICK, handleXPostMediaClick)
        }
        if (handleYouTubeVideoClick) {
          root.removeEventListener(YOUTUBE_VIDEO_CLICK, handleYouTubeVideoClick)
        }
      }
    },
    [handleXPostMediaClick, handleYouTubeVideoClick],
  )

  return (
    <div ref={rootRef} className={clsx(CONTENT_CLASS, className)} data-mark-mode={markMode}>
      {blocks.map(({ node, taskBase }, index) => (
        <MarkdownBlock
          key={index}
          node={node}
          taskBase={taskBase}
          context={context}
          referenceDefinitions={referenceDefinitions}
          definitionsKey={definitionsKey}
        />
      ))}
    </div>
  )
}
