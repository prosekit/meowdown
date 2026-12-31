import { NO_BREAK_SPACE } from 'unicode-by-name'
import {
  ChangeSet,
  Leaf,
  Node,
  Plot,
  serialize,
  Slice,
  Token,
  type Pos,
  type Schema,
} from 'wordgard/doc'
import { Wordgard } from 'wordgard/editor'
import type { GardState } from 'wordgard/state'

import { SYNTAX_MARK_CLASS } from '../class-names.ts'
import { htmlToMarkdown } from '../converters/html-to-md.ts'
import { markdownToDoc } from '../converters/md-to-pm.ts'
import { docToMarkdown } from '../converters/pm-to-md.ts'
import { union } from '../editor.ts'
import {
  Cell,
  HeaderCell,
  isTextLeaf,
  MdPack,
  MdWikilink,
  MeowdownParagraph,
  textToInlineLeaves,
} from '../schema/index.ts'

import { getMarkMode } from './mark-mode-config.ts'
import type { MarkMode } from './mark-mode.ts'
import { isMarkOfTypes, SYNTAX_MARK_NAMES } from './mark-names.ts'

const STYLE_ONLY_SELECTOR = 'html,head,body,meta,style,title,div,span,p,br,font,wbr'

function stripTextblockForHideMode(plot: Plot): Plot {
  const parts: Node[] = []
  let previousPack = null as ReturnType<typeof MdPack.isInSet>
  let previousWikilink = null as ReturnType<typeof MdWikilink.isInSet>

  for (const child of plot.content) {
    if (!isTextLeaf(child)) {
      previousPack = null
      previousWikilink = null
      parts.push(child)
      continue
    }
    const wikilink = MdWikilink.isInSet(child.marks)
    const pack = MdPack.isInSet(child.marks)
    if (wikilink != null) {
      const sameUnit =
        previousWikilink != null && pack != null && previousPack != null && pack.eq(previousPack)
      previousPack = pack
      previousWikilink = wikilink
      if (!sameUnit) {
        const visible = wikilink.value.display || wikilink.value.target
        if (visible) parts.push(Leaf.text(visible))
      }
      continue
    }
    previousPack = null
    previousWikilink = null
    if (!child.marks.some((mark) => isMarkOfTypes(mark, SYNTAX_MARK_NAMES))) {
      parts.push(child)
    }
  }
  return plot.tag.create(parts)
}

function stripNodeForHideMode(node: Node): Node {
  if (node.isLeaf) return node
  if (node.isTextblock) return stripTextblockForHideMode(node)
  return node.tag.create(node.content.map(stripNodeForHideMode))
}

function sliceToDoc(schema: Schema, slice: Slice): Plot.Doc | undefined {
  try {
    const emptyDoc = schema.doc([MeowdownParagraph.create()])
    return ChangeSet.create(emptyDoc, { from: 0, to: emptyDoc.length, fit: slice }).apply(emptyDoc)
  } catch {
    return undefined
  }
}

function serializePlainText(schema: Schema, slice: Slice, mode: MarkMode): string {
  const doc = sliceToDoc(schema, slice)
  if (!doc) return slice.textContent({ blockSeparator: '\n' })
  if (
    doc.content.length === 1 &&
    doc.content[0].isPlot &&
    doc.content[0].type.hasRole(Node.Role.Code)
  ) {
    return doc.content[0].textContent()
  }
  const target = mode === 'hide' ? schema.doc(doc.content.map(stripNodeForHideMode)) : doc
  return docToMarkdown(target).replace(/\n+$/, '')
}

function wrapMeowdownClipboardHTML(html: string): string {
  const cleaned = html.replaceAll(' wg-content="true"', '')
  if (!cleaned || cleaned.includes('data-meowdown')) return cleaned
  return `<div data-meowdown="">${cleaned}</div>`
}

export function serializeClipboardSlice(
  schema: Schema,
  slice: Slice,
  mode: MarkMode,
): { text: string; html: string } {
  const text =
    serializePlainText(schema, slice, mode) || slice.textContent({ blockSeparator: '\n\n' })
  const html = wrapMeowdownClipboardHTML(serialize.slice(slice).toHTML())
  return { text, html }
}

function isMeowdownClipboardHTML(html: string): boolean {
  return (
    html.includes('data-meowdown') ||
    (html.includes('data-pm-slice') && html.includes(SYNTAX_MARK_CLASS))
  )
}

