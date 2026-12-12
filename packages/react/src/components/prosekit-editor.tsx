import {
  defineEditorExtension,
  docToMarkdown,
  docToParagraphMarkdown,
  getSelectedText,
  getTextblockDisplayText,
  isNodeOfType,
  markdownToDoc,
  paragraphMarkdownToDoc,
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
import { createEditor, union, type SelectionJSON } from '@prosekit/core'
import type { EditorNode } from '@prosekit/pm/model'
import { Selection, TextSelection } from '@prosekit/pm/state'
import { ProseKit, type ReactNodeViewComponent } from '@prosekit/react'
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
  SelectionHint,
  SelectionMenuContext,
  SelectionMenuSearchHandler,
  SlashMenuSearchHandler,
  TagSearchHandler,
  WikilinkSearchHandler,
} from './types.ts'
import { VirtualCaret } from './virtual-caret.tsx'
import { WikilinkMenu } from './wikilink-menu.tsx'

// Selections coming through `setState` are hints: restore them exactly when
// possible, otherwise clamp to the nearest valid text selection.
function resolveSelection(doc: EditorNode, selection: SelectionHint): Selection {
  if (typeof selection === 'function') selection = selection(doc)
  if (selection === 'start') return Selection.atStart(doc)
  if (selection === 'end') return Selection.atEnd(doc)
  try {
    return Selection.fromJSON(doc, selection)
  } catch {
    const size = doc.content.size
    // Node and all selections serialize without a head.
    const anchor = clamp(selection.anchor ?? 0, 0, size)
    const head = clamp(selection.head ?? anchor, 0, size)
    return TextSelection.between(doc.resolve(anchor), doc.resolve(head))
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

function findHeadingPosition(doc: EditorNode, fragment: string): number | undefined {
  const decodedTarget = decodeHeadingFragment(fragment)
  const target = headingLookupKey(decodedTarget)
  if (!target) return
  const slugTarget = decodedTarget.normalize('NFKC').toLowerCase()
  const slugger = new GithubSlugger()
  let match: number | undefined
  doc.descendants((node, pos) => {
    if (match != null) return false
    if (!isNodeOfType(node, 'heading')) return true
    const displayText = getTextblockDisplayText(node)
    const slug = slugger.slug(displayText)
    if (
      headingLookupKey(node.textContent) === target ||
      headingLookupKey(displayText) === target ||
      slug === slugTarget
    ) {
      match = pos + 1
      return false
    }
    return true
  })
  return match
}

export interface ProseKitEditorProps {
  markMode?: MarkMode

  /**
   * The initial Markdown text of the editor. Only the value provided on the
   * first render is used; later changes are ignored.
   */
  initialMarkdown?: string
  /**
   * The initial selection of the editor. Read on first render, and only when
   * the editor has initial content.
   */
  initialSelection?: SelectionHint
  /**
   * Edit one paragraph of inline Markdown. Typed block prefixes stay literal
   * and the `[[` / `#` menus and substitutions keep working. The initial
   * content and the handle's reads and writes use paragraph Markdown.
   */
  singleParagraph?: boolean
  referenceDefinitions?: EditorConfig['referenceDefinitions']

  /**
   * Called on every user-driven document change, not on programmatic setState.
   */
  onDocChange?: VoidFunction

  /**
   * Adds host items to the slash menu. See `EditorProps.onSlashMenuSearch`.
   */
  onSlashMenuSearch?: SlashMenuSearchHandler

  /**
   * Enables the tag menu. See `EditorProps.onTagSearch`.
   */
  onTagSearch?: TagSearchHandler

  /**
   * Enables the wikilink menu. See `EditorProps.onWikilinkSearch`.
   */
  onWikilinkSearch?: WikilinkSearchHandler

  /**
   * Enables the selection menu. See `EditorProps.onSelectionMenuSearch`.
   */
  onSelectionMenuSearch?: SelectionMenuSearchHandler

  /**
   * Shows the selection affordance. See `EditorProps.selectionMenuAffordance`.
   */
  selectionMenuAffordance?: boolean

  /**
   * Keeps menus and popovers inside an element. See `EditorProps.collisionBoundary`.
   */
  collisionBoundary?: CollisionBoundary | undefined

  /**
   * Extra pending-replacement controls. See `EditorProps.pendingReplacementActions`.
   */
  pendingReplacementActions?: ReactNode

  /**
   * Called when a pending replacement ends. See `EditorProps.onPendingReplacementResolve`.
   */
  onPendingReplacementResolve?: PendingReplacementResolveHandler

  /**
   * Called on click or Mod-Enter of a rendered wiki link. See `EditorProps.onWikilinkClick`.
   */
  onWikilinkClick?: WikilinkClickHandler

  /**
   * Called on click or Mod-Enter of a rendered Markdown link. See `EditorProps.onLinkClick`.
   */
  onLinkClick?: LinkClickHandler

  /**
   * Called after a link is copied from the link menu. See `EditorProps.onLinkCopy`.
   */
  onLinkCopy?: LinkCopyHandler

  /**
   * Resolves link popup metadata. See `EditorProps.resolveLinkPreview`.
   */
  resolveLinkPreview?: LinkPreviewResolver

  /**
   * Called on click or Mod-Enter of a rendered tag. See `EditorProps.onTagClick`.
   */
  onTagClick?: TagClickHandler

  /**
   * Called when an arrow press leaves the document boundary. See `EditorProps.onExitBoundary`.
   */
  onExitBoundary?: ExitBoundaryHandler

  /**
   * Resolves an image `src` to a URL. See `EditorProps.resolveImageUrl`.
   */
  resolveImageUrl?: ImageOptions['resolveImageUrl']

  /**
   * Claims links as file pills. Updates existing content; see `EditorProps.resolveFileLink`.
   */
  resolveFileLink?: FileLinkResolver

  /**
   * Classifies wiki embeds. Updates existing content; see `EditorProps.resolveWikiEmbed`.
   */
  resolveWikiEmbed?: WikiEmbedResolver

  /**
   * Resolves wikilink targets and labels. Updates existing content; see `EditorProps.resolveWikilink`.
   */
  resolveWikilink?: WikilinkResolver

  /**
   * Resolves the size shown on a file pill. See `EditorProps.resolveFileInfo`.
   */
  resolveFileInfo?: FileViewOptions['resolveFileInfo']
  /**
   * Resolves the data behind an X post URL. See `EditorProps.resolveXPost`.
   */
  resolveXPost?: XPostResolver
  /**
   * Additional trusted protocols for X media URLs, such as `reflect-asset:`.
   */
  mediaUrlProtocols?: string[]
  /**
   * Resolves the data behind a YouTube video URL. See `EditorProps.resolveYouTubeVideo`.
   */
  resolveYouTubeVideo?: YouTubeVideoResolver

  /**
   * Called on click or Mod-Enter of a rendered file pill. See `EditorProps.onFileClick`.
   */
  onFileClick?: FileClickHandler

  /**
   * Persists a pasted/dropped file. See `EditorProps.onFilePaste`.
   */
  onFilePaste?: FilePasteOptions['onFilePaste']

  /**
   * Called when a pasted/dropped file fails to persist. See `EditorProps.onFileSaveError`.
   */
  onFileSaveError?: FilePasteOptions['onFileSaveError']

  /**
   * Called on click of a rendered image. See `EditorProps.onImageClick`.
   */
  onImageClick?: ImageClickHandler

  /**
   * Called on click of an X post card's photo or video. See `EditorProps.onXPostMediaClick`.
   */
  onXPostMediaClick?: XPostMediaClickHandler

  /**
   * Called on click of a YouTube card's poster. See `EditorProps.onYouTubeVideoClick`.
   */
  onYouTubeVideoClick?: YouTubeVideoClickHandler

  /**
   * Auto-embeds a pasted tweet/YouTube link. See `EditorProps.embedPaste`.
   */
  embedPaste?: boolean

  /**
   * Wraps the selection as a link on URL paste. See `EditorProps.linkPaste`.
   */
  linkPaste?: boolean

  /**
   * Starts a bullet on Enter after a heading. See `EditorProps.bulletAfterHeading`.
   */
  bulletAfterHeading?: boolean

  /**
   * Deletes an empty first paragraph on Backspace. See
   * `EditorProps.backspaceDeletesEmptyFirstBlock`.
   */
  backspaceDeletesEmptyFirstBlock?: boolean

  /**
   * Replaces typed sequences like `->` with `→`. See `EditorProps.substitution`.
   */
  substitution?: boolean

  /**
   * Handles a leading YAML frontmatter block. See `EditorProps.frontmatter`.
   */
  frontmatter?: boolean

  /**
   * Shows the per-block gutter handle. See `EditorProps.blockHandle`.
   */
  blockHandle?: boolean

  /**
   * Glides the caret between positions. See `EditorProps.caretGlide`.
   */
  caretGlide?: boolean

  /**
   * Placeholder text for empty blocks. See `EditorProps.placeholder`.
   */
  placeholder?: PlaceholderOptions['placeholder']

  /**
   * Makes the editor read-only. See `EditorProps.readOnly`.
   */
  readOnly?: boolean

  /**
   * Enables or disables spell checking in the editor.
   */
  spellCheck?: boolean

  /**
   * Enables or disables the system's writing suggestions in the editor.
   */
  writingSuggestions?: boolean

  /**
   * Enables or disables autocorrect in the editor.
   */
  autoCorrect?: boolean

  /**
   * How the virtual keyboard capitalizes text in the editor.
   */
  autoCapitalize?: EditorConfig['autoCapitalize']

  /**
   * The label of the Enter key on the virtual keyboard.
   */
  enterKeyHint?: EditorConfig['enterKeyHint']

  /**
   * The text direction of the editor.
   */
  dir?: EditorConfig['dir']

  /**
   * The language of the editor content.
   */
  lang?: string

  /**
   * The accessible name of the editor.
   */
  ariaLabel?: string

  /**
   * The search query. See `EditorProps.searchQuery`.
   */
  searchQuery?: string

  /**
   * Called when the search status changes. See `EditorProps.onSearchChange`.
   */
  onSearchChange?: SearchStatusHandler

  /**
   * Clock format the `/now` slash command inserts. See `EditorProps.timeFormat`.
   */
  timeFormat?: TimeFormat

  /**
   * Class on the editable root. See `EditorProps.editorClassName`.
   */
  editorClassName?: string

  CodeBlockView?: ReactNodeViewComponent | false | undefined

  /**
   * Imperative handle for the editor.
   */
  ref?: Ref<EditorHandle>

  /**
   * Nodes rendered inside the ProseKit context. See `EditorProps.children`.
   */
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
  // Set while a programmatic setState/setMarkdown dispatch runs, so the
  // doc-change handler can ignore it: a host replacing content already knows.
  const suppressDocChangeRef = useRef(false)

  // Guard the host callback so programmatic setState/setMarkdown stays silent.
  // Stable per `onDocChange` identity, so the extension is not rebuilt every render.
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
        ? paragraphMarkdownToDoc(initialMarkdown ?? '', editor.nodes)
        : markdownToDoc(initialMarkdown ?? '', { nodes: editor.nodes, frontmatter })
      editor.setContent(doc, initialSelection && resolveSelection(doc, initialSelection))
    }
    return editor
  })

  // The selection the menu is open over, captured at open time so it survives
  // focus moving into the menu's filter input. Undefined while closed.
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
      return editor.state.selection.toJSON() as SelectionJSON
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
      const transaction = editor.state.tr
      if (markdown != null) {
        const doc = singleParagraph
          ? paragraphMarkdownToDoc(markdown, editor.nodes)
          : markdownToDoc(markdown, { nodes: editor.nodes, frontmatter })
        const currentMarkdown = docToMarkdown(transaction.doc, { frontmatter })
        const nextMarkdown = docToMarkdown(doc, { frontmatter })
        // A host echo of equivalent Markdown must not replace the document: the
        // editor may hold structure Markdown cannot spell (a trailing empty
        // paragraph inside a list item), and the caret would move.
        // refreshMarkdownRendering forces the replacement when a caller
        // explicitly needs one.
        if (forceMarkdown || currentMarkdown !== nextMarkdown) {
          transaction.replaceWith(0, transaction.doc.content.size, doc.content)
        } else if (!selection) {
          return
        }
      }
      if (selection) {
        transaction.setSelection(resolveSelection(transaction.doc, selection)).scrollIntoView()
      }
      if (!addToHistory) {
        transaction.setMeta('addToHistory', false)
      }
      suppressDocChangeRef.current = true
      try {
        editor.view.dispatch(transaction)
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
    function insertMarkdown(markdown: string): void {
      editor.commands.insertMarkdown(markdown)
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
      return editor.mounted && editor.view.endOfTextblock(direction)
    }
    function scrollIntoView(): void {
      editor.commands.scrollIntoView()
    }
    function revealHeading(fragment: string): boolean {
      const position = findHeadingPosition(editor.state.doc, fragment)
      if (position == null) return false
      const selection = TextSelection.near(editor.state.doc.resolve(position))
      editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView())
      return true
    }
    function getSelectedTextFromState(): string {
      return getSelectedText(editor.state)
    }
    function openSelectionMenuFromHandle(): void {
      if (!hasSelectionMenu) return
      openSelectionMenu()
    }
    function startPendingReplacement(options: StartPendingReplacementOptions): boolean {
      return editor.commands.startPendingReplacement(options)
    }
    function appendPendingReplacementText(text: string): void {
      editor.commands.appendPendingReplacementText(text)
    }
    function acceptPendingReplacement(options?: AcceptPendingReplacementOptions): void {
      editor.commands.acceptPendingReplacement(options ?? {})
    }
    function discardPendingReplacement(): void {
      editor.commands.discardPendingReplacement()
    }
    function findNext(): void {
      editor.commands.findNext()
    }
    function findPrevious(): void {
      editor.commands.findPrev()
    }
    return {
      getMarkdown,
      setMarkdown,
      insertMarkdown,
      getState,
      setState,
      refreshMarkdownRendering,
      getSelection,
      setSelection,
      focus,
      isAtTextblockBoundary,
      scrollIntoView,
      revealHeading,
      getSelectedText: getSelectedTextFromState,
      openSelectionMenu: openSelectionMenuFromHandle,
      startPendingReplacement,
      appendPendingReplacementText,
      acceptPendingReplacement,
      discardPendingReplacement,
      findNext,
      findPrevious,
      getEditor: () => editor,
    }
  }, [editor, frontmatter, hasSelectionMenu, openSelectionMenu, singleParagraph])

  // React hands a throw from a ref callback, or from its cleanup during a
  // deletion, to an error boundary outside the deleted subtree, usually the
  // host app's root one. A broken editor must not take the whole app down.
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
      <ProseKit editor={editor}>
        {/* Before the editor element, so a document height change below the
          caret or the selection cannot move their layers. */}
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
      </ProseKit>
    </CollisionBoundaryContext>
  )
}
