import type { Node } from 'wordgard/doc'

import { getNodeName } from './doc-json.ts'

/**
 * Every node name the editor schema knows about.
 */
export const NODE_NAMES = [
  'doc',
  'text',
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

export function isNodeOfType(node: Node, name: NodeName): boolean {
  return getNodeName(node) === name
}
