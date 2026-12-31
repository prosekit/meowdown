import type { PendingReplacement, PendingReplacementOutcome } from '@meowdown/core/wordgard'

import type { EditorHandle } from './wordgard-editor.tsx'

export type EditorStateSnapshot = ReturnType<EditorHandle['getState']>
export type SelectionJSON = EditorStateSnapshot[1]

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
