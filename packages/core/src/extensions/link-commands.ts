import { getAutolinkHref } from '@meowdown/markdown'
import type { Command } from 'wordgard/command'
import { Node } from 'wordgard/doc'
import type { Wordgard } from 'wordgard/editor'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap } from '../editor.ts'
import { getPlotText, isTextLeaf, textToInlineLeaves } from '../schema/index.ts'
import type { PositionRange } from '../utils/range.ts'

import { getLinkUnitAt, type LinkUnit } from './get-link-unit-at.ts'
import { trimRange } from './inline-toggle.ts'
import { formatMagicComment } from './magic-comment.ts'
import { isMarkOfTypes, SYNTAX_MARK_NAMES } from './mark-names.ts'

export interface LinkAttrs {
  href?: string | undefined
  title?: string | undefined
  text?: string | undefined
}

export function normalizeHref(raw: string): string {
  const value = raw.trim()
  return value ? (getAutolinkHref(value) ?? value) : ''
}

function destText(href: string, title: string): string {
  const quoted = title ? ` "${title.replaceAll(/(["\\])/g, String.raw`\$1`)}"` : ''
  return href + quoted
}

function linkLabelText(text: string): string {
  return text.replaceAll(/([&<\\[\]_*`~=$#])/g, String.raw`\$1`)
}

function getVisibleText(state: GardState, range: PositionRange): string {
  let text = ''
  state.doc.iterate(range.from, range.to, (node, pos) => {
    if (!isTextLeaf(node) || !node.param) return
    if (node.marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))) return
    const from = Math.max(range.from, pos) - pos
    const to = Math.min(range.to, pos + node.length) - pos
    text += node.param.slice(from, to)
  })
  return text
}

export function getLinkText(link: LinkUnit): string {
  return getVisibleText(link.state, link.text)
}

export function isLinkTextForHref(text: string, href: string): boolean {
  const value = text.trim()
  return value === href || getAutolinkHref(value) === href
}

function getWrapRange(state: GardState): undefined | PositionRange {
  const { selection } = state
  if (selection.empty || !(selection instanceof GardSelection.Text)) {
    return
  }
  const $from = state.doc.resolve(selection.from)
  const $to = state.doc.resolve(selection.to)
  if ($from.parent.start !== $to.parent.start) {
    return
  }
  const block = $from.parent
  if (!block.node.isTextblock || block.type.hasRole(Node.Role.Code)) {
    return
  }

  const base = block.start
  const [from, to] = trimRange(getPlotText(block.node), selection.from - base, selection.to - base)
  if (from >= to) {
    return
  }

  return {
    from: base + from,
    to: base + to,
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
}: InsertLinkOptions = {}): Command {
  return (wg: Wordgard) => {
    const { state } = wg
    const range = getWrapRange(state)
    if (!range) return false
    const { from, to } = range
    const dest = destText(normalizeHref(href ?? ''), title ?? '')
    let linkTo: number
    if (text !== undefined && text !== getVisibleText(state, range)) {
      const markdown = `[${linkLabelText(text)}](${dest})`
      linkTo = from + markdown.length
      wg.dispatch({
        changes: { from, to, insert: textToInlineLeaves(markdown) },
        selection: wrapText ? GardSelection.range(from, linkTo) : GardSelection.cursor(linkTo),
        scrollIntoView: true,
      })
    } else {
      const close = `](${dest})`
      linkTo = to + 1 + close.length
      wg.dispatch({
        changes: [
          { from, to: from, insert: textToInlineLeaves('[') },
          { from: to, to, insert: textToInlineLeaves(close) },
        ],
        selection: wrapText ? GardSelection.range(from, linkTo) : GardSelection.cursor(linkTo),
        scrollIntoView: true,
      })
    }
    return true
  }
}

export function updateLink(attrs: LinkAttrs): Command {
  return (wg: Wordgard) => {
    const { state } = wg
    const link = getLinkUnitAt(state, state.selection.from)
    if (!link || link.form === 'reference') return false

    const href = normalizeHref(attrs.href ?? link.href)
    const title = attrs.title ?? link.title
    const text = attrs.text ?? getLinkText(link)
    const replacingUnit = attrs.text !== undefined || link.form !== 'inline'

    wg.dispatch({
      changes: replacingUnit
        ? {
            from: link.unit.from,
            to: link.unit.to,
            insert: textToInlineLeaves(`[${linkLabelText(text)}](${destText(href, title)})`),
          }
        : {
            from: link.dest.from,
            to: link.dest.to,
            insert: textToInlineLeaves(destText(href, title)),
          },
      scrollIntoView: true,
    })
    return true
  }
}

export function removeLink(): Command {
  return (wg: Wordgard) => {
    const { state } = wg
    const link = getLinkUnitAt(state, state.selection.from)
    if (!link || link.form === 'reference') return false
    const text = getLinkText(link)
    const changes =
      link.form === 'inline' && !getAutolinkHref(text)
        ? [
            { from: link.unit.from, to: link.label.from },
            { from: link.label.to, to: link.unit.to },
          ]
        : {
            from: link.unit.from,
            to: link.unit.to,
            insert: textToInlineLeaves(text + formatMagicComment({ noLink: true })),
          }
    wg.dispatch({ changes, scrollIntoView: true })
    return true
  }
}

export function defineLinkCommands(): GardState.Extension {
  return []
}

export interface LinkEditOptions {
  from: number
  to: number
  link: LinkUnit | undefined
  text: string
}

export type LinkEditHandler = (options: LinkEditOptions) => void

function openLinkEdit(onLinkEdit: LinkEditHandler): Command {
  return (wg: Wordgard) => {
    const { state } = wg
    const link = getLinkUnitAt(state, state.selection.from)

    if (link) {
      if (link.form === 'reference') return false
      const {
        unit: { from, to },
      } = link
      wg.dispatch({ selection: GardSelection.range(from, to), scrollIntoView: true })
      wg.focus()
      onLinkEdit({ from, to, link, text: getLinkText(link) })
      return true
    }

    const wrapRange = getWrapRange(state)
    if (wrapRange) {
      const { from, to } = wrapRange
      wg.dispatch({ selection: GardSelection.range(from, to), scrollIntoView: true })
      wg.focus()
      onLinkEdit({
        from,
        to,
        link: undefined,
        text: getVisibleText(state, wrapRange),
      })
      return true
    }

    return false
  }
}

export function defineLinkEditKeymap(onLinkEdit: LinkEditHandler): GardState.Extension {
  const command = openLinkEdit(onLinkEdit)
  return defineKeymap({
    'Mod-k': (wg) => command(wg, null),
  })
}
