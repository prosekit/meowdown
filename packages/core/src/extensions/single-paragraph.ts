import type { Plot } from 'wordgard/doc'
import { GardState, Transaction } from 'wordgard/state'

import { docToParagraphMarkdown, paragraphMarkdownToDoc } from '../converters/paragraph.ts'

import { getEditorConfig } from './editor-config.ts'
import { isNodeOfType } from './node-names.ts'

/**
 * Whether the editor holds one paragraph of inline Markdown (the
 * `singleParagraph` editor config option).
 */
export function isSingleParagraph(state: GardState): boolean {
  return !!getEditorConfig(state).singleParagraph
}

function isFlat(doc: Plot.Doc, markdown: string): boolean {
  if (doc.content.length !== 1) return false
  const [block] = doc.content
  return block.isPlot && isNodeOfType(block, 'paragraph') && block.textContent() === markdown
}

function flattenDocument(transaction: Transaction): Transaction.Spec | null {
  if (!transaction.docChanged || !isSingleParagraph(transaction.startState)) return null
  const { newDoc, newSelection } = transaction
  const markdown = docToParagraphMarkdown(newDoc)
  if (isFlat(newDoc, markdown)) return null
  const doc = paragraphMarkdownToDoc(markdown)
  const position = Math.max(1, Math.min(newSelection.head, doc.contentLength - 1))
  return {
    changes: { from: 0, to: newDoc.contentLength, insert: doc.content },
    selection: { anchor: position },
    sequential: true,
  }
}

/**
 * Keep the document to one paragraph while `singleParagraph` is set. Input
 * rules and enter rules that open a block stay inert on their own (see
 * `block-rule.ts`); this flattens what still arrives as blocks, such as a
 * paste or a command, into paragraph text separated by soft lines.
 */
export function defineSingleParagraph(): GardState.Extension {
  return GardState.prec.highest(
    Transaction.extender.of((transaction) => {
      // A throw here would fail the whole dispatch, and text the browser
      // already inserted would never reach the editor state.
      try {
        return flattenDocument(transaction)
      } catch (error) {
        reportError(error)
        return null
      }
    }),
  )
}
