import { getAutolinkHref } from '@meowdown/markdown'
import { GardSelection, type GardState, type Transaction } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineCommands } from '../editor/editor.ts'
import { defineKeymap } from '../editor/keymap.ts'
import type { PositionRange } from '../utils/range.ts'

import { textToLeaves } from './builders.ts'
import { getLinkUnitAt, type LinkUnit } from './get-link-unit-at.ts'
import { isInlineMarkTextblock } from './inline-mark-plugin.ts'
import { forEachChunk } from './inline-query.ts'
import { hasSyntaxMark } from './inline-runs.ts'
import { trimRange } from './inline-toggle.ts'
import { formatMagicComment } from './magic-comment.ts'

export interface LinkAttrs {
  href?: string | undefined
  title?: string | undefined
  text?: string | undefined
}

/**
 * Normalize a typed URL with the existing autolink logic, else keep it verbatim.
 */
export function normalizeHref(raw: string): string {
  const value = raw.trim()
  return value ? (getAutolinkHref(value) ?? value) : ''
}

/**
 * The `( ... )` body for a link: the href plus an optional CommonMark title.
 */
function destText(href: string, title: string): string {
  const quoted = title ? ` "${title.replaceAll(/(["\\])/g, String.raw`\$1`)}"` : ''
  return href + quoted
}

/**
 * Escape a plain-text label so it cannot pick up inline semantics: the
 * CommonMark delimiters plus meowdown's `==highlight==`, `$math$`, and `#tag`.
 */
