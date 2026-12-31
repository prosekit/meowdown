import {
  parseMarkdownAst,
  serializeMarkdownAst,
  type MarkdownBlock,
  type MarkdownInline,
  type MarkdownDocument,
  type MarkdownNode,
  type MarkdownTableCell,
  type MarkdownTableRow,
  type ParseMarkdownAstOptions,
  type SerializeMarkdownAstOptions,
} from '@meowdown/markdown'
import { Leaf, Mark, type Node, type Plot, type Schema } from 'wordgard/doc'

import {
  BlockCell,
  BlockHeaderCell,
  Blockquote,
  CellAlign,
  CodeBlock,
  CodeBlockLanguage,
  Fence,
  Frontmatter,
  Heading,
  HeadingSyntax,
  HorizontalRule,
  HTMLComment,
  LineBreak,
  ListItem,
  Paragraph,
  RuleMarker,
  Table,
  TableRow,
  documentSchema,
} from './schema.ts'

export interface MarkdownToDocOptions extends ParseMarkdownAstOptions {
  schema?: Schema | undefined
}

export type DocToMarkdownOptions = SerializeMarkdownAstOptions

export function markdownToDoc(markdown: string, options: MarkdownToDocOptions = {}): Plot.Doc {
  return astToDoc(parseMarkdownAst(markdown, options), options.schema)
}

const serializedBlocks = new WeakMap<Node, MarkdownBlock>()

function cachedBlock(node: Node) {
  let block = serializedBlocks.get(node)
  if (!block) {
    block = readBlock(node)
    serializedBlocks.set(node, block)
  }
  return block
}

export function docToMarkdown(node: Node, options: DocToMarkdownOptions = {}): string {
  return serializeMarkdownAst(
    node.isPlot && node.isDoc ? readDocument(node, cachedBlock) : docToAst(node),
    options,
  )
}

export function paragraphMarkdownToDoc(
  markdown: string,
  schema: Schema = documentSchema,
): Plot.Doc {
  return schema.doc([
    Paragraph.create(
      inlineContent(markdown.replaceAll(/\r\n?/g, '\n').replaceAll(/\n[ \t]*\n+/g, '\n')),
    ),
  ])
}

export function docToParagraphMarkdown(doc: Plot): string {
  const paragraphs: string[] = []
  doc.iterate((node) => {
    if (node.isPlot && node.isTextblock) {
      paragraphs.push(node.textContent())
      return false
    }
  })
  return paragraphs.join('\n').replaceAll(/\n[ \t]*\n+/g, '\n')
}

export function inlineContent(value: string): Leaf[] {
  if (!value) return []
  if (!value.includes('\n')) return [Leaf.text(value)]
  const leaves: Leaf[] = []
  for (const [i, line] of value.split('\n').entries()) {
    if (i) leaves.push(LineBreak)
    if (line) leaves.push(Leaf.text(line))
  }
  return leaves
}

export function astToDoc(node: MarkdownDocument, schema?: Schema): Plot.Doc
export function astToDoc(node: MarkdownNode, schema?: Schema): Node
export function astToDoc(node: MarkdownNode, schema: Schema = documentSchema): Node {
  if (node.type !== 'document') return buildNode(node)
  const content = node.children.map(buildNode)
  if (node.frontmatter != null)
    content.unshift(
      Frontmatter.of({ frontmatter: node.frontmatter, frontmatterTight: node.frontmatterTight }),
    )
  return schema.doc(content)
}

