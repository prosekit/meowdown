import type { Command } from 'wordgard/command'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap, Priority, withPriority } from '../editor.ts'
import { MeowdownParagraph } from '../schema/index.ts'

/**
 * Claim Backspace only when the selection is an empty caret in an empty
 * paragraph that is the document's first block and has a block after it.
 * Delete that paragraph and leave the following block as it is.
 */
const deleteEmptyFirstBlock: Command.Pure = ({ state }) => {
  if (!state.selection.isCursor) {
    return false
  }
  const pos = state.sel.from
  if (pos.depth !== 1) {
    return false
  }
  const block = pos.parent
  if (block.index !== 0) {
    return false
  }
  if (block.type !== MeowdownParagraph.type || block.node.contentLength > 0) {
    return false
  }
  if (state.doc.content.length < 2) {
    return false
  }
  return {
    changes: { from: 0, to: block.after },
    selection: (cx) => GardSelection.atStart(cx),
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
  return withPriority(
    defineKeymap({
      Backspace: (wg) => (!enabled || enabled(wg.state)) && deleteEmptyFirstBlock(wg, null),
    }),
    Priority.lowest,
  )
}
