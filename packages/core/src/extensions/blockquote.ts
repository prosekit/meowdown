import { Command, deleteUnit, joinBackward, liftTextblock } from 'wordgard/command'
import type { GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { insertNode, toggleWrap, wrap } from './base-commands.ts'
import { defineWrappingInputRule } from './block-rule.ts'
import { getBlockAtCaretStart } from './heading.ts'
import { Blockquote } from './schema.ts'

export function setBlockquote(): EditorCommand {
  return wrap({ type: 'blockquote' })
}

export function insertBlockquote(): EditorCommand {
  return insertNode({ type: 'blockquote' })
}

export function toggleBlockquote(): EditorCommand {
  return toggleWrap({ type: 'blockquote' })
}

/**
 * Lift the first block out of its blockquote. Join any later block with the
 * block before it.
 */
function defineBlockquoteBackspace(): GardState.Extension {
  return Command.handler(deleteUnit, ({ state }, direction) => {
    if (direction !== 'backward' || state.readOnly) return false
    const block = getBlockAtCaretStart(state)
    if (block?.parent?.type !== Blockquote.type) return false
    return block.isFirst ? liftTextblock(state) : joinBackward(state)
  })
}

export function defineMeowdownBlockquote(): GardState.Extension {
  return [
    defineWrappingInputRule(/^>\s$/, () => Blockquote),
    defineKeymap({ 'Shift-Mod-b': toggleBlockquote() }),
    defineBlockquoteBackspace(),
  ]
}
