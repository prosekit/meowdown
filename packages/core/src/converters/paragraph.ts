import type { Plot } from 'wordgard/doc'

import { getNodeBuilders, type NodeBuilders } from '../extensions/builders.ts'

import { astToDoc } from './ast-to-doc.ts'

/**
 * Build one paragraph without interpreting block-opening Markdown.
 */
export function paragraphMarkdownToDoc(
  markdown: string,
  nodes: NodeBuilders = getNodeBuilders(),
): Plot.Doc {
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
    nodes,
  ) as Plot.Doc
}

/**
 * Flatten textblocks into one paragraph's source content.
 */
export function docToParagraphMarkdown(doc: Plot): string {
  const paragraphs: string[] = []
  doc.iterate((node) => {
    if (!node.isPlot || !node.isTextblock) return true
    paragraphs.push(node.textContent())
    return false
  })
  return paragraphs.join('\n').replaceAll(/\n[ \t]*\n+/g, '\n')
}
