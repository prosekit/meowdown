import { GardSelection, Transaction, type GardState } from 'wordgard/state'

import { docToParagraphMarkdown, paragraphMarkdownToDoc } from '../converters/paragraph.ts'
import { Priority, withPriority } from '../editor.ts'
import { MeowdownParagraph, getPlotText } from '../schema/index.ts'

import { getEditorConfig } from './editor-config-getter.ts'

/**
 * Whether the editor holds one paragraph of inline Markdown (the
 * `singleParagraph` editor config option).
 */
export function isSingleParagraph(state: GardState): boolean {
  return !!getEditorConfig(state).singleParagraph
}

/**
 * Keep the document to one paragraph while `singleParagraph` is set. Input
 * rules and enter rules that open a block stay inert on their own (see
 * `block-rule.ts`); this flattens what still arrives as blocks, such as a
 * paste or a command, into paragraph text separated by soft lines.
 */
export function defineSingleParagraph(): GardState.Extension {
  return withPriority(
    Transaction.appender.of((transactions, state): Transaction.Spec | null => {
      if (!isSingleParagraph(state)) return null
      if (!transactions.some((tr) => tr.docChanged)) return null
      const markdown = docToParagraphMarkdown(state.doc)
      const first = state.doc.content[0]
      if (
        state.doc.content.length === 1 &&
        first &&
        first.isPlot &&
        first.type === MeowdownParagraph.type &&
        getPlotText(first) === markdown
      ) {
        return null
      }
      const doc = paragraphMarkdownToDoc(markdown, state.schema)
      const position = Math.max(1, Math.min(state.selection.head, doc.length - 1))
      return {
        changes: { from: 0, to: state.doc.length, insert: doc.content },
        selection: GardSelection.cursor(position),
      }
    }),
    Priority.highest,
  )
}