function buildNode(node: Exclude<MarkdownNode, MarkdownDocument>): Node {
  switch (node.type) {
    case 'paragraph':
      return Paragraph.create(inlineContent(node.value))
    case 'heading': {
      const { level, setextUnderline, closingHashes } = node
      const marks =
        setextUnderline != null || closingHashes != null
          ? [HeadingSyntax.of({ setextUnderline, closingHashes })]
          : Mark.none
      return Heading.of(level, marks).create(inlineContent(node.value))
    }
    case 'blockquote':
      return Blockquote.create(node.children.map(buildNode))
    case 'listItem': {
      const { kind, checked, collapsed, order, marker, taskMarker, markerGap } = node
      return ListItem.of({ kind, checked, collapsed, order, marker, taskMarker, markerGap }).create(
        node.children.map(buildNode),
      )
    }
    case 'codeBlock': {
      const { language, fenceLength, fenceStyle } = node
      let marks = language ? [CodeBlockLanguage.of(language)] : Mark.none
      if (fenceLength != null || fenceStyle != null)
        marks = Fence.of({ fenceLength, fenceStyle }).addToSet(marks)
      return CodeBlock.withMarks(marks).create(node.value ? [Leaf.text(node.value)] : [])
    }
    case 'horizontalRule':
      return node.marker == null
        ? HorizontalRule
        : HorizontalRule.withMarks([RuleMarker.of(node.marker)])
    case 'htmlComment':
      return HTMLComment.of(node.value)
    case 'table':
      return Table.create(node.children.map(buildNode))
    case 'tableRow':
      return TableRow.create(node.children.map(buildNode))
    case 'tableCell': {
      const cell = node.header ? BlockHeaderCell : BlockCell
      return (node.align ? cell.withMarks([CellAlign.of(node.align)]) : cell).create(
        node.children.map(buildNode),
      )
    }
    case 'text':
      return Leaf.text(node.value)
    case 'ignored':
      throw new Error('Cannot reconstruct an unsupported editor node from Markdown')
  }
}

export function docToAst(node: Plot.Doc): MarkdownDocument
export function docToAst(node: Node): MarkdownNode
export function docToAst(node: Node): MarkdownNode {
  if (node.isPlot && node.isDoc) return readDocument(node, readBlock)
  if (node.type === TableRow.type) return readRow(node)
  if (node.type === BlockCell.type || node.type === BlockHeaderCell.type) return readCell(node)
  return readBlock(node)
}

function readDocument(doc: Plot, convert: (node: Node) => MarkdownBlock): MarkdownDocument {
  const first = doc.firstChild
  if (first?.isLeaf && first.is(Frontmatter)) {
    return { type: 'document', ...first.param, children: doc.content.slice(1).map(convert) }
  }
  return { type: 'document', children: doc.content.map(convert) }
}

function readBlock(node: Node): MarkdownBlock {
  if (node.isLeaf) {
    if (node.is(Leaf.Text)) return { type: 'text', value: node.param }
    if (node.is(HTMLComment)) return { type: 'htmlComment', value: node.param }
    if (node.type === HorizontalRule.type)
      return { type: 'horizontalRule', marker: node.mark(RuleMarker) }
    return { type: 'ignored', value: '', hasContent: false }
  }
  switch (node.type) {
    case Paragraph.type:
      return { type: 'paragraph', ...readInline(node) }
    case Heading:
      return {
        type: 'heading',
        level: node.tag.param as number,
        ...node.mark(HeadingSyntax),
        ...readInline(node),
      }
    case Blockquote.type:
      return { type: 'blockquote', children: node.content.map(readBlock) }
    case ListItem: {
      if (!node.tag.is(ListItem)) throw new Error('Expected a list item')
      return { type: 'listItem', ...node.tag.param, children: node.content.map(readBlock) }
    }
    case CodeBlock.type:
      return {
        type: 'codeBlock',
        language: node.mark(CodeBlockLanguage) ?? '',
        ...node.mark(Fence),
        value: node.textContent(),
      }
    case Table.type:
      return { type: 'table', children: node.content.map(readRow) }
    default:
      return { type: 'ignored', value: node.textContent(), hasContent: node.contentLength > 0 }
  }
}

function readInline(node: Plot): MarkdownInline {
  const first = node.firstChild
  if (!first) return { value: '' }
  if (node.content.length === 1 && first.isLeaf && first.is(Leaf.Text))
    return { value: first.param }
  if (
    node.content.every(
      (child) => child.marks.length === 0 && (child.type === LineBreak.type || child.isText),
    )
  )
    return { value: node.textContent() }
  const chunks = node.content.map((child) => {
    if (child.isLeaf && child.is(Leaf.Text)) return child.param
    if (child.type === LineBreak.type) return '\n'
    return undefined
  })
  const value = chunks.join('')
  return { value, segments: { value, chunks, textContent: node.textContent() } }
}

function readRow(node: Node): MarkdownTableRow {
  if (!node.isPlot || node.type !== TableRow.type) throw new Error('Expected a table row')
  return { type: 'tableRow', children: node.content.map(readCell) }
}

function readCell(node: Node): MarkdownTableCell {
  if (!node.isPlot) throw new Error('Expected a table cell')
  return {
    type: 'tableCell',
    header: node.type === BlockHeaderCell.type,
    align: node.mark(CellAlign),
    children: node.content.map(readBlock),
  }
}
