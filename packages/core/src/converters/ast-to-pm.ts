import type { MarkdownNode } from '@meowdown/markdown'
import type { Node, Plot, Schema } from 'wordgard/doc'

import {
  Cell,
  getMeowdownSchema,
  HeaderCell,
  MeowdownBlockquote,
  MeowdownCodeBlock,
  MeowdownFrontmatter,
  MeowdownHeading,
  MeowdownHorizontalRule,
  MeowdownHTMLComment,
  MeowdownList,
  MeowdownParagraph,
  Table,
  TableCellAlign,
  TableRow,
  textToInlineLeaves,
} from '../schema/index.ts'

/**
 * Build Wordgard document nodes from a Markdown AST; Markdown inline syntax remains literal text.
 */
export function astToDoc(node: MarkdownNode, schema: Schema = getMeowdownSchema()): Plot.Doc {
  if (node.type !== 'document') {
    throw new Error(`Expected document root, got ${node.type}`)
  }
  const children = node.children.map((child) => astNodeToWg(child))
  if (node.frontmatter != null) {
    children.unshift(
      MeowdownFrontmatter.of({
        frontmatter: node.frontmatter,
        frontmatterTight: !!node.frontmatterTight,
      }),
    )
  }
  return schema.doc(children)
}

export function astNodeToWg(node: MarkdownNode): Node {
  switch (node.type) {
    case 'document':
      return astToDoc(node)
    case 'paragraph':
      return MeowdownParagraph.create(textToInlineLeaves(node.value))
    case 'heading':
      return MeowdownHeading.of({
        level: node.level,
        setextUnderline: node.setextUnderline ?? null,
        closingHashes: node.closingHashes ?? null,
      }).create(textToInlineLeaves(node.value))
    case 'blockquote':
      return MeowdownBlockquote.create(node.children.map(astNodeToWg))
    case 'listItem':
      return MeowdownList.of({
        kind: node.kind,
        order: node.order ?? null,
        checked: node.checked,
        collapsed: node.collapsed,
        marker: node.marker ?? null,
        taskMarker: node.taskMarker ?? null,
        markerGap: node.markerGap ?? 1,
      }).create(node.children.map(astNodeToWg))
    case 'codeBlock':
      return MeowdownCodeBlock.of({
        language: node.language,
        fenceStyle: node.fenceStyle ?? null,
        fenceLength: node.fenceLength ?? null,
      }).create(textToInlineLeaves(node.value))
    case 'horizontalRule':
      return MeowdownHorizontalRule.of({ marker: node.marker ?? null })
    case 'htmlComment':
      return MeowdownHTMLComment.of({ content: node.value })
    case 'table':
      return Table.create(node.children.map(astNodeToWg))
    case 'tableRow':
      return TableRow.create(node.children.map(astNodeToWg))
    case 'tableCell': {
      // GFM table cells hold inline content directly in Wordgard (`cellContent: 'inline'`).
      const inlineText = node.children
        .map((child) => (child.type === 'paragraph' ? child.value : ''))
        .join('\n')
      const leaves = textToInlineLeaves(inlineText)
      const baseTag = node.header ? HeaderCell : Cell
      const tag = node.align ? baseTag.withMarks([TableCellAlign.of(node.align)]) : baseTag
      return tag.create(leaves)
    }
    case 'text': {
      const leaves = textToInlineLeaves(node.value)
      if (leaves.length === 1) return leaves[0]
      return MeowdownParagraph.create(leaves)
    }
    case 'ignored':
      throw new Error('Cannot reconstruct an unsupported editor node from Markdown')
  }
}
