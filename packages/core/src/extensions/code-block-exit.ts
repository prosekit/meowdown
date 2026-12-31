import type { Command } from 'wordgard/command'
import { Node } from 'wordgard/doc'
import { GardSelection, type GardState } from 'wordgard/state'

import { defineKeymap } from '../editor.ts'
import { MeowdownParagraph } from '../schema/index.ts'

/**
 * With the caret at the end of a code block, move it into the block below when
 * that block is an empty paragraph, and into a new default block otherwise.
 */
export const exitCodeBlockAtEnd: Command.Pure = ({ state }) => {
  if (!state.selection.isCursor) {
    return false
  }

  const head = state.sel.head
  const block = head.textblockParent
  if (!block || !block.type.hasRole(Node.Role.Code) || head.pos !== block.end) {
    return false
  }

  const after = block.after
  const next = block.nextSibling
  if (next && next.isPlot && next.type === MeowdownParagraph.type && next.contentLength === 0) {
    return {
      selection: GardSelection.cursor(after + 1),
      scrollIntoView: true,
    }
  }

  if (!block.parent || !state.schema.canContain(block.parent.type, MeowdownParagraph.type)) {
    return false
  }

  const para = MeowdownParagraph.create()
  return {
    changes: { from: after, to: after, insert: [para] },
    selection: GardSelection.cursor(after + 1),
    scrollIntoView: true,
    userEvent: 'insert',
  }
}

export function defineCodeBlockExitKeymap(): GardState.Extension {
  return defineKeymap({
    'Mod-Enter': (wg) => exitCodeBlockAtEnd(wg, null),
    ArrowDown: (wg) => {
      const { state } = wg
      if (!state.selection.isCursor) return false
      const head = state.sel.head
      const block = head.textblockParent
      if (!block || !block.type.hasRole(Node.Role.Code) || head.pos !== block.end) {
        return false
      }
      if (block.nextSibling != null) return false
      return exitCodeBlockAtEnd(wg, null)
    },
  })
}
