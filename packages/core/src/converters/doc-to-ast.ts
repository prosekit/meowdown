import type {
  MarkdownBlock,
  MarkdownDocument,
  MarkdownNode,
  MarkdownTable,
  MarkdownTableCell,
  MarkdownTableRow,
} from '@meowdown/markdown'
import type { Node, Plot } from 'wordgard/doc'

import { getDocFrontmatter } from '../extensions/frontmatter.ts'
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
} from '../extensions/schema.ts'

/**
 * Read persisted block data. Editor marks do not add Markdown delimiters.
 */
export function docToAst(node: Node): MarkdownNode {
  if (node.isPlot) {
    if (node.isDoc) {
      const { frontmatter, frontmatterTight } = getDocFrontmatter(node as Plot.Doc)
      return {
        type: 'document',
        frontmatter: frontmatter ?? undefined,
        frontmatterTight: frontmatterTight ? true : undefined,
        children: readBlocks(node),
      } satisfies MarkdownDocument
    }
    if (node.type === TableRow.type) return readTableRow(node)
    if (node.type === Cell.type || node.type === HeaderCell.type) return readTableCell(node)
  }
  return readBlock(node)
}

function readBlocks(node: Plot): MarkdownBlock[] {
  return node.content.map(readBlock)
}

function readBlock(node: Node): MarkdownBlock {
  if (node.isLeaf) {
    if (node.is(HorizontalRule)) {
      return { type: 'horizontalRule', marker: node.param.marker ?? undefined }
    }
    if (node.is(HTMLComment)) return { type: 'htmlComment', value: node.param.content }
    if (node.isText) return { type: 'text', value: node.param as string }
    return { type: 'ignored', value: '', hasContent: false }
  }
  const tag = node.tag
  if (tag.is(Paragraph.type)) {
    return { type: 'paragraph', value: node.textContent(), segments: undefined }
  }
  if (tag.is(Heading)) {
    const attrs = tag.param
    return {
      type: 'heading',
      level: attrs.level,
      setextUnderline: attrs.setextUnderline ?? undefined,
      closingHashes: attrs.closingHashes ?? undefined,
      value: node.textContent(),
      segments: undefined,
    }
  }
  if (tag.is(List)) {
    const attrs = tag.param
    return {
      type: 'listItem',
      kind: attrs.kind === 'ordered' || attrs.kind === 'task' ? attrs.kind : 'bullet',
      order: attrs.order ?? undefined,
      checked: !!attrs.checked,
      collapsed: !!attrs.collapsed,
      marker: attrs.marker ?? undefined,
      taskMarker: attrs.taskMarker ?? undefined,
      markerGap: attrs.markerGap,
      children: readBlocks(node),
    }
  }
  if (tag.is(Blockquote.type)) return { type: 'blockquote', children: readBlocks(node) }
  if (tag.is(CodeBlock)) {
    const attrs = tag.param
    return {
      type: 'codeBlock',
      language: attrs.language || '',
      fenceStyle: attrs.fenceStyle ?? undefined,
      fenceLength: attrs.fenceLength ?? undefined,
      value: node.textContent(),
    }
  }
  if (tag.is(Table.type)) return readTable(node)
  return { type: 'ignored', value: node.textContent(), hasContent: node.contentLength > 0 }
}

function readTable(node: Plot): MarkdownTable {
  return {
    type: 'table',
    children: node.content.map((row) => readTableRow(row as Plot)),
  }
}

function readTableRow(node: Plot): MarkdownTableRow {
  return {
    type: 'tableRow',
    children: node.content.map((cell) => readTableCell(cell as Plot)),
  }
}

function readTableCell(node: Plot): MarkdownTableCell {
  return {
    type: 'tableCell',
    header: node.type === HeaderCell.type,
    align: node.tag.mark(CellAlign) ?? undefined,
    children: [{ type: 'paragraph', value: node.textContent(), segments: undefined }],
  }
}
