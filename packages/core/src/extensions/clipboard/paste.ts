import { isHTMLElement } from '@ocavue/utils'
import { getNodeType } from '@prosekit/core'
import { DOMParser, Fragment, Slice } from '@prosekit/pm/model'
import type { ResolvedPos, Schema, TagParseRule } from '@prosekit/pm/model'
import { NO_BREAK_SPACE } from 'unicode-by-name'

import { SYNTAX_MARK_CLASS } from '../../class-names.ts'
import { htmlToMarkdown } from '../../converters/html-to-md.ts'
import { markdownToDoc } from '../../converters/md-to-pm.ts'
import { parsePositiveInteger } from '../../utils/parse-integer.ts'
import type { NodeName } from '../node-names.ts'
import { getNodeBuildersForSchema } from '../schema.ts'

const STYLE_ONLY_SELECTOR = 'html,head,body,meta,style,title,div,span,p,br,font,wbr'

function createSourceTextRule(
  tag: string,
  node: NodeName,
  getAttrs?: TagParseRule['getAttrs'],
): TagParseRule {
  return {
    tag: `${tag}[data-md]`,
    node,
    priority: 100,
    getAttrs,
    getContent: (dom, schema) => {
      const source = isHTMLElement(dom) ? (dom.getAttribute('data-md') ?? '') : ''
      return source ? Fragment.from(schema.text(source)) : Fragment.empty
    },
  }
}

export function createClipboardParser(schema: Schema): DOMParser {
  const headingRules = [1, 2, 3, 4, 5, 6].map((level) => {
    return createSourceTextRule(`h${level}`, 'heading', (dom) => ({
      level,
      setextUnderline: parsePositiveInteger(dom.getAttribute('data-setext-underline')) ?? null,
      closingHashes: parsePositiveInteger(dom.getAttribute('data-closing-hashes')) ?? null,
    }))
  })
  return new DOMParser(schema, [
    createSourceTextRule('p', 'paragraph'),
    ...headingRules,
    ...DOMParser.fromSchema(schema).rules,
  ])
}

export function isMeowdownClipboardHTML(html: string): boolean {
  return (
    html.includes('data-meowdown') ||
    (html.includes('data-pm-slice') && html.includes(SYNTAX_MARK_CLASS))
  )
}

/**
 * Extract plain markdown source from code-editor HTML (styled `div`/`span`
 * wrappers) instead of escaping its punctuation via `htmlToMarkdown`.
 */
function extractStyledPlainText(html: string): string | undefined {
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
    const trailing = output.length - output.replace(/\n+$/, '').length
    if (trailing < count) output += '\n'.repeat(count - trailing)
  }
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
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

export function foreignHTMLToMarkdown(html: string): string {
  return extractStyledPlainText(html) ?? htmlToMarkdown(html)
}

export function markdownToSlice(schema: Schema, raw: string): Slice {
  const trimmed = raw.replaceAll(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\n+$/, '')
  if (!trimmed) return Slice.empty
  const doc = markdownToDoc(trimmed, { nodes: getNodeBuildersForSchema(schema) })
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  const openStart = doc.childCount > 0 && doc.child(0).type === paragraph ? 1 : 0
  const openEnd = doc.childCount > 0 && doc.child(doc.childCount - 1).type === paragraph ? 1 : 0
  return new Slice(doc.content, openStart, openEnd)
}

export function defaultTextSlice(schema: Schema, text: string, $context: ResolvedPos): Slice {
  const paragraph = getNodeType(schema, 'paragraph' satisfies NodeName)
  const marks = $context.marks()
  const blocks = text.split(/(?:\r\n?|\n)+/).map((line) => {
    return paragraph.create(undefined, line ? schema.text(line, marks) : undefined)
  })
  return new Slice(Fragment.from(blocks), 1, 1)
}
