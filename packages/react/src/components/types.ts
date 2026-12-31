import type {
  AcceptPendingReplacementOptions,
  PendingReplacement,
  PendingReplacementOutcome,
  StartPendingReplacementOptions,
  TypedEditor,
} from '@meowdown/core'
import type { Plot } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'

/**
 * A serialized selection snapshot.
 */
export interface SelectionJSON {
  type?: string | undefined
  anchor?: number | undefined
  head?: number | undefined
  [key: string]: unknown
}

/**
 * Props passed to a custom code block view component.
 */
export interface CodeBlockViewProps {
  node: Plot
  wg: Wordgard
  getPos: () => number | undefined
  caretInside: boolean
  selected: boolean
  setLanguage: (language: string) => void
}

/**
 * Component type for custom code block views.
 */
export type ReactNodeViewComponent = (
  props: CodeBlockViewProps,
) => import('react').ReactElement | null

/**
 * A selection to restore: an exact JSON selection, a document edge, or a
 * function that returns one of them for the given document.
 */
export type SelectionHint =
  | SelectionJSON
  | 'start'
  | 'end'
  | ((doc: Plot.Doc) => SelectionJSON | 'start' | 'end')

/**
 * The current Markdown and selection. Selection positions are in the mounted
 * editor's coordinate space and are not portable across editors.
 */
export type EditorStateSnapshot = [markdown: string, selection: SelectionJSON]

/**
 * The imperative API of a mounted editor: read and write the document,
 * move the selection, and drive the selection menu and pending replacements
 * from outside React.
 */
export interface EditorHandle {
  /**
   * Serializes the current document to Markdown. Can be expensive on large
   * documents; call it on demand (e.g. throttled) instead of on every change.
   */
  getMarkdown: () => string

  /**
   * Replaces the whole document as a single undoable edit.
   */
  setMarkdown: (markdown: string) => void

  /**
   * Parses `markdown` and inserts it at the current selection as a single
   * undoable edit. An active selection collapses first and is never
   * deleted - this is a host-initiated insert, not a paste. A lone paragraph is
   * inserted inline at the cursor; anything else is inserted as blocks. The
   * cursor lands at the end of the inserted content. An empty or
   * whitespace-only string is a no-op. Unlike `setMarkdown`, it fires
   * `onDocChange`: the host cannot know the resulting document.
   */
  insertMarkdown: (markdown: string) => void

  /**
   * Returns the current Markdown and selection.
   */
  getState: () => EditorStateSnapshot

  /**
   * Replaces the document (if `markdown` is given) and restores `selection`:
   * exactly when valid, otherwise clamped to the nearest text selection;
   * out-of-range positions never throw. Without a selection, the current one
   * is mapped through the change.
   */
  setState: (markdown?: string, selection?: SelectionHint) => void

  /**
   * Reparse the current Markdown with the editor's creation-time resolvers,
   * preserving the selection without adding an undo-history entry. Hosts use
   * this when data consulted by a stable resolver changes out of band.
   */
  refreshMarkdownRendering: () => void

  /**
   * Returns the current selection.
   */
  getSelection: () => SelectionJSON

  /**
   * Restores a selection with the same hint semantics as `setState`.
   */
  setSelection: (selection: SelectionHint) => void

  /**
   * Focuses the editor.
   */
  focus: () => void

  /**
   * Whether the selection is at the textblock boundary in this direction; false before mount or after unmount.
   */
  isAtTextblockBoundary: (
    direction: 'up' | 'down' | 'left' | 'right' | 'forward' | 'backward',
  ) => boolean

  /**
   * Scrolls the selection into view.
   */
  scrollIntoView: () => void

  /**
   * Moves the selection to the first heading matching a decoded `#fragment`
   * (case-insensitive, with whitespace collapsed) and scrolls it into view.
   * Returns `false` when no heading matches.
   */
  revealHeading: (fragment: string) => boolean

  /**
   * The current selection as Markdown: block structure (list markers,
   * headings) is serialized, and inline syntax is already literal text. A
   * selection inside one textblock comes back as its bare text.
   */
  getSelectedText: () => string

  /**
   * Opens the selection menu over the current selection. A no-op when the
   * selection is empty or `onSelectionMenuSearch` is not set.
   */
  openSelectionMenu: () => void

  /**
   * Stages a pending replacement over a document range. Returns `false` when
   * the range is invalid. Calling it again resets the accumulated text, which
   * is how a retry starts.
   */
  startPendingReplacement: (options: StartPendingReplacementOptions) => boolean

  /**
   * Appends streamed text to the staged replacement.
   */
  appendPendingReplacementText: (text: string) => void

