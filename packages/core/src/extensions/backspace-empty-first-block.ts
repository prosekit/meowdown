import { Command, deleteUnit } from 'wordgard/command'
import { GardSelection, GardState, type Transaction } from 'wordgard/state'

import { HorizontalRule, Paragraph } from './schema.ts'

/**
 * Claim Backspace only when the selection is an empty caret in an empty
 * paragraph that is the document's first block and has a block after it.
 * Delete that paragraph and leave the following block as it is.
 */
function deleteEmptyFirstBlock(state: GardState): Transaction.Spec | false {
  if (state.readOnly || !state.selection.isCursor) return false
  const [first, second] = state.doc.content
  // The only block in the document has nothing to move up.
  if (!second || !first.isPlot || first.type !== Paragraph.type || first.contentLength > 0) {
    return false
  }
  if (state.sel.head.textblockParent?.before !== 0) return false
  return {
    changes: { from: 0, to: first.length },
    // The caret lands at the start of the new first block, or selects it when
    // it holds no caret position (a horizontal rule).
    selection: (context) => {
      return second.type === HorizontalRule
        ? GardSelection.node(0, second)
        : GardSelection.atStart(context)
    },
    scrollIntoView: true,
    userEvent: 'delete.backward',
  }
}

/**
 * Nothing sits before the document's first block, so Backspace in an empty
 * first paragraph has nothing to join and does nothing. When this extension is
 * applied, that Backspace deletes the empty paragraph instead, and the rest of
 * the document moves up one line.
 */
export function defineBackspaceEmptyFirstBlock(
  enabled?: (state: GardState) => boolean,
): GardState.Extension {
  // Runs after the Backspace handlers with a default precedence.
  return GardState.prec.low(
    Command.handler(deleteUnit, ({ state }, direction) => {
      if (direction !== 'backward' || (enabled && !enabled(state))) return false
      return deleteEmptyFirstBlock(state)
    }),
  )
}
