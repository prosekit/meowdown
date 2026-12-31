import type { GardState } from 'wordgard/state'

import { docToMarkdown } from '../converters/doc-to-md.ts'
import { sliceSelection } from '../extensions/clipboard-slice.ts'
import { getSharedSchema } from '../extensions/schema.ts'

/**
 * The current selection as Markdown: block structure (list markers, headings,
 * blockquotes) is serialized, and inline Markdown syntax is already literal
 * text in the document. A selection inside one paragraph comes back as its
 * bare text; a multi-block selection keeps its block markers, so downstream
 * consumers (e.g. an AI prompt) see the same Markdown the user would.
 */
export function getSelectedText(state: GardState): string {
  const { selection } = state
  if (selection.empty) return ''
  const { content } = sliceSelection(state)
  try {
    const doc = getSharedSchema().doc(content)
    return docToMarkdown(doc).replace(/\n+$/, '')
  } catch {
    // Content the doc type cannot hold (e.g. a bare table row) falls back
    // to plain text with block boundaries as blank lines.
    return state.doc.textContent({
      from: selection.from,
      to: selection.to,
      blockSeparator: '\n\n',
    })
  }
}