function extractStyledPlainText(html: string): string | undefined {
  if (typeof window === 'undefined') return undefined
  const dom = new window.DOMParser().parseFromString(html, 'text/html')
  if (dom.querySelector(`:not(${STYLE_ONLY_SELECTOR})`)) return undefined
  const hasStyledLine = [...dom.querySelectorAll('div[style], div [style]')].some((element) => {
    return Boolean(element.getAttribute('style')?.trim())
  })
  if (!hasStyledLine) return undefined
  for (const element of dom.querySelectorAll('style, title')) element.remove()

  let output = ''
  const pad = (count: number): void => {
    if (!output) return
    let trailing = 0
    while (trailing < count && output.charCodeAt(output.length - 1 - trailing) === 10) {
      trailing++
    }
    if (trailing < count) output += '\n'.repeat(count - trailing)
  }
  const walk = (node: globalThis.Node): void => {
    if (node.nodeType === globalThis.Node.TEXT_NODE) {
      output += node.nodeValue ?? ''
      return
    }
    const tag = node instanceof Element ? node.tagName : ''
    if (tag === 'BR') {
      output += '\n'
      return
    }
    const separator = tag === 'DIV' ? 1 : tag === 'P' ? 2 : 0
    if (separator) pad(separator)
    for (const child of node.childNodes) walk(child)
    if (separator) pad(separator)
  }
  walk(dom.body)
  return output.replaceAll(NO_BREAK_SPACE, ' ')
}

function markdownToSlice(schema: Schema, raw: string): Slice {
  const trimmed = raw.replaceAll(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\n+$/, '')
  if (!trimmed) return Slice.empty
  const doc = markdownToDoc(trimmed, { schema })
  if (
    doc.content.length === 1 &&
    doc.content[0].isPlot &&
    doc.content[0].type === MeowdownParagraph.type
  ) {
    return Slice.of(doc.content[0].content)
  }
  const tokens: Token[] = []
  for (let i = 0; i < doc.content.length; i++) {
    const child = doc.content[i]
    if (i === 0 && child.isPlot && child.type === MeowdownParagraph.type) {
      tokens.push(...child.content, Plot.End)
    } else if (
      i === doc.content.length - 1 &&
      child.isPlot &&
      child.type === MeowdownParagraph.type
    ) {
      tokens.push(child.tag, ...child.content)
    } else {
      tokens.push(child)
    }
  }
  return Slice.of(tokens)
}

function isInsideTableCell($pos: Pos): boolean {
  return (
    $pos.matchingParent((plot) => plot.type === Cell.type || plot.type === HeaderCell.type) != null
  )
}

function flattenSliceForTableCell(slice: Slice): Slice {
  if (slice.length === 0) return slice
  const text = slice.textContent({ blockSeparator: '\n' })
  return Slice.of(textToInlineLeaves(text))
}

/**
 * The clipboard pipeline: markdown `text/plain` on copy; foreign-HTML markdown
 * conversion and markdown-aware plain text parsing on paste.
 */
export function defineClipboard(): GardState.Extension {
  return union(
    Wordgard.clipboardTextSerializer.of((slice, state) => {
      return serializePlainText(state.schema, slice, getMarkMode(state))
    }),
    Wordgard.clipboardOutputHTMLFilter.of((html) => wrapMeowdownClipboardHTML(html)),
    Wordgard.pasteHandler.of((wg, _event, _slice, html, plainText) => {
      const { state } = wg
      const $from = state.doc.resolve(state.selection.from)
      if ($from.parent.type.hasRole(Node.Role.Code)) return false

      if (html && !isMeowdownClipboardHTML(html)) {
        const markdown = extractStyledPlainText(html) ?? htmlToMarkdown(html)
        if (!markdown.trim()) return false
        let parsed = markdownToSlice(state.schema, markdown)
        if (isInsideTableCell($from)) parsed = flattenSliceForTableCell(parsed)
        wg.dispatch({
          changes: state.selection.replaceWith(parsed),
          userEvent: 'input.paste',
          scrollIntoView: true,
        })
        return true
      }

      if (!html && plainText) {
        let parsed = markdownToSlice(state.schema, plainText)
        if (isInsideTableCell($from)) parsed = flattenSliceForTableCell(parsed)
        wg.dispatch({
          changes: state.selection.replaceWith(parsed),
          userEvent: 'input.paste',
          scrollIntoView: true,
        })
        return true
      }

      return false
    }),
  )
}
