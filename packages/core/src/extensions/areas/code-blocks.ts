import type { GardState } from 'wordgard/state'

import type { CommandCreator } from '../../editor/command.ts'
import {
  insertCodeBlock,
  setCodeBlock,
  setCodeBlockAttrs,
  toggleCodeBlock,
} from '../code-block-commands.ts'
import { defineCodeBlockSyntaxHighlight } from '../code-block-highlight.ts'
import { defineCodeBlock } from '../code-block.ts'

/**
 * The commands of this area, by name.
 */
export const codeBlocksCommands = {
  setCodeBlock,
  insertCodeBlock,
  toggleCodeBlock,
  setCodeBlockAttrs,
} satisfies Record<string, CommandCreator>

/**
 * The extensions of this area.
 */
export function defineCodeBlocksArea(): GardState.Extension {
  return [defineCodeBlock(), defineCodeBlockSyntaxHighlight()]
}
