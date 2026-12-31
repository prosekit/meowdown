import { ChangeSet } from 'wordgard/doc'
import type { GardState } from 'wordgard/state'

import { docToMarkdown } from '../converters/pm-to-md.ts'
import { MeowdownParagraph } from '../schema/index.ts'

/**
 * The current selection as Markdown: block structure (list markers, headings,
 * blockquotes) is serialized, and inline Markdown syntax is already literal
 * text in the document.
 */
export function getSelectedText(state: GardState): string {
  const { selection } = state
  if (selection.empty) return ''
  try {
    const slice = selection.toSlice(state.doc)
    const emptyDoc = state.schema.doc([MeowdownParagraph.create()])
    const doc = ChangeSet.create(emptyDoc, {
      from: 0,
      to: emptyDoc.length,
      fit: slice,
    }).apply(emptyDoc)
    return docToMarkdown(doc).replace(/\n+$/, '')
  } catch {
    return state.doc.textContent({
      from: selection.from,
      to: selection.to,
      blockSeparator: '\n\n',
    })
  }
}