  /**
   * Applies the staged replacement to the document as a single edit. Pass a
   * `mode` to override the staged placement for this accept (e.g. "Insert
   * below" on a replace stage).
   */
  acceptPendingReplacement: (options?: AcceptPendingReplacementOptions) => void

  /**
   * Clears the staged replacement without touching the document.
   */
  discardPendingReplacement: () => void

  /**
   * Selects the next match of the current search query, wrapping at the document end.
   */
  findNext: () => void

  /**
   * Selects the previous match of the current search query, wrapping at the document start.
   */
  findPrevious: () => void

  /**
   * Escape hatch: the underlying ProseKit editor, or `undefined` when the
   * handle does not wrap one.
   */
  getEditor: () => TypedEditor | undefined
}

/**
 * One row of host items in the slash menu. The host ranks the rows; the menu does not re-sort.
 */
export interface SlashMenuItem {
  /**
   * Stable row key; defaults to `label`.
   */
  id?: string | undefined
  /**
   * Display text, matched against the typed query like the built-in items.
   */
  label: string
  /**
   * Extra match terms beyond the label; never displayed.
   */
  keywords?: string[] | undefined
  /**
   * Secondary text shown beside the label.
   */
  detail?: string | undefined
  /**
   * Runs after the menu closes and the typed `/query` text is removed.
   */
  onSelect: () => void
}

/**
 * Searches host items for the slash menu. Receives the query typed after `/`
 * (lowercased, punctuation stripped; may be empty) and returns the rows to
 * show after the built-in items, either synchronously or as a promise.
 */
export type SlashMenuSearchHandler = (query: string) => SlashMenuItem[] | Promise<SlashMenuItem[]>

/**
 * One row in the tag menu. The host ranks the rows; the menu does not re-sort.
 */
export interface TagItem {
  /**
   * Inserted as `#tag `.
   */
  tag: string
  /**
   * Display text; defaults to `#tag`.
   */
  label?: string | undefined
  /**
   * Secondary text shown beside the label.
   */
  detail?: string | undefined
  /**
   * Side effect run after the tag is inserted (e.g. create the tag).
   */
  onSelect?: (() => void) | undefined
}

/**
 * Searches tags for the tag menu. Receives the query typed after `#`
 * (lowercased, punctuation stripped) and returns the rows to show, either
 * synchronously or as a promise.
 */
export type TagSearchHandler = (query: string) => TagItem[] | Promise<TagItem[]>

/**
 * One row in the wikilink menu. The host ranks the rows; the menu does not re-sort.
 */
export interface WikilinkItem {
  /**
   * Inserted as `[[target]]`.
   */
  target: string
  /**
   * Display text; defaults to `target`.
   */
  label?: string | undefined
  /**
   * Secondary text shown beside the label.
   */
  detail?: string | undefined
  /**
   * Side effect run after the link is inserted (e.g. create the note).
   */
  onSelect?: (() => void) | undefined
}

/**
 * Searches notes for the wikilink menu. Receives the query typed after
 * `[[` or `@` (trimmed, with casing and punctuation preserved; may be empty
 * or contain spaces) and returns the rows to show, either synchronously or as
 * a promise.
 */
export type WikilinkSearchHandler = (query: string) => WikilinkItem[] | Promise<WikilinkItem[]>

/**
 * The selection the selection menu was opened over.
 */
export interface SelectionMenuContext {
  /**
   * The selected text, with block boundaries as blank lines.
   */
  selectedText: string
  /**
   * Start of the selection.
   */
  from: number
  /**
   * End of the selection.
   */
  to: number
}

/**
 * One row in the selection menu. The host ranks the rows; the menu does not re-sort.
 */
export interface SelectionMenuItem {
  /**
   * Stable identity for the row.
   */
  id: string
  /**
   * Display text.
   */
  label: string
  /**
   * Secondary text shown beside the label.
   */
  detail?: string | undefined
  /**
   * Runs when the row is picked, with the selection the menu was opened over.
   */
  onSelect: (context: SelectionMenuContext) => void
}

/**
 * Searches commands for the selection menu. Receives the filter text typed in
 * the menu (may be empty) and the selection the menu was opened over, and
 * returns the rows to show, either synchronously or as a promise.
 */
export type SelectionMenuSearchHandler = (
  query: string,
  context: SelectionMenuContext,
) => SelectionMenuItem[] | Promise<SelectionMenuItem[]>

/**
 * Reports how a pending replacement ended and its final staged value.
 */
export type PendingReplacementResolveHandler = (
  outcome: PendingReplacementOutcome,
  pending: PendingReplacement,
) => void
