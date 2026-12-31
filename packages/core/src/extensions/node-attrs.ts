export interface MeowdownHeadingAttrs {
  level: number

  /**
   * For a setext heading, the number of underline characters (`=` for level 1,
   * `-` for level 2) that followed the text in the source. CommonMark allows
   * any underline length, so keeping the count makes the round-trip lossless.
   * `null` (the default) marks an ATX heading (`# foo`); only levels 1 and 2
   * can be setext, and the level alone decides the underline character.
   */
  setextUnderline?: number | null

  /**
   * For an ATX heading written with a closing `#` sequence (`# foo #`), the
   * number of `#` characters in that closing run, so the round-trip is lossless.
   * The opening and closing runs may differ in length, so the count is kept on
   * its own. `null` (the default) means the heading had no closing sequence.
   */
  closingHashes?: number | null
}

/**
 * The marker for a list item.
 *
 * For ordered list items, the marker is `.` or `)`.
 * For bullet and task list items, the marker is `-`, `*`, or `+`.
 * For a task list item, the marker `+` renders a circle checkbox, while the other markers render a square checkbox.
 *
 * Defaults to null if unknown.
 */
export type ListMarker = '.' | ')' | '-' | '*' | '+' | null

/**
 * The character inside a checked task's checkbox.
 *
 * GFM marks a box checked with either `x` or `X`. Defaults to null, which the
 * serializer emits as the canonical lowercase `x`.
 */
export type TaskMarker = 'x' | 'X' | null

export type ListKind = 'bullet' | 'ordered' | 'task' | 'toggle'

export interface MeowdownListAttrs {
  kind?: ListKind | undefined
  order?: number | null | undefined
  checked?: boolean | undefined
  collapsed?: boolean | undefined
  marker?: ListMarker | undefined
  taskMarker?: TaskMarker | undefined
  markerGap?: number | undefined
}

export type CodeBlockFenceStyle = 'tilde' | 'indented' | 'dollar'

export interface MeowdownCodeBlockAttrs {
  language: string

  /**
   * How the code block was written in the source: a tilde fence (`~~~`), an
   * indented block (four leading spaces), or a `$$` math fence. `null` (the
   * default) is a backtick fence, so a block created in the editor serializes
   * to the canonical form.
   */
  fenceStyle?: CodeBlockFenceStyle | null | undefined

  /**
   * The number of characters in the opening fence, kept only when it exceeds
   * CommonMark's three-character minimum. `null` (the default) lets the
   * serializer pick the shortest fence the content allows.
   */
  fenceLength?: number | null | undefined
}

export interface MeowdownHorizontalRuleAttrs {
  marker?: string | null | undefined
}

export interface MeowdownHTMLCommentAttrs {
  content: string
}

export type TableColumnAlign = 'left' | 'center' | 'right'

export interface MeowdownTableCellAttrs {
  align?: TableColumnAlign | null | undefined
}
