import type { Leaf, Node, Plot } from 'wordgard/doc'

import { getNodeBuilders, normalizeListAttrs } from './builders.ts'
import { getDocFrontmatter, type Frontmatter } from './frontmatter.ts'
import type {
  MeowdownCodeBlockAttrs,
  MeowdownHeadingAttrs,
  MeowdownHorizontalRuleAttrs,
  MeowdownListAttrs,
  MeowdownTableCellAttrs,
} from './node-attrs.ts'
import type { NodeName } from './node-names.ts'
import {
  Blockquote,
  Cell,
  CellAlign,
  CodeBlock,
  HeaderCell,
  Heading,
  HorizontalRule,
  HTMLComment,
  List,
  Paragraph,
  Table,
  TableRow,
} from './schema.ts'

/**
 * The attributes of a node in its JSON form.
 */
export type NodeJSONAttrs = Record<string, string | number | boolean | null | undefined>

/**
 * A document node as plain data. A soft break is a `\n` inside a text node, and a
 * table cell holds exactly one paragraph.
 */
export interface NodeJSON {
  type: string
  text?: string | undefined
  attrs?: NodeJSONAttrs | undefined
  content?: NodeJSON[] | undefined
  marks?: Array<{ type: string; attrs?: NodeJSONAttrs | undefined }> | undefined
}

function inlineToJSON(node: Plot): NodeJSON[] | undefined {
  const text = node.textContent()
  return text ? [{ type: 'text', text }] : undefined
}

function withContent(json: NodeJSON, content: NodeJSON[] | undefined): NodeJSON {
  if (content && content.length > 0) json.content = content
  return json
}

function cellToJSON(node: Plot): NodeJSON {
  return {
    type: node.type === HeaderCell.type ? 'tableHeaderCell' : 'tableCell',
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: node.tag.mark(CellAlign) ?? null },
    content: [withContent({ type: 'paragraph' }, inlineToJSON(node))],
  }
}

/**
 * Get the name that a node has in JSON, in the Markdown AST adapters, and in
 * {@link NodeName}.
 */
export function getNodeName(node: Node): NodeName | undefined {
  if (node.isLeaf) {
    if (node.isText) return 'text'
    if (node.is(HorizontalRule)) return 'horizontalRule'
    if (node.is(HTMLComment)) return 'htmlComment'
    return undefined
  }
  if (node.isDoc) return 'doc'
  switch (node.type) {
    case Paragraph.type:
      return 'paragraph'
    case Heading:
      return 'heading'
    case Blockquote.type:
      return 'blockquote'
    case List:
      return 'list'
    case CodeBlock:
      return 'codeBlock'
    case Table.type:
      return 'table'
    case TableRow.type:
      return 'tableRow'
    case Cell.type:
      return 'tableCell'
    case HeaderCell.type:
      return 'tableHeaderCell'
    default:
      return undefined
  }
}

/**
 * Get the attributes of a node, as its JSON form holds them.
 */
export function getNodeAttrs(node: Node): NodeJSONAttrs {
  if (node.isLeaf) {
    if (node.is(HorizontalRule)) return { marker: node.param.marker ?? null }
    if (node.is(HTMLComment)) return { content: node.param.content }
    return {}
  }
  if (node.isDoc) return { ...getDocFrontmatter(node as Plot.Doc) }
  const tag = node.tag
  if (tag.is(Heading)) return { ...tag.param }
  if (tag.is(List)) return { ...tag.param }
  if (tag.is(CodeBlock)) return { ...tag.param }
  const name = getNodeName(node)
  if (name === 'tableCell' || name === 'tableHeaderCell') {
    return { colspan: 1, rowspan: 1, colwidth: null, align: tag.mark(CellAlign) ?? null }
  }
  return {}
}

/**
 * Convert a document, or any node in it, to plain data.
 */
export function nodeToJSON(node: Node): NodeJSON {
  if (node.isLeaf) {
    if (node.isText) return { type: 'text', text: node.param as string }
    if (node.is(HorizontalRule) || node.is(HTMLComment)) {
      return { type: getNodeName(node) ?? node.name, attrs: getNodeAttrs(node) }
    }
    return { type: 'text', text: (node as Leaf).type.spec.toText?.(node) ?? '' }
  }
  const name = getNodeName(node) ?? node.name
  switch (name) {
    case 'doc':
      return withContent({ type: name, attrs: getNodeAttrs(node) }, node.content.map(nodeToJSON))
    case 'paragraph':
      return withContent({ type: name }, inlineToJSON(node))
    case 'heading':
    case 'codeBlock':
      return withContent({ type: name, attrs: getNodeAttrs(node) }, inlineToJSON(node))
    case 'list':
      return withContent({ type: name, attrs: getNodeAttrs(node) }, node.content.map(nodeToJSON))
    case 'tableCell':
    case 'tableHeaderCell':
      return cellToJSON(node)
    default:
      return withContent({ type: name }, node.content.map(nodeToJSON))
  }
}

function getJSONText(json: NodeJSON): string {
  if (json.type === 'text') return json.text ?? ''
  return json.content?.map(getJSONText).join('') ?? ''
}

/**
 * Build a node from its plain data form.
 */
export function nodeFromJSON(json: NodeJSON): Node {
  const nodes = getNodeBuilders()
  const attrs = json.attrs ?? {}
  const children = (): Node[] => json.content?.map(nodeFromJSON) ?? []
  switch (json.type as NodeName) {
    case 'doc':
      return nodes.doc(
        {
          frontmatter: (attrs.frontmatter ?? null) as Frontmatter,
          frontmatterTight: !!attrs.frontmatterTight,
        },
        ...children(),
      )
    case 'text':
      return nodes.text(json.text ?? '')
    case 'paragraph':
      return nodes.paragraph(getJSONText(json))
    case 'heading':
      return nodes.heading(attrs as Partial<MeowdownHeadingAttrs>, getJSONText(json))
    case 'blockquote':
      return nodes.blockquote(...children())
    case 'list':
      return nodes.list(normalizeListAttrs(attrs as MeowdownListAttrs), ...children())
    case 'codeBlock':
      return nodes.codeBlock(attrs as Partial<MeowdownCodeBlockAttrs>, getJSONText(json))
    case 'horizontalRule':
      return nodes.horizontalRule(attrs as MeowdownHorizontalRuleAttrs)
    case 'htmlComment':
      return nodes.htmlComment({ content: String(attrs.content ?? '') })
    case 'table':
      return nodes.table(...children())
    case 'tableRow':
      return nodes.tableRow(...children())
    case 'tableCell':
      return nodes.tableCell(attrs as MeowdownTableCellAttrs, getJSONText(json))
    case 'tableHeaderCell':
      return nodes.tableHeaderCell(attrs as MeowdownTableCellAttrs, getJSONText(json))
  }
  throw new RangeError(`[meowdown] Unknown node type in JSON: ${json.type}`)
}

/**
 * Build a document from its plain data form.
 */
export function docFromJSON(json: NodeJSON): Plot.Doc {
  if (json.type !== 'doc') throw new RangeError('[meowdown] The JSON root must be a doc node')
  return nodeFromJSON(json) as Plot.Doc
}
