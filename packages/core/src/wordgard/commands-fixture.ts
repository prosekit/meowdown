import { Leaf, type Node, type Plot } from 'wordgard/doc'

import { inlineContent } from './converters.ts'
import {
  documentSchema,
  Paragraph,
  CodeBlock,
  CodeBlockLanguage,
  Heading,
  ListItem,
  type ListItemAttrs,
  Table,
  TableRow,
  BlockCell,
  BlockHeaderCell,
  Blockquote,
  HorizontalRule,
  RuleMarker,
  HTMLComment,
} from './schema.ts'

export const positions = new WeakMap<Plot, { anchor?: number; head?: number }>()

function textblock(tag: Plot.Tag, text = '') {
  const marks: { anchor?: number; head?: number } = {}
  const content = text.replaceAll(/<[ab]>/g, (marker: string, offset: number) => {
    const removed = marks.anchor != null || marks.head != null ? 3 : 0
    marks[marker === '<a>' ? 'anchor' : 'head'] = offset - removed
    return ''
  })
  const node = tag.create(
    tag.type === CodeBlock.type ? (content ? [Leaf.text(content)] : []) : inlineContent(content),
  )
  positions.set(node, marks)
  return node
}

export const nodes = {
  doc: (...children: Node[]) => documentSchema.doc(children),
  paragraph: (text = '') => textblock(Paragraph, text),
  heading: ({ level }: { level: number }, text: string) => textblock(Heading.of(level), text),
  codeBlock: (first: string | { language: string }, text = '') => {
    return typeof first === 'string'
      ? textblock(CodeBlock, first)
      : textblock(CodeBlock.withMarks([CodeBlockLanguage.of(first.language)]), text)
  },
  list: (attrs: Pick<ListItemAttrs, 'kind'> & Partial<ListItemAttrs>, ...children: Node[]) => {
    return ListItem.of({ checked: false, collapsed: false, ...attrs }).create(children)
  },
  blockquote: (...children: Node[]) => Blockquote.create(children),
  table: (...children: Node[]) => Table.create(children),
  tableRow: (...children: Node[]) => TableRow.create(children),
  tableCell: (...children: Node[]) => BlockCell.create(children),
  tableHeaderCell: (...children: Node[]) => BlockHeaderCell.create(children),
  horizontalRule: (attrs?: { marker: string }) => {
    return attrs ? HorizontalRule.withMarks([RuleMarker.of(attrs.marker)]) : HorizontalRule
  },
  htmlComment: ({ content }: { content: string }) => HTMLComment.of(content),
}
