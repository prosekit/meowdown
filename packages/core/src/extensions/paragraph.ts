import type { GardState } from 'wordgard/state'

import type { EditorCommand } from '../editor/command.ts'
import { defineKeymap } from '../editor/keymap.ts'

import { setBlockType } from './base-commands.ts'

export function setParagraph(): EditorCommand {
  return setBlockType({ type: 'paragraph' })
}

export function defineMeowdownParagraph(): GardState.Extension {
  return defineKeymap({ 'Mod-Alt-0': setParagraph() })
}
