import type { Plot, Schema } from 'wordgard/doc'

import { getPlotText } from '../schema/index.ts'

import { astToDoc } from './ast-to-pm.ts'

/**
 * Build one paragraph without interpreting block-opening Markdown.
 */
export function paragraphMarkdownToDoc(markdown: string, schema?: Schema): Plot.Doc {
  return astToDoc(
    {
      type: 'document',
      children: [
        {
          type: 'paragraph',
          value: markdown.replaceAll(/\r\n?/g, '\n').replaceAll(/\n[ \t]*\n+/g, '\n'),
        },
      ],
    },
    schema,
  )
}

/**
 * Flatten textblocks into one paragraph's source content.
 */
export function docToParagraphMarkdown(doc: Plot.Doc): string {
  const paragraphs: string[] = []
  doc.iterate(0, doc.length, {
    enter(node) {
      if (node.isPlot && node.isTextblock) {
        paragraphs.push(getPlotText(node))
        return false
      }
      return undefined
    },
  })
  return paragraphs.join('\n').replaceAll(/\n[ \t]*\n+/g, '\n')
}
