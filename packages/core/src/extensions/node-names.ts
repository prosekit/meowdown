import type { Node } from 'wordgard/doc'

export const NODE_NAMES = [
  'doc',
  'text',
  'lineBreak',
  'paragraph',
  'heading',
  'blockquote',
  'list',
  'codeBlock',
  'horizontalRule',
  'htmlComment',
  'table',
  'tableRow',
  'tableCell',
  'tableHeaderCell',
] as const

export type NodeName = (typeof NODE_NAMES)[number]

const WG_TYPE_NAME_MAP: Record<NodeName, string> = {
  doc: 'Doc',
  text: 'Text',
  lineBreak: 'LineBreak',
  paragraph: 'paragraph',
  heading: 'heading',
  blockquote: 'blockquote',
  list: 'list',
  codeBlock: 'codeBlock',
  horizontalRule: 'horizontalRule',
  htmlComment: 'htmlComment',
  table: 'Table',
  tableRow: 'TableRow',
  tableCell: 'Cell',
  tableHeaderCell: 'HeaderCell',
}

export function isNodeOfType(node: Node, name: NodeName): boolean {
  return node.type.name === WG_TYPE_NAME_MAP[name]
}
