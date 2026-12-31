import { serializeMarkdownAst } from '@meowdown/markdown'
import type { Node } from 'wordgard/doc'

import { docToAst } from './doc-to-ast.ts'

/**
 * Options for {@link docToMarkdown}.
 */
export interface DocToMarkdownOptions {
  /**
   * Whether to serialize the doc's `frontmatter` attribute as a leading `---` block. Off by default.
   */
  frontmatter?: boolean | undefined
}

/**
 * Convert persisted editor content to Markdown through the shared block serializer.
 */
export function docToMarkdown(node: Node, options: DocToMarkdownOptions = {}): string {
  return serializeMarkdownAst(docToAst(node), options)
}
