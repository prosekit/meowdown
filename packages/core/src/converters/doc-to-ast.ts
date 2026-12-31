import type {
  MarkdownBlock,
  MarkdownDocument,
  MarkdownInline,
  MarkdownNode,
  MarkdownTable,
  MarkdownTableCell,
  MarkdownTableRow,
} from '@meowdown/markdown'
import type { Leaf, Mark, Node, Plot } from 'wordgard/doc'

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
  LineBreak,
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

function readLeaf(leaf: Leaf): MarkdownBlock {
  if (leaf.is(HorizontalRule)) {
    return { type: 'horizontalRule', marker: leaf.param.marker ?? undefined }
  }
  if (leaf.is(HTMLComment)) return { type: 'htmlComment', value: leaf.param.content }
  if (leaf.isText) return { type: 'text', value: leaf.param as string }
  return { type: 'ignored', value: '', hasContent: false }
}

function readBlock(node: Node): MarkdownBlock {
  if (node.isLeaf) return readLeaf(node)
  const tag = node.tag
  if (tag.is(Paragraph.type)) {
    const inline = readInline(node)
    return { type: 'paragraph', value: inline.value, segments: inline.segments }
  }
  if (tag.is(Heading)) {
    const attrs = tag.param
    const inline = readInline(node)
    return {
      type: 'heading',
      level: attrs.level,
      setextUnderline: attrs.setextUnderline ?? undefined,
      closingHashes: attrs.closingHashes ?? undefined,
      value: inline.value,
      segments: inline.segments,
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

function isSameMarkSet(left: Mark.Set, right: Mark.Set): boolean {
  if (left.length !== right.length) return false
  for (let i = 0; i < left.length; i++) {
    if (!left[i].eq(right[i])) return false
  }
  return true
}

function readInline(node: Plot): Pick<MarkdownInline, 'value' | 'segments'> {
  const chunks: Array<string | undefined> = []
  let value = ''
  let previousMarks: Mark.Set | undefined
  for (const child of node.content) {
    const text = child.isText
      ? (child.param as string)
      : child.is(LineBreak.type)
        ? '\n'
        : undefined
    if (text == null) {
      previousMarks = undefined
      chunks.push(undefined)
      continue
    }
    value += text
    if (previousMarks && isSameMarkSet(previousMarks, child.marks)) {
      chunks[chunks.length - 1] += text
    } else {
      chunks.push(text)
    }
    previousMarks = child.marks
  }
  if (chunks.length === 0 || (chunks.length === 1 && chunks[0] != null)) {
    return { value, segments: undefined }
  }
  return { value, segments: { value, chunks, textContent: node.textContent() } }
}
