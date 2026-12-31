import { getAutolinkHref } from '@meowdown/markdown'
import type { Command } from 'wordgard/command'
import { Leaf, Slice } from 'wordgard/doc'
import { KeyBinding } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'
import { CodeBlock } from 'wordgard/types'

import { trimRange } from '../extensions/inline-toggle.ts'
import { formatMagicComment } from '../extensions/magic-comment.ts'
import type { PositionRange } from '../utils/range.ts'

import { getInlineRuns, isSyntax } from './inline-runs.ts'
import { getLinkUnitAt, type LinkUnit } from './interactions.ts'

export type { LinkPreview, LinkPreviewResolver } from '../extensions/link-preview.ts'
export type LinkCopyHandler = (payload: { href: string }) => void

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

function getVisibleText(state: GardState, range: PositionRange) {
  const block = state.doc.resolve(range.from).textblockParent
  if (!block) return ''
  const source = block.node.textContent()
  let cursor = range.from - block.start
  const end = range.to - block.start
  let result = ''
  for (const run of getInlineRuns(block.node)) {
    if (!isSyntax(run.mark) || run.from >= end || run.to <= cursor) continue
    result += source.slice(cursor, run.from)
    cursor = run.to
  }
  return result + source.slice(cursor, end)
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

function getWrapRange(state: GardState) {
  const { selection, doc } = state
  if (selection.empty || !(selection instanceof GardSelection.Text)) return
  const selectAll = selection.from === 0 && selection.to === doc.length && doc.content.length === 1
  const block = doc.resolve(selectAll ? 1 : selection.from).textblockParent
  if (!block || block.type === CodeBlock.type || (!selectAll && selection.to > block.end)) return
  const [from, to] = trimRange(
    block.node.textContent(),
    selectAll ? 0 : selection.from - block.start,
    selectAll ? block.node.contentLength : selection.to - block.start,
  )
  if (from < to) return { from: from + block.start, to: to + block.start }
}

export interface InsertLinkOptions {
  href?: string | undefined
  title?: string | undefined
  text?: string | undefined
  wrapText?: boolean | undefined
}

export interface LinkEditOptions {
  from: number
  to: number
  link: LinkUnit | undefined
  text: string
}

export type LinkEditHandler = (options: LinkEditOptions) => void

function replaceText(range: PositionRange, text: string) {
  return { changes: { ...range, insert: text ? [Leaf.text(text)] : [] }, scrollIntoView: true }
}

export const insertLink: Command.Pure<InsertLinkOptions> = ({ state }, options) => {
  const range = getWrapRange(state)
  if (state.readOnly || !range) return false
  const { text, title = '', href = '', wrapText = true } = options
  const label =
    text != null && text !== getVisibleText(state, range)
      ? linkLabelText(text)
      : Slice.get(state.doc, range.from, range.to).textContent()
  const markdown = '[' + label + '](' + destText(normalizeHref(href), title) + ')'
  const end = range.from + markdown.length
  return {
    ...replaceText(range, markdown),
    selection: GardSelection.range(wrapText ? range.from : end, end),
  }
}

export const updateLink: Command.Pure<LinkAttrs> = ({ state }, attrs) => {
  const link = getLinkUnitAt(state, state.selection.from)
  if (state.readOnly || !link || link.form === 'reference') return false
  const dest = destText(normalizeHref(attrs.href ?? link.href), attrs.title ?? link.title)
  if (attrs.text == null && link.dest) return replaceText(link.dest, dest)
  return replaceText(
    link.unit,
    '[' + linkLabelText(attrs.text ?? getLinkText(link)) + '](' + dest + ')',
  )
}

export const removeLink: Command.Pure = ({ state }) => {
  const link = getLinkUnitAt(state, state.selection.from)
  if (state.readOnly || !link || link.form === 'reference') return false
  const text = getLinkText(link)
  const source =
    link.label && !getAutolinkHref(text)
      ? Slice.get(state.doc, link.label.from, link.label.to).textContent()
      : text + formatMagicComment({ noLink: true })
  return replaceText(link.unit, source)
}

export function defineLinkEditKeymap(onLinkEdit: LinkEditHandler) {
  return KeyBinding.of({
    key: 'Mod-k',
    run(editor) {
      const { state } = editor
      if (state.readOnly || editor.composing) return false
      const link = getLinkUnitAt(state, state.selection.from)
      if (link?.form === 'reference') return false
      const range = link?.unit ?? getWrapRange(state)
      if (!range) return false
      editor.dispatch({
        selection: GardSelection.range(range.from, range.to),
        scrollIntoView: true,
      })
      editor.focus()
      onLinkEdit({ ...range, link, text: link ? getLinkText(link) : getVisibleText(state, range) })
      return true
    },
  })
}
