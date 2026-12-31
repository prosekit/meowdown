import type {
  MarkdownBlock,
  MarkdownDocument,
  MarkdownInline,
  MarkdownNode,
  MarkdownTable,
  MarkdownTableCell,
  MarkdownTableRow,
} from '@meowdown/markdown'
import type { Node, Plot } from 'wordgard/doc'

import { isNodeOfType } from '../extensions/node-names.ts'
import {
  getDocFrontmatter,
  getPlotText,
  getTableCellAlign,
  isLineBreakLeaf,
  isTextLeaf,
  MeowdownFrontmatter,
  type MeowdownCodeBlockParam,
  type MeowdownHeadingParam,
  type MeowdownHorizontalRuleParam,
  type MeowdownHTMLCommentParam,
  type MeowdownListParam,
} from '../schema/index.ts'

/**
 * Read persisted block data from a Wordgard document node.
 */
export function docToAst(node: Node): MarkdownNode {
  if (isNodeOfType(node, 'doc')) {
    const doc = node as Plot.Doc
    const { frontmatter, frontmatterTight } = getDocFrontmatter(doc)
    const first = doc.content[0]
    const blocks =
      first && first.isLeaf && first.type === MeowdownFrontmatter
        ? doc.content.slice(1).map(readBlock)
        : readBlocks(doc)
    return {
      type: 'document',
      frontmatter: frontmatter ?? undefined,
      frontmatterTight: frontmatterTight ? true : undefined,
      children: blocks,
    } satisfies MarkdownDocument
  }
  if (isNodeOfType(node, 'tableRow')) return readTableRow(node as Plot)
  if (isNodeOfType(node, 'tableCell') || isNodeOfType(node, 'tableHeaderCell')) {
    return readTableCell(node as Plot)
  }
  return readBlock(node)
}

function readBlocks(plot: Plot): MarkdownBlock[] {
  return plot.content.map(readBlock)
}

function readBlock(node: Node): MarkdownBlock {
  if (isNodeOfType(node, 'paragraph')) {
    const inline = readInline(node as Plot)
    return { type: 'paragraph', value: inline.value, segments: inline.segments }
  }
  if (isNodeOfType(node, 'heading')) {
    const plot = node as Plot
    const param = plot.tag.param as MeowdownHeadingParam
    const inline = readInline(plot)
    return {
      type: 'heading',
      level: param.level,
      setextUnderline: param.setextUnderline ?? undefined,
      closingHashes: param.closingHashes ?? undefined,
      value: inline.value,
      segments: inline.segments,
    }
  }
  if (isNodeOfType(node, 'blockquote')) {
    return { type: 'blockquote', children: readBlocks(node as Plot) }
  }
  if (isNodeOfType(node, 'list')) {
    const plot = node as Plot
    const param = plot.tag.param as MeowdownListParam
    return {
      type: 'listItem',
      kind: param.kind === 'ordered' || param.kind === 'task' ? param.kind : 'bullet',
      order: param.order ?? undefined,
      checked: !!param.checked,
      collapsed: !!param.collapsed,
      marker: param.marker ?? undefined,
      taskMarker: param.taskMarker ?? undefined,
      markerGap: param.markerGap,
      children: readBlocks(plot),
    }
  }
  if (isNodeOfType(node, 'codeBlock')) {
    const plot = node as Plot
    const param = plot.tag.param as MeowdownCodeBlockParam
    return {
      type: 'codeBlock',
      language: param.language || '',
      fenceStyle: param.fenceStyle ?? undefined,
      fenceLength: param.fenceLength ?? undefined,
      value: getPlotText(plot),
    }
  }
  if (isNodeOfType(node, 'horizontalRule') && node.isLeaf) {
    const param = node.param as MeowdownHorizontalRuleParam
    return {
      type: 'horizontalRule',
      marker: param.marker ?? undefined,
    }
  }
  if (isNodeOfType(node, 'htmlComment') && node.isLeaf) {
    const param = node.param as MeowdownHTMLCommentParam
    return {
      type: 'htmlComment',
      value: param.content,
    }
  }
  if (isNodeOfType(node, 'table')) {
    return readTable(node as Plot)
  }
  if (isTextLeaf(node)) {
    return { type: 'text', value: node.param }
  }
  if (node.isPlot) {
    return { type: 'ignored', value: getPlotText(node), hasContent: node.content.length > 0 }
  }
  return { type: 'ignored', value: '', hasContent: false }
}

function readInline(plot: Plot): MarkdownInline {
  const content = plot.content
  const count = content.length
  if (count === 0) return { value: '', segments: undefined }

  const first = content[0]
  if (count === 1 && isTextLeaf(first)) {
    return { value: first.param, segments: undefined }
  }

  let value = ''
  const chunks: Array<string | undefined> = []
  let hasAtom = false
  let hasDifferentMarks = false
  let prevMarks = isTextLeaf(first) ? first.marks : undefined

  for (let i = 0; i < count; i++) {
    const child = content[i]
    if (isTextLeaf(child)) {
      value += child.param
      if (
        chunks.length > 0 &&
        typeof chunks[chunks.length - 1] === 'string' &&
        prevMarks != null &&
        prevMarks.length === child.marks.length &&
        prevMarks.every((m, idx) => m.eq(child.marks[idx]))
      ) {
        chunks[chunks.length - 1] = `${chunks[chunks.length - 1]}${child.param}`
      } else {
        if (chunks.length > 0) hasDifferentMarks = true
        chunks.push(child.param)
      }
      prevMarks = child.marks
    } else if (isLineBreakLeaf(child)) {
      value += '\n'
      if (chunks.length > 0 && typeof chunks[chunks.length - 1] === 'string') {
        chunks[chunks.length - 1] = `${chunks[chunks.length - 1]}\n`
      } else {
        chunks.push('\n')
      }
    } else {
      hasAtom = true
      chunks.push(undefined)
      prevMarks = undefined
    }
  }

  if (!hasAtom && !hasDifferentMarks) {
    return { value, segments: undefined }
  }

  return {
    value,
    segments: {
      value,
      chunks,
      textContent: hasAtom ? plot.textContent() : undefined,
    },
  }
}

function readTable(plot: Plot): MarkdownTable {
  return {
    type: 'table',
    children: plot.content.map((row) => readTableRow(row as Plot)),
  }
}

function readTableRow(plot: Plot): MarkdownTableRow {
  return {
    type: 'tableRow',
    children: plot.content.map((cell) => readTableCell(cell as Plot)),
  }
}

function readTableCell(plot: Plot): MarkdownTableCell {
  const inline = readInline(plot)
  return {
    type: 'tableCell',
    header: isNodeOfType(plot, 'tableHeaderCell'),
    align: getTableCellAlign(plot) ?? undefined,
    children: [{ type: 'paragraph', value: inline.value, segments: inline.segments }],
  }
}
