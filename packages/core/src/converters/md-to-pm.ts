import { parseMarkdownAst } from '@meowdown/markdown'
import type { Plot, Schema } from 'wordgard/doc'

import { astToDoc } from './ast-to-pm.ts'

export interface MarkdownToDocOptions {
  /**
   * Schema to build the document with. Defaults to the shared Meowdown schema.
   */
  schema?: Schema | undefined

  /**
   * Whether to peel a leading `---` frontmatter block onto the doc's frontmatter mark. Off by default.
   */
  frontmatter?: boolean | undefined
}

/**
 * Convert a markdown string into a Wordgard document node.
 */
export function markdownToDoc(markdown: string, options: MarkdownToDocOptions = {}): Plot.Doc {
  return astToDoc(parseMarkdownAst(markdown, options), options.schema)
}