function linkLabelText(text: string): string {
  return text.replaceAll(/([&<\\[\]_*`~=$#])/g, String.raw`\$1`)
}

/**
 * Get a range's plain visible text, skipping hidden syntax runs.
 */
function getVisibleText(state: GardState, range: PositionRange): string {
  let text = ''
  let end = range.from
  forEachChunk(state, range.from, range.to, (from, to, marks) => {
    if (!hasSyntaxMark(marks)) return
    if (from > end) text += state.doc.textContent({ from: end, to: from })
    end = Math.min(to, range.to)
  })
  return end < range.to ? text + state.doc.textContent({ from: end, to: range.to }) : text
}

/**
 * Get a link's plain visible text.
 */
export function getLinkText(link: LinkUnit): string {
  return getVisibleText(link.state, link.text)
}

/**
 * Whether plain visible link text names the same destination as the link.
 */
export function isLinkTextForHref(text: string, href: string): boolean {
  const value = text.trim()
  return value === href || getAutolinkHref(value) === href
}

/**
 * The range a new link would wrap: the current selection when it is a
 * non-empty text selection inside a single non-code textblock, trimmed of
 * surrounding whitespace. `undefined` when there is nothing to wrap.
 */
function getWrapRange(state: GardState): undefined | PositionRange {
  const { selection } = state
  if (selection.empty || !(selection instanceof GardSelection.Text)) return
  const block = state.sel.from.textblockParent
  if (!block || selection.to > block.end || !isInlineMarkTextblock(block.node)) return

  const base = block.start
  const [from, to] = trimRange(block.node.textContent(), selection.from - base, selection.to - base)
  if (from >= to) return

  return { from: base + from, to: base + to }
}

/**
 * Replace `range` with `text`. A selection that covers the range becomes a
 * caret after the new text.
 */
function replaceWithText(state: GardState, range: PositionRange, text: string): Transaction.Spec {
  const { selection } = state
  const end = range.from + text.length
  return {
    changes: { from: range.from, to: range.to, insert: textToLeaves(text) },
    selection: (_context, changes) => {
      const anchor = changes.mapPos(selection.anchor, 1)
      const head = changes.mapPos(selection.head, 1)
      return Math.max(anchor, head) === end
        ? GardSelection.cursor(end)
        : GardSelection.range(anchor, head)
    },
    scrollIntoView: true,
  }
}

export interface InsertLinkOptions {
  href?: string | undefined
  title?: string | undefined
  text?: string | undefined
  wrapText?: boolean | undefined
}

export function insertLink({
  href,
  title,
  text,
  wrapText = true,
}: InsertLinkOptions = {}): EditorCommand {
  return (state, dispatch) => {
    const range = getWrapRange(state)
    if (!range) return false
    if (dispatch) {
      const { from, to } = range
      const close = `](${destText(normalizeHref(href ?? ''), title ?? '')})`
      // A label matching the selection's visible text wraps the original
      // source instead, keeping any authored inline Markdown intact.
      const isNewLabel = text !== undefined && text !== getVisibleText(state, range)
      const label = isNewLabel ? linkLabelText(text) : undefined
      const linkTo = from + 1 + (label?.length ?? to - from) + close.length
      dispatch({
        changes:
          label === undefined
            ? [
                { from, insert: textToLeaves('[') },
                { from: to, insert: textToLeaves(close) },
              ]
            : { from, to, insert: textToLeaves(`[${label}${close}`) },
        selection: wrapText ? GardSelection.range(from, linkTo) : GardSelection.cursor(linkTo),
        scrollIntoView: true,
      })
    }
    return true
  }
}

/**
 * Rewrite a mutable link. Autolinks are promoted to inline Markdown when
 * their visible text or destination changes.
 */
export function updateLink(attrs: LinkAttrs): EditorCommand {
  return (state, dispatch) => {
    const link = getLinkUnitAt(state, state.selection.from)
    if (!link || link.form === 'reference') return false

    const href = normalizeHref(attrs.href ?? link.href)
    const title = attrs.title ?? link.title
    const text = attrs.text ?? getLinkText(link)
    const replacingUnit = attrs.text !== undefined || link.form !== 'inline'

    if (dispatch) {
      const dest = destText(href, title)
      dispatch(
        replacingUnit
          ? replaceWithText(state, link.unit, `[${linkLabelText(text)}](${dest})`)
          : replaceWithText(state, link.dest, dest),
      )
    }
    return true
  }
}

/**
 * Unwrap the link at the caret: keep the label text, drop the syntax.
 */
export function removeLink(): EditorCommand {
  return (state, dispatch) => {
    const link = getLinkUnitAt(state, state.selection.from)
    if (!link || link.form === 'reference') return false
    if (dispatch) {
      const text = getLinkText(link)
      // Keep authored label Markdown intact when it cannot immediately become
      // an autolink again; otherwise keep the text verbatim and opt it out of
      // autolinking with an invisible trailing magic comment.
      dispatch(
        link.form === 'inline' && !getAutolinkHref(text)
          ? {
              changes: [
                { from: link.unit.from, to: link.label.from },
                { from: link.label.to, to: link.unit.to },
              ],
              scrollIntoView: true,
            }
          : replaceWithText(state, link.unit, text + formatMagicComment({ noLink: true })),
      )
    }
    return true
  }
}

export function defineLinkCommands(): GardState.Extension {
  return defineCommands({ insertLink, updateLink, removeLink })
}

export interface LinkEditOptions {
  from: number
  to: number
  link: LinkUnit | undefined
  text: string
}

export type LinkEditHandler = (options: LinkEditOptions) => void

function openLinkEdit(onLinkEdit: LinkEditHandler): EditorCommand {
  return (state, dispatch, view) => {
    const link = getLinkUnitAt(state, state.selection.from)

    if (link) {
      if (link.form === 'reference') return false
      if (dispatch && view) {
        const {
          unit: { from, to },
        } = link
        dispatch({ selection: GardSelection.range(from, to), scrollIntoView: true })
        view.focus()
        onLinkEdit({ from, to, link, text: getLinkText(link) })
      }
      return true
    }

    const wrapRange = getWrapRange(state)
    if (wrapRange) {
      if (dispatch && view) {
        const { from, to } = wrapRange
        dispatch({ selection: GardSelection.range(from, to), scrollIntoView: true })
        view.focus()
        onLinkEdit({
          from,
          to,
          link: undefined,
          text: getVisibleText(state, wrapRange),
        })
      }
      return true
    }

    return false
  }
}

export function defineLinkEditKeymap(onLinkEdit: LinkEditHandler): GardState.Extension {
  return defineKeymap({
    'Mod-k': openLinkEdit(onLinkEdit),
  })
}
