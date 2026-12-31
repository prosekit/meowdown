import {
  acceptPendingReplacement,
  appendPendingReplacementText,
  createEditor,
  defineEditorExtension,
  discardPendingReplacement,
  docToMarkdown,
  docToParagraphMarkdown,
  findNext,
  findPrev,
  getPlotText,
  getSelectedText,
  getTextblockDisplayText,
  insertMarkdown,
  markdownToDoc,
  MeowdownHeading,
  paragraphMarkdownToDoc,
  scrollIntoView,
  startPendingReplacement,
  union,
  type AcceptPendingReplacementOptions,
  type EditorConfig,
  type ExitBoundaryHandler,
  type FileClickHandler,
  type FileLinkResolver,
  type FilePasteOptions,
  type FileViewOptions,
  type ImageClickHandler,
  type ImageOptions,
  type LinkClickHandler,
  type LinkCopyHandler,
  type LinkPreviewResolver,
  type MarkMode,
  type PlaceholderOptions,
  type SearchStatusHandler,
  type StartPendingReplacementOptions,
  type TagClickHandler,
  type TypedEditor,
  type WikiEmbedResolver,
  type WikilinkClickHandler,
  type WikilinkResolver,
  type XPostMediaClickHandler,
  type XPostResolver,
  type YouTubeVideoClickHandler,
  type YouTubeVideoResolver,
} from '@meowdown/core'
import { clamp } from '@ocavue/utils'
import GithubSlugger from 'github-slugger'
import {
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'
import type { Plot } from 'wordgard/doc'
import { GardSelection, Transaction, type GardState } from 'wordgard/state'
import { CellSelection } from 'wordgard/table'

import { EditorProvider, runCommand } from '../context/editor-context.tsx'
import { defineCodeBlockView } from '../extensions/code-block-view.ts'
import type { TimeFormat } from '../utils/date-format.ts'

import { BlockHandle } from './block-handle.tsx'
import { CollisionBoundaryContext, type CollisionBoundary } from './collision-boundary.ts'
import { DropIndicator } from './drop-indicator.tsx'
import { EditorExtensions } from './editor-extensions.tsx'
import { EmbedMenu } from './embed-menu.tsx'
import { LinkMenu } from './link-menu.tsx'
import { PendingReplacementPreview } from './pending-replacement-preview.tsx'
import { SelectionMenu } from './selection-menu.tsx'
import { SlashMenu } from './slash-menu.tsx'
import { TableHandle } from './table-handle.tsx'
import { TagMenu } from './tag-menu.tsx'
import type {
  EditorHandle,
  EditorStateSnapshot,
  PendingReplacementResolveHandler,
  ReactNodeViewComponent,
  SelectionHint,
  SelectionJSON,
  SelectionMenuContext,
  SelectionMenuSearchHandler,
  SlashMenuSearchHandler,
  TagSearchHandler,
  WikilinkSearchHandler,
} from './types.ts'
import { VirtualCaret } from './virtual-caret.tsx'
import { WikilinkMenu } from './wikilink-menu.tsx'

function serializeSelection(state: GardState): SelectionJSON {
  const { selection } = state
  if (selection instanceof CellSelection) {
    return { type: 'cell', anchor: selection.anchorCell, head: selection.headCell }
  }
  if (selection instanceof GardSelection.Node) {
    return { type: 'node', anchor: selection.from, head: selection.from }
  }
  return { type: 'text', anchor: selection.anchor, head: selection.head }
}

// Selections coming through `setState` are hints: restore them exactly when
// possible, otherwise clamp to the nearest valid text selection.
function resolveSelection(
  doc: Plot.Doc,
  selection: SelectionHint,
  state: GardState,
): GardSelection {
  const cx = { doc, config: state.config }
  if (typeof selection === 'function') selection = selection(doc)
  if (selection === 'start') return GardSelection.atStart(cx)
  if (selection === 'end') return GardSelection.atEnd(cx)

  try {
    if (selection.type === 'cell' && typeof selection.anchor === 'number') {
      const head = typeof selection.head === 'number' ? selection.head : selection.anchor
      const cellSel = CellSelection.create(doc, selection.anchor, head)
      if (cellSel) return cellSel
    }
    if (selection.type === 'node' && typeof selection.anchor === 'number') {
      const resolved = doc.resolveNode(selection.anchor)
      if (resolved) return GardSelection.node(selection.anchor, resolved.node)
    }
    if (selection.type === 'text' && typeof selection.anchor === 'number') {
      const size = doc.length
      const anchor = clamp(selection.anchor, 0, size)
      const head = clamp(typeof selection.head === 'number' ? selection.head : anchor, 0, size)
      return GardSelection.range(anchor, head)
    }
    return GardSelection.fromJSON(cx, selection)
  } catch {
    const size = doc.length
    const anchor = clamp(selection.anchor ?? 0, 0, size)
    const head = clamp(selection.head ?? anchor, 0, size)
    return anchor === head ? GardSelection.near(cx, anchor) : GardSelection.range(anchor, head)
  }
}

function decodeHeadingFragment(fragment: string): string {
  const source = fragment.startsWith('#') ? fragment.slice(1) : fragment
  try {
    return decodeURIComponent(source)
  } catch {
    return source
  }
}

function headingLookupKey(value: string): string {
  return value.normalize('NFKC').trim().replaceAll(/\s+/g, ' ').toLowerCase()
}

function findHeadingPosition(doc: Plot.Doc, fragment: string): number | undefined {
  const decodedTarget = decodeHeadingFragment(fragment)
  const target = headingLookupKey(decodedTarget)
  if (!target) return
  const slugTarget = decodedTarget.normalize('NFKC').toLowerCase()
  const slugger = new GithubSlugger()
  let match: number | undefined
  doc.iterate(0, doc.length, (node, pos) => {
    if (match != null) return false
    if (!node.isPlot || node.type !== MeowdownHeading) return
    const displayText = getTextblockDisplayText(node)
    const slug = slugger.slug(displayText)
    if (
      headingLookupKey(getPlotText(node)) === target ||
      headingLookupKey(displayText) === target ||
      slug === slugTarget
    ) {
      match = pos + 1
      return false
    }
    return false
  })
  return match
}

export interface ProseKitEditorProps {
  markMode?: MarkMode
  initialMarkdown?: string
  initialSelection?: SelectionHint
  singleParagraph?: boolean
  referenceDefinitions?: EditorConfig['referenceDefinitions']
  onDocChange?: VoidFunction
  onSlashMenuSearch?: SlashMenuSearchHandler
  onTagSearch?: TagSearchHandler
  onWikilinkSearch?: WikilinkSearchHandler
  onSelectionMenuSearch?: SelectionMenuSearchHandler
  selectionMenuAffordance?: boolean
  collisionBoundary?: CollisionBoundary | undefined
  pendingReplacementActions?: ReactNode
  onPendingReplacementResolve?: PendingReplacementResolveHandler
  onWikilinkClick?: WikilinkClickHandler
  onLinkClick?: LinkClickHandler
  onLinkCopy?: LinkCopyHandler
  resolveLinkPreview?: LinkPreviewResolver
  onTagClick?: TagClickHandler
  onExitBoundary?: ExitBoundaryHandler
  resolveImageUrl?: ImageOptions['resolveImageUrl']
  resolveFileLink?: FileLinkResolver
  resolveWikiEmbed?: WikiEmbedResolver
  resolveWikilink?: WikilinkResolver
  resolveFileInfo?: FileViewOptions['resolveFileInfo']
  resolveXPost?: XPostResolver
  mediaUrlProtocols?: string[]
  resolveYouTubeVideo?: YouTubeVideoResolver
  onFileClick?: FileClickHandler
  onFilePaste?: FilePasteOptions['onFilePaste']
  onFileSaveError?: FilePasteOptions['onFileSaveError']
  onImageClick?: ImageClickHandler
  onXPostMediaClick?: XPostMediaClickHandler
  onYouTubeVideoClick?: YouTubeVideoClickHandler
  embedPaste?: boolean
  linkPaste?: boolean
  bulletAfterHeading?: boolean
  backspaceDeletesEmptyFirstBlock?: boolean
  substitution?: boolean
  frontmatter?: boolean
  blockHandle?: boolean
  caretGlide?: boolean
  placeholder?: PlaceholderOptions['placeholder']
  readOnly?: boolean
  spellCheck?: boolean
  writingSuggestions?: boolean
  autoCorrect?: boolean
  autoCapitalize?: EditorConfig['autoCapitalize']
  enterKeyHint?: EditorConfig['enterKeyHint']
  dir?: EditorConfig['dir']
  lang?: string
  ariaLabel?: string
  searchQuery?: string
  onSearchChange?: SearchStatusHandler
  timeFormat?: TimeFormat
  editorClassName?: string
  CodeBlockView?: ReactNodeViewComponent | false | undefined
  ref?: Ref<EditorHandle>
  children?: ReactNode
}

export function ProseKitEditor({
  markMode = 'focus',
  initialMarkdown,
  initialSelection,
  singleParagraph = false,
  referenceDefinitions,
  onDocChange,
  onSlashMenuSearch,
  onTagSearch,
  onWikilinkSearch,
  onSelectionMenuSearch,
  selectionMenuAffordance = true,
  collisionBoundary,
  pendingReplacementActions,
  onPendingReplacementResolve,
  onWikilinkClick,
  onLinkClick,
  onLinkCopy,
  resolveLinkPreview,
  onTagClick,
  onExitBoundary,
  resolveImageUrl,
  resolveFileLink,
  resolveWikiEmbed,
  resolveWikilink,
  resolveFileInfo,
  resolveXPost,
  mediaUrlProtocols,
  resolveYouTubeVideo,
  onFileClick,
  onFilePaste,
  onFileSaveError,
  onImageClick,
  onXPostMediaClick,
  onYouTubeVideoClick,
  embedPaste,
  linkPaste,
  bulletAfterHeading,
  backspaceDeletesEmptyFirstBlock,
  substitution = true,
  frontmatter = false,
  blockHandle = true,
  caretGlide = true,
  placeholder,
  readOnly,
  spellCheck,
  writingSuggestions,
  autoCorrect,
  autoCapitalize,
  enterKeyHint,
  dir,
  lang,
  ariaLabel,
  searchQuery = '',
  onSearchChange,
  timeFormat,
  editorClassName,
  CodeBlockView,
  ref,
  children,
}: ProseKitEditorProps): ReactElement {
  const suppressDocChangeRef = useRef(false)

  const handleDocChange = useMemo(() => {
    if (!onDocChange) return
    return () => {
      if (suppressDocChangeRef.current) return
      onDocChange()
    }
  }, [onDocChange])

  const wikilinkEnabled = !!onWikilinkSearch

  const config = useMemo<EditorConfig>(
    () => ({
      markMode,
      resolveFileLink,
      resolveWikiEmbed,
      resolveWikilink,
      onWikilinkClick,
      onLinkClick,
      onTagClick,
      onExitBoundary,
      resolveImageUrl,
      resolveFileInfo,
      resolveXPost,
      mediaUrlProtocols,
      resolveYouTubeVideo,
      onFileClick,
      onFilePaste,
      onFileSaveError,
      onImageClick,
      onXPostMediaClick,
      onYouTubeVideoClick,
      embedPaste,
      linkPaste,
      bulletAfterHeading,
      backspaceDeletesEmptyFirstBlock,
      substitution,
      caretGlide,
      singleParagraph,
      placeholder,
      readOnly,
      spellCheck,
      writingSuggestions,
      autoCorrect,
      autoCapitalize,
      enterKeyHint,
      dir,
      lang,
      ariaLabel,
      editorClassName,
      wikilinkEnabled,
      referenceDefinitions,
    }),
    [
      markMode,
      resolveFileLink,
      resolveWikiEmbed,
      resolveWikilink,
      onWikilinkClick,
      onLinkClick,
      onTagClick,
      onExitBoundary,
      resolveImageUrl,
      resolveFileInfo,
      resolveXPost,
      mediaUrlProtocols,
      resolveYouTubeVideo,
      onFileClick,
      onFilePaste,
      onFileSaveError,
      onImageClick,
      onXPostMediaClick,
      onYouTubeVideoClick,
      embedPaste,
      linkPaste,
      bulletAfterHeading,
      backspaceDeletesEmptyFirstBlock,
      substitution,
      caretGlide,
      singleParagraph,
      placeholder,
      readOnly,
      spellCheck,
      writingSuggestions,
      autoCorrect,
      autoCapitalize,
      enterKeyHint,
      dir,
      lang,
      ariaLabel,
      editorClassName,
      wikilinkEnabled,
      referenceDefinitions,
    ],
  )

  const [editor] = useState((): TypedEditor => {
    const baseExtension = defineEditorExtension(config)
    const extension =
      CodeBlockView === false
        ? baseExtension
        : union(baseExtension, defineCodeBlockView(CodeBlockView))
    const editor: TypedEditor = createEditor({ extension })
    if (initialMarkdown || singleParagraph) {
      const doc = singleParagraph
        ? paragraphMarkdownToDoc(initialMarkdown ?? '', editor.schema)
        : markdownToDoc(initialMarkdown ?? '', { schema: editor.schema, frontmatter })
      const sel = initialSelection
        ? resolveSelection(doc, initialSelection, editor.state)
        : GardSelection.atStart({ doc, config: editor.state.config })
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: doc.content },
        selection: sel,
        annotations: Transaction.addToHistory.of(false),
      })
    }
    return editor
  })

  const [selectionMenuContext, setSelectionMenuContext] = useState<SelectionMenuContext>()
  const hasSelectionMenu = !!onSelectionMenuSearch

  const openSelectionMenu = useCallback(() => {
    const { state } = editor
    const { from, to, empty } = state.selection
    if (empty) return
    setSelectionMenuContext({ selectedText: getSelectedText(state), from, to })
  }, [editor])

  const closeSelectionMenu = useCallback(() => {
    setSelectionMenuContext(undefined)
  }, [])

  useImperativeHandle(ref, () => {
    function getMarkdown(): string {
      return singleParagraph
        ? docToParagraphMarkdown(editor.state.doc)
        : docToMarkdown(editor.state.doc, { frontmatter })
    }
    function getSelection(): SelectionJSON {
      return serializeSelection(editor.state)
    }
    function getState(): EditorStateSnapshot {
      return [getMarkdown(), getSelection()]
    }
    function replaceState(
      markdown?: string,
      selection?: SelectionHint,
      addToHistory = true,
      forceMarkdown = false,
    ): void {
      if (markdown == null && !selection) return
      const currentState = editor.state
      let nextDoc = currentState.doc
      let changes:
        | { from: number; to: number; insert: readonly import('wordgard/doc').Node[] }
        | undefined
      if (markdown != null) {
        const doc = singleParagraph
          ? paragraphMarkdownToDoc(markdown, editor.schema)
          : markdownToDoc(markdown, { schema: editor.schema, frontmatter })
        const currentMarkdown = docToMarkdown(currentState.doc, { frontmatter })
        const nextMarkdown = docToMarkdown(doc, { frontmatter })
        if (forceMarkdown || currentMarkdown !== nextMarkdown) {
          changes = { from: 0, to: currentState.doc.length, insert: doc.content }
          nextDoc = doc
        } else if (!selection) {
          return
        }
      }
      const nextSelection = selection
        ? resolveSelection(nextDoc, selection, currentState)
        : undefined
      suppressDocChangeRef.current = true
      try {
        editor.dispatch({
          changes,
          selection: nextSelection,
          scrollIntoView: selection != null,
          annotations: addToHistory ? undefined : Transaction.addToHistory.of(false),
        })
        suppressDocChangeRef.current = false
      } catch (error) {
        suppressDocChangeRef.current = false
        throw error
      }
    }
    function setState(markdown?: string, selection?: SelectionHint): void {
      replaceState(markdown, selection)
    }
    function setMarkdown(markdown: string): void {
      setState(markdown)
    }
    function refreshMarkdownRendering(): void {
      const [markdown, selection] = getState()
      replaceState(markdown, selection, false, true)
    }
    function handleInsertMarkdown(markdown: string): void {
      runCommand(editor, insertMarkdown(markdown))
    }
    function setSelection(selection: SelectionHint): void {
      setState(undefined, selection)
    }
    function focus(): void {
      editor.focus()
    }
    function isAtTextblockBoundary(
      direction: Parameters<EditorHandle['isAtTextblockBoundary']>[0],
    ): boolean {
      const wg = editor.wg
      if (!wg) return false
      const { state } = wg
      const { selection } = state
      const block = state.sel.from.textblockParent
      if (!block) return false
      if (direction === 'left' || direction === 'backward') {
        return selection.from <= block.start
      }
      if (direction === 'right' || direction === 'forward') {
        return selection.to >= block.end
      }
      if (direction === 'up') {
        const moved = wg.moveVertically(selection, false)
        return moved == null || moved.from < block.start
      }
      if (direction === 'down') {
        const moved = wg.moveVertically(selection, true)
        return moved == null || moved.to > block.end
      }
      return false
    }
    function handleScrollIntoView(): void {
      runCommand(editor, scrollIntoView())
    }
    function revealHeading(fragment: string): boolean {
      const position = findHeadingPosition(editor.state.doc, fragment)
      if (position == null) return false
      editor.dispatch({
        selection: GardSelection.near(editor.state, position),
        scrollIntoView: true,
      })
      return true
    }
    function getSelectedTextFromState(): string {
      return getSelectedText(editor.state)
    }
    function openSelectionMenuFromHandle(): void {
      if (!hasSelectionMenu) return
      openSelectionMenu()
    }
    function handleStartPendingReplacement(options: StartPendingReplacementOptions): boolean {
      return runCommand(editor, startPendingReplacement(options))
    }
    function handleAppendPendingReplacementText(text: string): void {
      runCommand(editor, appendPendingReplacementText(text))
    }
    function handleAcceptPendingReplacement(options?: AcceptPendingReplacementOptions): void {
      runCommand(editor, acceptPendingReplacement(options ?? {}))
    }
    function handleDiscardPendingReplacement(): void {
      runCommand(editor, discardPendingReplacement())
    }
    function handleFindNext(): void {
      runCommand(editor, findNext())
    }
    function handleFindPrevious(): void {
      runCommand(editor, findPrev())
    }
    return {
      getMarkdown,
      setMarkdown,
      insertMarkdown: handleInsertMarkdown,
      getState,
      setState,
      refreshMarkdownRendering,
      getSelection,
      setSelection,
      focus,
      isAtTextblockBoundary,
      scrollIntoView: handleScrollIntoView,
      revealHeading,
      getSelectedText: getSelectedTextFromState,
      openSelectionMenu: openSelectionMenuFromHandle,
      startPendingReplacement: handleStartPendingReplacement,
      appendPendingReplacementText: handleAppendPendingReplacementText,
      acceptPendingReplacement: handleAcceptPendingReplacement,
      discardPendingReplacement: handleDiscardPendingReplacement,
      findNext: handleFindNext,
      findPrevious: handleFindPrevious,
      getEditor: () => editor,
    }
  }, [editor, frontmatter, hasSelectionMenu, openSelectionMenu, singleParagraph])

  const mount = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return
      try {
        editor.mount(element)
      } catch (error) {
        reportError(error)
      }
      return () => {
        try {
          editor.unmount()
        } catch (error) {
          reportError(error)
        }
      }
    },
    [editor],
  )

  return (
    <CollisionBoundaryContext value={collisionBoundary}>
      <EditorProvider editor={editor}>
        <VirtualCaret />
        {onSelectionMenuSearch && !readOnly && (
          <SelectionMenu
            onSelectionMenuSearch={onSelectionMenuSearch}
            context={selectionMenuContext}
            onOpen={openSelectionMenu}
            onClose={closeSelectionMenu}
            affordance={selectionMenuAffordance}
          />
        )}
        <div ref={mount}></div>
        <EditorExtensions
          config={config}
          searchQuery={searchQuery}
          onDocChange={handleDocChange}
          onSearchChange={onSearchChange}
        />
        {blockHandle && !readOnly && <BlockHandle />}
        {!readOnly && <TableHandle />}
        {blockHandle && !readOnly && <DropIndicator />}
        <SlashMenu
          timeFormat={timeFormat}
          onSlashMenuSearch={onSlashMenuSearch}
          onFilePaste={onFilePaste}
          onFileSaveError={onFileSaveError}
        />
        <LinkMenu
          key={readOnly ? 1 : 0}
          onLinkClick={onLinkClick}
          onLinkCopy={onLinkCopy}
          resolveLinkPreview={resolveLinkPreview}
          readOnly={readOnly}
        />
        <EmbedMenu readOnly={readOnly} />
        {onTagSearch && <TagMenu onTagSearch={onTagSearch} />}
        {onWikilinkSearch && <WikilinkMenu onWikilinkSearch={onWikilinkSearch} />}
        {!readOnly && (
          <PendingReplacementPreview
            actions={pendingReplacementActions}
            onResolve={onPendingReplacementResolve}
          />
        )}
        {children}
      </EditorProvider>
    </CollisionBoundaryContext>
  )
}
