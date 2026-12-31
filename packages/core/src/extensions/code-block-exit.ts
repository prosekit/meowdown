import { Command, insertLineBreak } from 'wordgard/command'
import { GardSelection, type GardState } from 'wordgard/state'

import { toWordgardCommand, type EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { getSelectedCodeBlock } from './code-block-tag.ts'
import { isNodeOfType } from './node-names.ts'

/**
 * With the caret at the end of a code block, move it into the block below when
 * that block is an empty paragraph, and into a new default block otherwise.
 */
export const exitCodeBlockAtEnd: EditorCommand = (state, dispatch) => {
  if (!state.selection.isCursor) return false
  const codeBlock = getSelectedCodeBlock(state)
  if (!codeBlock?.parent || state.selection.head !== codeBlock.end) return false

  const container = codeBlock.parent
  const after = codeBlock.after
  const selection = GardSelection.cursor(after + 1)
  const next = container.node.content.at(codeBlock.index + 1)
  if (next?.isPlot && isNodeOfType(next, 'paragraph') && next.contentLength === 0) {
    dispatch?.({ selection, scrollIntoView: true })
    return true
  }

  const tag = state.schema.defaultContentPlot(container.type)
  if (state.readOnly || !tag) return false
  dispatch?.({
    changes: { from: after, insert: [tag.create()] },
    selection,
    scrollIntoView: true,
    userEvent: 'insert.textblock',
  })
  return true
}

export function defineCodeBlockExitKeymap(): GardState.Extension {
  return [
    defineKeymap({ 'Mod-Enter': exitCodeBlockAtEnd }),
    // Shift-Enter, also when it arrives only as `beforeinput`.
    Command.handler(insertLineBreak, toWordgardCommand(exitCodeBlockAtEnd)),
  ]
}
