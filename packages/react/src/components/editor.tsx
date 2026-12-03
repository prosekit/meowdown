import type {
  AcceptPendingReplacementOptions,
  ExitBoundaryHandler,
  FileClickHandler,
  FileLinkResolver,
  FilePasteOptions,
  FileViewOptions,
  ImageClickHandler,
  ImageOptions,
  LinkClickHandler,
  LinkCopyHandler,
  LinkPreviewResolver,
  MarkMode,
  EditorConfig,
  PlaceholderOptions,
  SearchStatusHandler,
  StartPendingReplacementOptions,
  TagClickHandler,
  TypedEditor,
  WikiEmbedResolver,
  WikilinkClickHandler,
  WikilinkResolver,
  XPostMediaClickHandler,
  XPostResolver,
  YouTubeVideoClickHandler,
  YouTubeVideoResolver,
} from '@meowdown/core'
import type { SelectionJSON } from '@prosekit/core'
import type { ReactNodeViewComponent } from '@prosekit/react'
import { clsx } from 'clsx/lite'
import {
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'

import { ROOT_CLASS } from '../class-names.ts'
import type { TimeFormat } from '../utils/date-format.ts'

import type { CollisionBoundary } from './collision-boundary.ts'
import { ProseKitEditor } from './prosekit-editor.tsx'
import type {
  EditorHandle,
  EditorStateSnapshot,
  PendingReplacementResolveHandler,
  SelectionHint,
  SelectionMenuSearchHandler,
  SlashMenuSearchHandler,
  TagSearchHandler,
  WikilinkSearchHandler,
} from './types.ts'

export type EditorMode = MarkMode

const CARET_GLIDE_OFF = { '--meowdown-caret-glide': '0ms' } as CSSProperties

export interface EditorProps {
  /**
   * The editor mode ('focus', 'show', 'hide'), controlling how much Markdown
   * syntax stays in view. Defaults to 'focus'.
   */
  mode?: EditorMode | undefined

  /**
   * The initial Markdown text of the editor. Only the value provided on the
   * first render is used; later changes are ignored.
   */
  initialMarkdown?: string | undefined

  /**
   * The initial selection of the editor. Only the value provided on the first
   * render is used, and only when the editor has initial content.
   */
  initialSelection?: SelectionHint | undefined

  /**
   * Edit a single paragraph of inline Markdown. Read on mount.
   */
  singleParagraph?: boolean | undefined

  /**
   * Definitions supplied by the containing document.
   */
  referenceDefinitions?: EditorConfig['referenceDefinitions'] | undefined

  /**
   * Called on every user-driven document change. Programmatic `setMarkdown` and
   * `setState` on the handle do not fire it.
   */
  onDocChange?: VoidFunction | undefined

  /**
   * Searches host items for the slash menu, which opens when typing `/`.
   * Receives the query (lowercased, punctuation stripped, may be empty) and
   * returns the items to show after the built-in ones, synchronously or as a
   * promise. Selecting an item removes the typed `/query` text before its
   * `onSelect` runs, so `onSelect` can insert at the cursor (e.g. via the
   * handle's `insertMarkdown`). Pass a stable function (e.g. from
   * `useCallback`). Omit to show only the built-in items.
   */
  onSlashMenuSearch?: SlashMenuSearchHandler | undefined

  /**
   * Searches tags for the tag menu, which opens when typing `#` followed by
   * text. Receives the query (lowercased, punctuation stripped) and returns the
   * tags to show, synchronously or as a promise. Pass a stable function (e.g.
   * from `useCallback`). Omit to disable the tag menu.
   */
  onTagSearch?: TagSearchHandler | undefined

  /**
   * Searches notes for the wikilink menu, which opens as soon as `[[` or `@`
   * is typed. Receives the query (trimmed, with casing and punctuation
   * preserved, may be empty) and returns the note names to show, synchronously
   * or as a promise. Pass a stable function (e.g. from `useCallback`). Omit to
   * disable the wikilink menu.
   */
  onWikilinkSearch?: WikilinkSearchHandler | undefined

  /**
   * Searches commands for the selection menu, which opens over a non-empty
   * selection via `EditorHandle.openSelectionMenu()` or the selection
   * affordance. Receives the filter text typed in the menu (may be empty) and
   * the selection the menu was opened over, and returns the rows to show,
   * synchronously or as a promise. The host ranks the rows; the menu does not
   * re-sort. Pass a stable function (e.g. from `useCallback`). Omit to disable
   * the selection menu.
   */
  onSelectionMenuSearch?: SelectionMenuSearchHandler | undefined

  /**
   * Shows a small floating button on a non-empty text selection that opens the
   * selection menu. On by default; only relevant when `onSelectionMenuSearch`
   * is set. Ignored when `readOnly` is set.
   */
  selectionMenuAffordance?: boolean | undefined

  /**
   * The element the editor's menus and popovers stay inside, for example one
   * that leaves out the area under a phone's status bar. Defaults to the
   * viewport.
   */
  collisionBoundary?: CollisionBoundary | undefined

  /**
   * Extra controls rendered in the pending-replacement preview footer, next to
   * the built-in accept ("Replace selection" / "Insert below", per the staged
   * mode) and Discard buttons (e.g. a retry button).
   */
  pendingReplacementActions?: ReactNode | undefined

  /**
   * Called when a pending replacement ends, with the outcome ('accepted' or
   * 'discarded') and the final staged value. Use it to stop a stream that is
   * still appending. Pass a stable function (e.g. from `useCallback`).
   */
  onPendingReplacementResolve?: PendingReplacementResolveHandler | undefined

  /**
   * Called with the link target on click of a rendered wiki link, or on
   * `Mod-Enter` with the caret on one. Pass a stable function (e.g. from
   * `useCallback`).
   */
  onWikilinkClick?: WikilinkClickHandler | undefined

  /**
   * Called with the link `href` on click of a rendered Markdown link
   * (`[text](url)`), or on `Mod-Enter` with the caret on one. Pass a stable
   * function (e.g. from `useCallback`).
   */
  onLinkClick?: LinkClickHandler | undefined

  /**
   * Called after a link is copied from the link menu, with its `href`. Useful
   * for a toast. Pass a stable function (e.g. from `useCallback`).
   */
  onLinkCopy?: LinkCopyHandler | undefined

  /**
   * Resolves optional display metadata for the link popup. Failures should be
   * represented by `undefined`; the popup keeps its URL and actions available.
   * May be called repeatedly for the same `href`, so cache expensive work in
   * the host. Pass a stable function (e.g. from `useCallback`).
   */
  resolveLinkPreview?: LinkPreviewResolver | undefined

  /**
   * Called with the tag name (without the leading `#`) on click of a rendered
   * `#tag`, or on `Mod-Enter` with the caret on one. Pass a stable function
   * (e.g. from `useCallback`).
   */
  onTagClick?: TagClickHandler | undefined

  /**
   * Called when the caret can move no further in the pressed arrow direction
   * and leaves the document boundary: ArrowUp on the first visual line,
   * ArrowDown on the last, or an arrow press on a selected node at the edge.
   * Use it to move focus to a previous/next note or page. Receives the
   * `direction` and the original `KeyboardEvent`. Return `false` to let the
   * editor handle the key normally; any other return value consumes it. Pass a
   * stable function (e.g. from `useCallback`).
   */
  onExitBoundary?: ExitBoundaryHandler | undefined

  /**
   * Maps an image `src` to a displayable URL, or `undefined` to skip that image.
   * May return a `Promise` when the answer depends on data that has not loaded
   * yet; the image appears once it resolves, in a box of its persisted size
   * when one exists. Defaults to showing http(s) URLs as-is. Pass a stable
   * function (e.g. from `useCallback`).
   */
  resolveImageUrl?: ImageOptions['resolveImageUrl'] | undefined

  /**
   * Claims a `[label](url)` link as a file: a claimed link renders as an
   * inline pill (file icon, name, size) instead of a link, behaves as one
   * caret unit, and reports clicks through `onFileClick` instead of
   * `onLinkClick`. The markdown text is untouched. Must be pure (same link,
   * same answer). Changing the resolver reparses existing content.
   */
  resolveFileLink?: FileLinkResolver | undefined

  /**
   * Classifies `![[target]]` as an image, file, or note atom. Return
   * `undefined` for missing or ambiguous targets to leave the source literal
   * and editable. Must be pure; changing it reparses existing content.
   */
  resolveWikiEmbed?: WikiEmbedResolver | undefined

  /**
   * Resolves a `[[...]]` wikilink into the target its click and hover
   * handlers receive and the label its chip shows. Meowdown reads no syntax
   * inside the brackets, so an alias form such as `[[target|alias]]` is
   * split here by the host. Return `undefined` to use the bracketed text as
   * both; the markdown text is untouched either way. Must be pure; changing
   * it reparses existing content.
   */
  resolveWikilink?: WikilinkResolver | undefined

  /**
   * Resolves the metadata (file size in bytes) shown on a file pill, directly
   * or as a promise; the pill renders immediately and fills the size in when
   * the promise settles. May be called repeatedly for the same `href`, so
   * cache in the host when resolving is expensive. Pass a stable function
   * (e.g. from `useCallback`).
   */
  resolveFileInfo?: FileViewOptions['resolveFileInfo'] | undefined

  /**
   * Resolve the data behind an X post URL.
   * Keep the function stable (for example, with `useCallback`). When omitted, public
   * posts use `defaultResolveXPost` through react-tweet's hosted proxy.
   */
  resolveXPost?: XPostResolver | undefined
  /**
   * Additional trusted protocols for X media URLs, such as `reflect-asset:`.
   */
  mediaUrlProtocols?: string[] | undefined

  /**
   * Resolves the data behind a YouTube video URL, directly or as a promise;
   * the video renders as a `meowdown-embed-youtube` card. Defaults to
   * `defaultResolveYouTubeVideo`, which reads YouTube's oEmbed endpoint. Pass
   * a stable function (e.g. from `useCallback`).
   */
  resolveYouTubeVideo?: YouTubeVideoResolver | undefined

  /**
   * Called when the user clicks a rendered file pill (or presses `Mod-Enter`
   * with the caret on one), with its `href`, `name`, and the originating
   * event. The host decides what a click does (e.g. open the file in the OS
   * default app). Pass a stable function (e.g. from `useCallback`).
   */
  onFileClick?: FileClickHandler | undefined

  /**
   * Persists a pasted/dropped file and returns its markdown destination,
   * inserted as `![](src)` for an image and as a `[name](src)` link for any
   * other file. Return `undefined` to decline. Pass a stable function.
   */
  onFilePaste?: FilePasteOptions['onFilePaste'] | undefined

  /**
   * Called when persisting a pasted/dropped file throws.
   */
  onFileSaveError?: FilePasteOptions['onFileSaveError'] | undefined

  /**
   * Called when the user clicks a rendered image (or presses `Enter` on a
   * selected one), with its markdown `src`, `alt`, and the originating event.
   * Pass a stable function (e.g. from `useCallback`).
   */
  onImageClick?: ImageClickHandler | undefined

  /**
   * Called with the `meowdown-embed-media-click` event when the user
   * activates a photo or video inside an X post card. Its `detail` holds the
   * item, its siblings, and the rendered thumbnail element. Call
   * `event.preventDefault()` to stop the card from opening the photo URL or
   * playing the video in place, then show the media yourself, for example in
   * a lightbox. Pass a stable function (e.g. from `useCallback`).
   */
  onXPostMediaClick?: XPostMediaClickHandler | undefined

  /**
   * Called with the `meowdown-embed-youtube-click` event when the user
   * activates the poster of a YouTube card. Its `detail` holds the video, the
   * player URL, and the rendered thumbnail element. Call
   * `event.preventDefault()` to stop the card from playing the video in
   * place, then play it yourself, for example in a lightbox. Pass a stable
   * function (e.g. from `useCallback`).
   */
  onYouTubeVideoClick?: YouTubeVideoClickHandler | undefined

  /**
   * Auto-embeds a pasted tweet or YouTube link as a rich embed; one undo turns
   * the embed back into the raw link. On by default.
   */
  embedPaste?: boolean | undefined

  /**
   * Pasting a URL over selected text wraps the selection as a Markdown link
   * `[selected text](url)`; one undo restores the plain text. On by default.
   */
  linkPaste?: boolean | undefined

  /**
   * Pressing Enter at the end of the document's first heading (the title line)
   * starts a fresh empty bullet on the next line instead of a plain paragraph.
   * Off by default.
   */
  bulletAfterHeading?: boolean | undefined

  /**
   * Pressing Backspace in an empty paragraph that is the document's first
   * block deletes that paragraph, so the rest of the document moves up one
   * line. The block after it keeps its type. Off by default.
   */
  backspaceDeletesEmptyFirstBlock?: boolean | undefined

  /**
   * Replaces typed character sequences with their typographic equivalents,
   * e.g. `->` with `→` and `(c)` with `©`. On by default.
   */
  substitution?: boolean | undefined

  /**
   * Handles a leading `---` frontmatter block (off by default).
   */
  frontmatter?: boolean | undefined

  /**
   * Shows the per-block gutter handle: a drag grip for reordering blocks and a
   * "+" add button, plus the drop indicator that visualizes where a dragged
   * block will land. On by default. Set to `false` to hide the gutter
   * affordance entirely, e.g. when the host does not want block reordering.
   * Ignored when `readOnly` is set.
   */
  blockHandle?: boolean | undefined

  /**
   * Glides the caret between positions instead of jumping instantly. On by
   * default. Set to `false` to disable the movement animation; equivalent to
   * setting the `--meowdown-caret-glide` CSS variable to `0ms`.
   */
  caretGlide?: boolean | undefined

  /**
   * Placeholder text shown when the whole document is empty. A function
   * receives the editor state. Pass a stable function.
   */
  placeholder?: PlaceholderOptions['placeholder'] | undefined

  /**
   * Makes the editor read-only.
   */
  readOnly?: boolean | undefined

  /**
   * Whether to enable spell checking. Defaults to the browser's behavior.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/spellcheck
   */
  spellCheck?: boolean | undefined

  /**
   * Whether to enable writing suggestions. Defaults to the browser's behavior.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/writingsuggestions
   */
  writingSuggestions?: boolean | undefined

  /**
   * Whether to enable autocorrect. Defaults to the browser's behavior.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/autocorrect
   */
  autoCorrect?: boolean | undefined

  /**
   * How the virtual keyboard capitalizes text. Defaults to the browser's behavior.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/autocapitalize
   */
  autoCapitalize?: EditorConfig['autoCapitalize'] | undefined

  /**
   * The label of the Enter key on the virtual keyboard.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/enterkeyhint
   */
  enterKeyHint?: EditorConfig['enterKeyHint'] | undefined

  /**
   * The text direction of the editor content.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/dir
   */
  dir?: EditorConfig['dir'] | undefined

  /**
   * The language of the editor content.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/lang
   */
  lang?: string | undefined

  /**
   * The accessible name of the editor.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-label
   */
  ariaLabel?: string | undefined

  /**
   * The search query. Every match is highlighted, and the first match at or
   * after the caret is selected whenever the query changes. An empty string
   * (the default) clears the highlights and leaves the selection alone. A match
   * that the current mode hides reveals itself while it is the selected one.
   */
  searchQuery?: string | undefined

  /**
   * Called when the number of matches or the selected match changes. Pass a
   * stable function (e.g. from `useCallback`).
   */
  onSearchChange?: SearchStatusHandler | undefined

  /**
   * Clock format the `/now` slash command inserts: '12' for "3:45pm" or '24'
   * for "15:45". Defaults to '12'.
   */
  timeFormat?: TimeFormat | undefined

  /**
   * Class on the editable root (the contenteditable).
   */
  editorClassName?: string | undefined

  /**
   * Class on the outer `.meowdown` wrapper div.
   */
  wrapperClassName?: string | undefined

  /**
   * React component that renders code blocks in place of the built-in one.
   * `false` disables the React code block view.
   */
  CodeBlockView?: ReactNodeViewComponent | false | undefined

  /**
   * Imperative handle for the editor.
   */
  handleRef?: Ref<EditorHandle> | undefined

  /**
   * Nodes rendered inside the editor's ProseKit context.
   */
  children?: ReactNode | undefined
}

/**
 * A hybrid live-preview Markdown editor: the document stays Markdown text,
 * rendered in place as rich content.
 *
 * Callbacks and resolvers should be stable; pass them via `useCallback`.
 */
export function MarkdownEditor({
  mode = 'focus',
  initialMarkdown,
  initialSelection,
  singleParagraph,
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
  embedPaste = true,
  linkPaste = true,
  bulletAfterHeading = false,
  backspaceDeletesEmptyFirstBlock = false,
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
  searchQuery,
  onSearchChange,
  timeFormat,
  editorClassName,
  wrapperClassName,
  CodeBlockView,
  handleRef,
  children,
}: EditorProps): ReactElement {
  // Handle of the mounted editor.
  const childRef = useRef<EditorHandle>(null)

  useImperativeHandle(handleRef, () => {
    function getMarkdown(): string {
      return childRef.current?.getMarkdown() ?? ''
    }
    function setMarkdown(markdown: string): void {
      childRef.current?.setMarkdown(markdown)
    }
    function insertMarkdown(markdown: string): void {
      childRef.current?.insertMarkdown(markdown)
    }
    function getState(): EditorStateSnapshot {
      return childRef.current?.getState() ?? ['', { type: 'text', anchor: 0, head: 0 }]
    }
    function setState(markdown?: string, selection?: SelectionHint): void {
      childRef.current?.setState(markdown, selection)
    }
    function refreshMarkdownRendering(): void {
      childRef.current?.refreshMarkdownRendering()
    }
    function getSelection(): SelectionJSON {
      return childRef.current?.getSelection() ?? { type: 'text', anchor: 0, head: 0 }
    }
    function setSelection(selection: SelectionHint): void {
      childRef.current?.setSelection(selection)
    }
    function focus(): void {
      childRef.current?.focus()
    }
    function isAtTextblockBoundary(
      direction: Parameters<EditorHandle['isAtTextblockBoundary']>[0],
    ): boolean {
      return childRef.current?.isAtTextblockBoundary(direction) ?? false
    }
    function scrollIntoView(): void {
      childRef.current?.scrollIntoView()
    }
    function revealHeading(fragment: string): boolean {
      return childRef.current?.revealHeading(fragment) ?? false
    }
    function getSelectedText(): string {
      return childRef.current?.getSelectedText() ?? ''
    }
    function openSelectionMenu(): void {
      childRef.current?.openSelectionMenu()
    }
    function startPendingReplacement(options: StartPendingReplacementOptions): boolean {
      return childRef.current?.startPendingReplacement(options) ?? false
    }
    function appendPendingReplacementText(text: string): void {
      childRef.current?.appendPendingReplacementText(text)
    }
    function acceptPendingReplacement(options?: AcceptPendingReplacementOptions): void {
      childRef.current?.acceptPendingReplacement(options)
    }
    function discardPendingReplacement(): void {
      childRef.current?.discardPendingReplacement()
    }
    function findNext(): void {
      childRef.current?.findNext()
    }
    function findPrevious(): void {
      childRef.current?.findPrevious()
    }
    function getEditor(): TypedEditor | undefined {
      return childRef.current?.getEditor()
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
      getSelectedText,
      openSelectionMenu,
      startPendingReplacement,
      appendPendingReplacementText,
      acceptPendingReplacement,
      discardPendingReplacement,
      findNext,
      findPrevious,
      getEditor,
    }
  }, [])

  return (
    <div
      className={clsx(ROOT_CLASS, wrapperClassName)}
      style={caretGlide ? undefined : CARET_GLIDE_OFF}
    >
      <ProseKitEditor
        ref={childRef}
        markMode={mode}
        initialMarkdown={initialMarkdown}
        initialSelection={initialSelection}
        singleParagraph={singleParagraph}
        referenceDefinitions={referenceDefinitions}
        onDocChange={onDocChange}
        onSlashMenuSearch={onSlashMenuSearch}
        onTagSearch={onTagSearch}
        onWikilinkSearch={onWikilinkSearch}
        onSelectionMenuSearch={onSelectionMenuSearch}
        selectionMenuAffordance={selectionMenuAffordance}
        collisionBoundary={collisionBoundary}
        pendingReplacementActions={pendingReplacementActions}
        onPendingReplacementResolve={onPendingReplacementResolve}
        onWikilinkClick={onWikilinkClick}
        onLinkClick={onLinkClick}
        onLinkCopy={onLinkCopy}
        resolveLinkPreview={resolveLinkPreview}
        onTagClick={onTagClick}
        onExitBoundary={onExitBoundary}
        resolveImageUrl={resolveImageUrl}
        resolveFileLink={resolveFileLink}
        resolveWikiEmbed={resolveWikiEmbed}
        resolveWikilink={resolveWikilink}
        resolveFileInfo={resolveFileInfo}
        resolveXPost={resolveXPost}
        mediaUrlProtocols={mediaUrlProtocols}
        resolveYouTubeVideo={resolveYouTubeVideo}
        onFileClick={onFileClick}
        onFilePaste={onFilePaste}
        onFileSaveError={onFileSaveError}
        onImageClick={onImageClick}
        onXPostMediaClick={onXPostMediaClick}
        onYouTubeVideoClick={onYouTubeVideoClick}
        embedPaste={embedPaste}
        linkPaste={linkPaste}
        bulletAfterHeading={bulletAfterHeading}
        backspaceDeletesEmptyFirstBlock={backspaceDeletesEmptyFirstBlock}
        substitution={substitution}
        frontmatter={frontmatter}
        blockHandle={blockHandle}
        placeholder={placeholder}
        readOnly={readOnly}
        spellCheck={spellCheck}
        writingSuggestions={writingSuggestions}
        autoCorrect={autoCorrect}
        autoCapitalize={autoCapitalize}
        enterKeyHint={enterKeyHint}
        dir={dir}
        lang={lang}
        ariaLabel={ariaLabel}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        timeFormat={timeFormat}
        editorClassName={editorClassName}
        CodeBlockView={CodeBlockView}
      >
        {children}
      </ProseKitEditor>
    </div>
  )
}
